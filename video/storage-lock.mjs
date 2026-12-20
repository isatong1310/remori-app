// 同時に1つだけ動かす鍵（src/lib/server/locks.ts と同じ決まりの写し。動画の係はサイトのコードを読めないため）。
// 鍵は「番号つきの持ち番」locks/{name}.g{番号}.json。いちばん大きい番号がいまの持ち番で、同じ番号を作れるのは1人だけ。
// 外すときは自分の番号の .done を作る。staleMs をこえた持ち番は、次の番号で取り直せる。
const BUCKET = "media";
const pad = (n) => String(n).padStart(9, "0");

export function createStorageLock(supabase) {
  async function createOnce(path, body) {
    const blob = new Blob([JSON.stringify(body)], { type: "application/json" });
    const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { upsert: false, contentType: "application/json" });
    if (!error) return true;
    if (String(error.statusCode) === "409" || /already exists/i.test(error.message ?? "")) return false;
    throw error;
  }

  async function current(name) {
    const { data, error } = await supabase.storage.from(BUCKET).list("locks", { search: `${name}.g`, limit: 20, sortBy: { column: "name", order: "desc" } });
    if (error) throw error;
    let top = null;
    const done = new Set();
    for (const file of data ?? []) {
      const m = /\.g(\d{9})\.(json|done)$/.exec(file.name);
      if (!m || !file.name.startsWith(`${name}.g`)) continue;
      const generation = Number(m[1]);
      if (m[2] === "done") done.add(generation);
      else if (!top || generation > top.generation) top = { generation, createdAt: Date.parse(file.created_at ?? "") };
    }
    return top ? { ...top, released: done.has(top.generation) } : null;
  }

  async function acquire(name, staleMs) {
    const started = Date.now();
    const now = await current(name);
    if (now && !now.released && Date.now() - now.createdAt <= staleMs) return null;
    const generation = (now?.generation ?? 0) + 1;
    if (!(await createOnce(`locks/${name}.g${pad(generation)}.json`, { at: Date.now(), staleMs }))) return null;
    const held = JSON.stringify({ name, generation });
    if (Date.now() - started > staleMs / 2) {
      await release(name, held);
      return null;
    }
    return held;
  }

  async function release(name, held) {
    const { generation } = JSON.parse(held);
    await createOnce(`locks/${name}.g${pad(generation)}.done`, { at: Date.now() });
  }

  return { acquire, release };
}
