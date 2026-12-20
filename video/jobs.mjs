// 書き出しの注文（render_jobs）を1件ずつ処理する中身。家のPCの係（worker.mjs）とAWSの係（dispatcher.mjs）で同じものを使う。
// アプリとの決まり：構成は recipes.plan、写真・動画は media バケット、完成は dishes/{memory_id}/{render_job の id}-{取った時刻}.mp4（注文の output_path）。memories.status は変えない。
// 取り直しのたびに保存先の名前を変え、注文を「取ったときのまま」更新できた係の動画だけを output_path にする（古い係が新しい動画を上書きしない・10/18 Codexの見直し⑥）。
// render(props) は、できた動画の中身（Buffer）を返す。家のPCなら Remotion で、AWSなら Remotion Lambda で書き出す。
import { createMediaStorage } from "../src/lib/server/media-storage.mjs";
import { buildVideoProps } from "./plan.mjs";
import { renderProgress } from "./progress.mjs";
import { createVideoNotifier } from "./notify.mjs";

// propsFor は確かめ（jobs.test.mjs）用。ふだんは渡さず、DBの構成から作る
export function createJobs({ supabase, render, log = console.log, propsFor, storage = createMediaStorage({ legacy: supabase.storage }), notifier = createVideoNotifier({ supabase, storage, log }) }) {
  const notify = async job => { try { await notifier.notify(job); } catch { log('完成通知に失敗しました（動画は完成済み）'); } };
  async function signed(storagePath) {
    const { data, error } = await storage.from("media").createSignedUrl(storagePath, 60 * 60 * 2);
    if (error || !data?.signedUrl) throw new Error("写真の署名付きURLを作れませんでした");
    return data.signedUrl;
  }

  // 構成（recipes.plan）と旅の情報から、動画の入力（video/src/schema.ts の DishProps）を作る
  async function buildProps(memoryId, { photosOnly = false } = {}) {
    const [{ data: recipe, error: e1 }, { data: memory, error: e2 }, { data: media, error: e3 }] = await Promise.all([
      supabase.from("recipes").select("plan").eq("memory_id", memoryId).maybeSingle(),
      supabase.from("memories").select("title, start_date, end_date, place_name").eq("id", memoryId).single(),
      supabase.from("media").select("id, kind, storage_path, duration_sec, taken_at").eq("memory_id", memoryId),
    ]);
    if (e1 || e2 || e3) throw new Error((e1 ?? e2 ?? e3).message);
    if (!recipe?.plan) throw new Error("動画の構成（recipes）がない");
    let book = null;
    if (recipe.plan.materials_version === 1 && photosOnly) {
      // 写真だけの再試行も同じ帳面を使う。失敗した読み取りを別の推測で埋めない。
      const saved = await storage.from('media').download(`${memoryId}/_materials.json`);
      if (!saved.error && saved.data) {
        try {
          const value = JSON.parse(await saved.data.text());
          if (value?.version === 1 && value.memoryId === memoryId && Array.isArray(value.items)) book = value;
        } catch { log('素材帳を読めないため、確認できる写真だけで組み立てます'); }
      }
    }
    return buildVideoProps({ plan: recipe.plan, memory, media, book }, signed, { photosOnly });
  }

  // 書き出し中のまま30分たった注文（係が途中で止まった）を、やり直しに戻す。3回止まったら失敗にする（10/18 Codexの見直し⑥）。
  // やり直しの回数は error の文に残す（DBの形は変えない）
  const STALE_MS = 30 * 60 * 1000;
  const MAX_RESTARTS = 2;
  async function reclaimStale() {
    const { data: stale, error } = await supabase
      .from("render_jobs")
      .select("id, memory_id, error, updated_at")
      .eq("status", "rendering")
      .lt("updated_at", new Date(Date.now() - STALE_MS).toISOString());
    if (error) throw error;
    for (const job of stale ?? []) {
      const restarts = Number(/^書き出しが止まったのでやり直し(\d+)/.exec(job.error ?? "")?.[1] ?? 0);
      // 最後の試しで保存までできていたら、失敗にせず、その動画で完了にする
      if (restarts >= MAX_RESTARTS) {
        const { data: saved, error: listError } = await storage.from("dishes").list(job.memory_id ?? "", { search: job.id });
        if (listError) continue; // 確かめられないときは、次の回にまわす
        const file = (saved ?? []).filter((f) => f.name.startsWith(job.id) && f.name.endsWith(".mp4")).sort((a, b) => b.name.localeCompare(a.name))[0];
        if (file) {
          const { data: restored, error: restoreError } = await supabase.from("render_jobs").update({ status: "done", progress: 1, output_path: `${job.memory_id}/${file.name}`, error: null, updated_at: new Date().toISOString() })
            .eq("id", job.id).eq("status", "rendering").eq("updated_at", job.updated_at).select('id');
          if (!restoreError && restored?.length) await notify(job);
          log(`注文 ${job.id}：止まる前に保存できていた動画で完了にした`);
          continue;
        }
      }
      const fields = restarts >= MAX_RESTARTS
        ? { status: "failed", error: `書き出しが${restarts + 1}回止まった` }
        : { status: "queued", progress: null, error: `書き出しが止まったのでやり直し${restarts + 1}` };
      // 読んだときのままなら戻す（同時に別の係が戻していたら何もしない）
      await supabase.from("render_jobs").update({ ...fields, updated_at: new Date().toISOString() })
        .eq("id", job.id).eq("status", "rendering").eq("updated_at", job.updated_at);
      log(`注文 ${job.id}：${fields.error}`);
    }
  }

  // 1件取り出す。同時に2つの係が同じ注文を取らないよう、queued → rendering を条件付きで更新する
  async function claim() {
    await reclaimStale();
    const { data: jobs, error } = await supabase
      .from("render_jobs")
      .select("id, memory_id")
      .eq("status", "queued")
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) throw error;
    const job = jobs?.[0];
    if (!job) return null;
    // 取った時刻（claimedAt）が、この係の「取った印」。止まった注文が戻されて別の係が取り直すと、この時刻が変わる
    const claimedAt = new Date().toISOString();
    const { data: claimed, error: claimError } = await supabase
      .from("render_jobs")
      .update({ status: "rendering", progress: 0, updated_at: claimedAt })
      .eq("id", job.id)
      .eq("status", "queued")
      .select("id");
    if (claimError) throw claimError;
    return claimed?.length ? { ...job, claimedAt } : "taken";
  }

  // 注文を更新する。自分が取ったときのままの注文だけを更新する（止まったと見なされて別の係が取り直したあとに、古い係が上書きしない・10/18 Codexの見直し⑥）。
  // 通信の失敗は3回まで試す。結果は "updated"（更新した）・"takenOver"（別の係が取り直した）・"gone"（注文がない＝旅やアカウントが消された）・"error"
  async function finish(job, fields) {
    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data, error } = await supabase
        .from("render_jobs")
        .update({ ...fields, ...(fields.status === 'done' ? { progress: 1 } : {}), updated_at: new Date().toISOString() })
        .eq("id", job.id)
        .eq("status", "rendering")
        .eq("updated_at", job.claimedAt)
        .select("id");
      if (!error) {
        if (data?.length) return "updated";
        // 0件：前の試しで更新できていて返事だけ失われたのか、別の係が取り直したのか、注文が消えたのかを、今の注文の行で見分ける
        const { data: now, error: readError } = await supabase.from("render_jobs").select("status, output_path").eq("id", job.id).maybeSingle();
        if (readError) return "error"; // 分からないときは「消えた」と決めつけない（動画を消さない）
        if (!now) return "gone";
        if (now.status === fields.status && (fields.output_path === undefined || now.output_path === fields.output_path)) return "updated";
        return "takenOver";
      }
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 2000 * (attempt + 1)));
    }
    log("注文の更新に失敗：", lastError?.message);
    return "error";
  }

  async function memoryExists(memoryId) {
    const { data, error } = await supabase.from("memories").select("id").eq("id", memoryId).maybeSingle();
    if (error) throw error;
    return !!data;
  }

  // 1件処理する。注文がなければ false。
  async function processOne() {
    // 本人の削除依頼は、通常の後片づけと分けて版ごと消す。失敗したら次の呼び出しで再試行する。
    await storage.finishErasures(supabase).catch(() => log("本人の削除依頼は次回もう一度試します"));
    try { await notifier.checkReceipts(); } catch { log('通知の受領票は次回もう一度確かめます'); }
    const job = await claim();
    if (!job) return false;
    if (job === "taken") return true;
    const started = Date.now();
    log(`注文 ${job.id} を書き出します（思い出 ${job.memory_id}）`);
    const outputPath = `${job.memory_id}/${job.id}-${Date.parse(job.claimedAt)}.mp4`;
    try {
      // 前に取った係が保存までできて、注文の更新だけできずに止まっていたら、その動画で完了にする（書き出し直さない）
      const { data: saved, error: savedError } = await storage.from("dishes").list(job.memory_id, { search: job.id });
      if (savedError) {
        // 前にできた動画があるか確かめられない：書き直さずに「書き出し中」のまま残す（30分後に戻して、もう一度確かめる）
        log("  前にできた動画があるか確かめられないので、注文は書き出し中のまま残しました");
        return true;
      }
      const earlier = (saved ?? []).filter((f) => f.name.startsWith(job.id) && f.name.endsWith(".mp4")).sort((a, b) => b.name.localeCompare(a.name))[0];
      if (earlier) {
        const result = await finish(job, { status: "done", output_path: `${job.memory_id}/${earlier.name}`, error: null });
        if (result === 'updated') await notify(job);
        log(`  前回できていた動画で完了にしました（${result}）`);
        return true;
      }
      let video;
      let progress = renderProgress(supabase, job, log);
      try {
        try { video = await render(await (propsFor ?? buildProps)(job.memory_id), { onProgress: progress.report }); }
        finally { await progress.flush(); }
      } catch (e) {
        // 動画の場面が読めない（端末の形式など）ときは、写真だけでもう一度
        log("  写真だけでやり直します：", String(e.message ?? e).replace(/\?[^\s"']*/g, "?…").slice(0, 200));
        progress = renderProgress(supabase, job, log);
        progress.report(0); await progress.flush();
        try { video = await render(await (propsFor ?? buildProps)(job.memory_id, { photosOnly: true }), { onProgress: progress.report }); }
        finally { await progress.flush(); }
      }
      // 書き出している間に旅やアカウントが消されたら、動画を残さない（10/18 Codexの見直し⑤）
      if (!(await memoryExists(job.memory_id))) {
        log("  旅が消されていたので、保存しません");
        return true;
      }
      const { error } = await storage.from("dishes").upload(outputPath, video, { contentType: "video/mp4", upsert: false });
      if (error) {
        // 保存できていて返事だけ失われたことがある。保存先にあれば続ける（10/18 Codexの見直し）
        const { data: there, error: listError } = await storage.from("dishes").list(job.memory_id, { search: outputPath.split("/")[1] });
        if (listError) {
          // 保存できたか分からない：失敗にせず「書き出し中」のまま残す。30分後に戻され、次の係が保存済みの動画を見つければ、それで完了にする
          log("  保存できたか確かめられないので、注文は書き出し中のまま残しました");
          return true;
        }
        if (!there?.some((f) => f.name === outputPath.split("/")[1])) throw new Error(`保存に失敗：${error.message}`);
      }
      const updated = await finish(job, { status: "done", output_path: outputPath, error: null });
      if (updated === "error") {
        // 記録できたか分からない。使われているかもしれないので、動画は消さない
        log("  完了を記録できたか分からないので、動画は残しました");
        return true;
      }
      if (updated === "takenOver") {
        // 別の係が取り直した。この係の動画は、別の係が「前回できていた動画」として採用しようとしているかもしれないので消さない
        log("  別の係が取り直していたので、完了の記録はその係にまかせます（動画は残しました）");
        return true;
      }
      if (updated === "gone" || !(await memoryExists(job.memory_id))) {
        const { error: purgeError } = await storage.from("dishes").purge([outputPath]);
        if (purgeError) throw purgeError;
        log("  保存のあいだに旅が消されていたので、動画を消しました");
        return true;
      }
      log(`  できました（${Math.round((Date.now() - started) / 1000)}秒）→ dishes/${outputPath}`);
      await notify(job);
    } catch (e) {
      // 署名付きURLの鍵（?token=…）を、注文の記録とログに残さない（10/18 Codexの見直し⑬）
      const message = String(e?.message ?? e).replace(/(https?:\/\/[^\s?"']+)\?[^\s"']*/g, "$1?…").slice(0, 300);
      await finish(job, { status: "failed", error: message });
      log("  失敗：", message);
    }
    return true;
  }

  return { processOne, buildProps };
}
