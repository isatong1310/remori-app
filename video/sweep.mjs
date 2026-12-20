// 後片づけ（2026-10-18 Claude、Codexの見直し③④⑤）。AWSの係（dispatcher.mjs）が10分ごとに呼ぶ。
// 1. 旅がもうない（アカウントや旅を消した）のに残っている写真・動画のフォルダを消す（消している途中に届いたアップロードや動画も、ここで消える）
// 2. 署名の期限からさらに1時間を過ぎた送信の包装と受付票だけは、登録と同じ鍵の中で消す。本体や写真メモは消さない。
// 3. 「話す → 結ぶ」に進んだのに動画の注文がない旅（進めた直後に関数が止まった）に、注文を作り直す
// 4. 1日たった、鍵の古い持ち番のファイルを消す（鍵ごとに、いちばん大きい番号は消さない。消すと番号の数え直しで2人が取れてしまうため）
// 後片づけ自体も、同時に1つだけ（鍵 "sweep"）。注文を作り直すときは、旅の行を条件つきで更新できた1回だけが注文する。
// dryRun のときは、消す・作るものを数えるだけで、何も変えない（本番のデータで確かめるため）。
import { createMediaStorage } from "../src/lib/server/media-storage.mjs";
import { createStorageLock } from "./storage-lock.mjs";
import { reviewedRenderId } from "../src/lib/server/render-order.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NO_ORDER_MS = 10 * 60 * 1000;
const OLD_LOCK_MS = 24 * 60 * 60 * 1000;
const EXPIRED_UPLOAD_MS = 3 * 60 * 60 * 1000;
const UPLOAD_PART = /^[0-9a-f-]{36}\.[a-z0-9]+\.(incoming|upload\.json)$/;
// これより前にできたファイルは、旅がなくても自動では消さない（10/2の試しの旅の写真13枚が残っている。消すかは社長に聞く・10/18）
const ORPHAN_SINCE = Date.parse("2026-10-18T00:00:00+09:00");

export function createSweep({ supabase, log = console.log, dryRun = false, now = () => Date.now(), storage = createMediaStorage({ legacy: supabase.storage }) }) {
  async function listAll(bucket, folder) {
    if (folder !== "locks") {
      const { data, error } = await storage.from(bucket).list(folder, { includeLegacy: false, forSweep: !!folder });
      if (error) throw error;
      return data ?? [];
    }
    const out = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.storage.from(bucket).list(folder, { limit: 1000, offset });
      if (error) throw error;
      out.push(...(data ?? []));
      if (!data || data.length < 1000) return out;
    }
  }

  async function remove(bucket, paths) {
    if (!paths.length) return 0;
    if (!dryRun) {
      for (let i = 0; i < paths.length; i += 100) {
        const { error } = await (paths[i].startsWith("locks/") ? supabase.storage : storage).from(bucket).remove(paths.slice(i, i + 100));
        if (error) throw error;
      }
    }
    return paths.length;
  }

  async function existingMemories(ids) {
    const found = new Map();
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await supabase.from("memories").select("id, status").in("id", ids.slice(i, i + 100));
      if (error) throw error;
      for (const row of data ?? []) found.set(row.id, row);
    }
    return found;
  }

  const lock = createStorageLock(supabase);

  async function run() {
    const token = dryRun ? "dry" : await lock.acquire("sweep", 15 * 60 * 1000);
    if (!token) return null; // ほかの後片づけが動いている
    try {
      return await sweepOnce();
    } finally {
      if (!dryRun) await lock.release("sweep", token);
    }
  }

  async function sweepOnce() {
    const result = { orphanFiles: 0, expiredUploads: 0, reordered: 0, oldLocks: 0 };

    // 1：旅ごとのフォルダ（名前が旅のid）だけを見る。locks/ や _lambda-check/ はさわらない
    for (const bucket of ["media", "dishes"]) {
      const folders = (await listAll(bucket, "")).filter((item) => item.id === null && UUID.test(item.name)).map((item) => item.name);
      const alive = await existingMemories(folders);
      for (const folder of folders.filter((f) => !alive.has(f))) {
        const files = (await listAll(bucket, folder)).filter((item) => item.id !== null);
        const recent = files.filter((f) => Date.parse(f.created_at ?? "") >= ORPHAN_SINCE);
        result.orphanFiles += await remove(bucket, recent.map((f) => `${folder}/${f.name}`));
      }
      if (bucket === "media") for (const folder of folders.filter((f) => alive.has(f))) {
        const expired = (files) => files.filter((f) => f.id !== null && UPLOAD_PART.test(f.name) && now() - Date.parse(f.updated_at ?? f.created_at ?? "") > EXPIRED_UPLOAD_MS);
        if (!expired(await listAll(bucket, folder)).length) continue;
        const name = `media-${folder}`, token = dryRun ? "dry" : await lock.acquire(name, 310_000);
        if (!token) continue;
        try {
          // 登録中の読み取りと重ならないよう、鍵を取ってから時刻をもう一度確かめる。
          result.expiredUploads += await remove(bucket, expired(await listAll(bucket, folder)).map((f) => `${folder}/${f.name}`));
        } finally { if (!dryRun) await lock.release(name, token); }
      }
    }

    // 2：結ぶに進んで10分たっても注文がない旅
    const { data: simmering, error: simmeringError } = await supabase
      .from("memories")
      .select("id, updated_at, render_jobs(id), recipes(memory_id, plan)")
      .eq("status", "simmering")
      .lt("updated_at", new Date(now() - NO_ORDER_MS).toISOString());
    if (simmeringError) throw simmeringError;
    for (const memory of simmering ?? []) {
      const hasJob = Array.isArray(memory.render_jobs) ? memory.render_jobs.length > 0 : !!memory.render_jobs;
      const hasRecipe = Array.isArray(memory.recipes) ? memory.recipes.length > 0 : !!memory.recipes;
      if (hasJob) continue;
      const recipe = Array.isArray(memory.recipes) ? memory.recipes[0] : memory.recipes;
      if (recipe?.plan?.word_review?.state === "pending") continue;
      if (hasRecipe) {
        if (!dryRun) {
          // 旅の行を「読んだときのまま」のときだけ更新できた1回が、注文を作る（同時に2つの後片づけが動いても注文は1つ）
          const { data: claimed, error: claimError } = await supabase
            .from("memories")
            .update({ updated_at: new Date(now()).toISOString() })
            .eq("id", memory.id)
            .eq("status", "simmering")
            .eq("updated_at", memory.updated_at)
            .select("id");
          if (claimError) throw claimError;
          if (!claimed?.length) continue;
          const reviewed = recipe?.plan?.word_review?.state === "confirmed";
          const { error } = await supabase.from("render_jobs").insert({ memory_id: memory.id, ...(reviewed ? { id: reviewedRenderId(memory.id) } : {}) });
          if (error && error.code !== "23505") throw error;
        }
      } else if (!dryRun) {
        // 構成も保存できていなければ「話す」に戻す（次の発言で、もう一度終われる）
        const { error } = await supabase.from("memories").update({ status: "cooking", updated_at: new Date(now()).toISOString() }).eq("id", memory.id).eq("status", "simmering");
        if (error) throw error;
      }
      result.reordered++;
      log(`旅 ${memory.id}：${hasRecipe ? "動画の注文を作り直した" : "構成がないので話すに戻した"}${dryRun ? "（数えるだけ）" : ""}`);
    }

    // 3：鍵の古い持ち番（locks/{name}.g{番号}.json と .done）。鍵ごとにいちばん大きい番号は残す
    const lockFiles = (await listAll("media", "locks")).filter((f) => f.id !== null);
    const newest = new Map();
    for (const f of lockFiles) {
      const m = /^(.*)\.g(\d{9})\.(json|done)$/.exec(f.name);
      if (m) newest.set(m[1], Math.max(newest.get(m[1]) ?? 0, Number(m[2])));
    }
    const oldGenerations = lockFiles.filter((f) => {
      const m = /^(.*)\.g(\d{9})\.(json|done)$/.exec(f.name);
      return m && Number(m[2]) < newest.get(m[1]) && now() - Date.parse(f.created_at ?? "") > OLD_LOCK_MS;
    });
    result.oldLocks += await remove("media", oldGenerations.map((f) => `locks/${f.name}`));

    if (result.orphanFiles || result.expiredUploads || result.reordered || result.oldLocks) log("後片づけ：", JSON.stringify(result), dryRun ? "（数えるだけ）" : "");
    return result;
  }

  return { run };
}
