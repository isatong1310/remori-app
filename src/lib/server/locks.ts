import "server-only";
import { supabase } from "./clients";

// 同じ旅の同じ処理（写真の準備・会話・写真の追加）を、同時に1つだけ動かす鍵（10/18 Codexの見直し②）。DBの形は変えない。
// Storageは同じ名前のファイルを2つ作れない（2つ目は409）。それを使って、鍵を「番号つきの持ち番」で表す：
// - 鍵の持ち番は locks/{name}.g{番号}.json。いちばん大きい番号が、いまの持ち番
// - 取るとき：いまの持ち番が外されている（.done がある）か、古い（staleMs をこえた）なら、次の番号のファイルを作る。
//   同じ番号を作れるのは1人だけなので、同時に取ろうとしても取れるのは1人。時間の区切りや、消してから作る手順は使わない
// - 外すとき：自分の番号の .done を作る（持ち主だけが自分の番号を知っている）
// - 関数が途中で止まって外されなくても、staleMs をこえれば次の人が次の番号で取れる
// 古い番号のファイルは、AWSの係の後片づけが消す（いちばん大きい番号は消さない）。video/storage-lock.mjs は同じ決まりの写し。
const BUCKET = "media";
const pad = (n: number) => String(n).padStart(9, "0");

type Held = { name: string; generation: number; token: string };

function alreadyExists(error: { statusCode?: string; message?: string } | null) {
  return !!error && (String(error.statusCode) === "409" || /already exists/i.test(error.message ?? ""));
}

async function createOnce(path: string, body: unknown) {
  const blob = new Blob([JSON.stringify(body)], { type: "application/json" });
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { upsert: false, contentType: "application/json" });
  if (!error) return true;
  if (alreadyExists(error as { statusCode?: string })) return false;
  throw error;
}

// いまの持ち番（いちばん大きい番号）と、それが外されているか・いつ作られたか
async function current(name: string) {
  // 番号は9けたの0埋めなので、名前の大きい順に並べれば、いちばん大きい番号が先頭に来る（ファイルがいくつたまっても読める）
  const { data, error } = await supabase.storage.from(BUCKET).list("locks", { search: `${name}.g`, limit: 20, sortBy: { column: "name", order: "desc" } });
  if (error) throw error;
  let top: { generation: number; createdAt: number } | null = null;
  const done = new Set<number>();
  for (const file of data ?? []) {
    const m = /\.g(\d{9})\.(json|done)$/.exec(file.name);
    if (!m || !file.name.startsWith(`${name}.g`)) continue;
    const generation = Number(m[1]);
    if (m[2] === "done") done.add(generation);
    else if (!top || generation > top.generation) top = { generation, createdAt: Date.parse(file.created_at ?? "") };
  }
  return top ? { ...top, released: done.has(top.generation) } : null;
}

// 取れたら、外すときに使う印を返す。取れなければ null。
export async function acquireLock(name: string, staleMs: number): Promise<string | null> {
  const started = Date.now();
  const now = await current(name);
  // 作られた時刻が読めないときは古いものとして扱う（ずっと取れなくなるより、取り直せる方を選ぶ）
  if (now && !now.released && Date.now() - now.createdAt <= staleMs) return null;
  const generation = (now?.generation ?? 0) + 1;
  const token = crypto.randomUUID();
  if (!(await createOnce(`locks/${name}.g${pad(generation)}.json`, { at: Date.now(), token, staleMs }))) return null;
  const held = JSON.stringify({ name, generation, token } satisfies Held);
  // 取るまでに時間がかかりすぎた（返事が遅れた）ときは、その間にほかの人が「古い」と見て取り直しているかもしれないので、返して取らなかったことにする
  if (Date.now() - started > staleMs / 2) {
    await releaseLock(name, held);
    return null;
  }
  return held;
}

export async function releaseLock(name: string, held: string) {
  try {
    const { generation } = JSON.parse(held) as Held;
    await createOnce(`locks/${name}.g${pad(generation)}.done`, { at: Date.now() });
  } catch (error) {
    console.error("lock release failed", name, (error as Error).message);
  }
}
