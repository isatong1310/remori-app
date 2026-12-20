import "server-only";
import { supabase } from "./clients";
import { mediaStorage } from "./storage";

// アカウントを消す（Appleの審査 5.1.1(v)「アプリの中で消せること」、Google Playのデータ削除の決まり）。持ち主が自分で押したときだけ呼ぶ。
// 消すもの：旅（思い出・写真・動画・会話・この旅のあなた・記録カード・また出会う）、記憶ノート、REMORIの呼び名、コード入力の記録、ログインのアカウント。
// 本とREMORIは手元にある物なので消さず、だれのものでもない状態に戻す（手放したあとは、次にタッチした人がつなげる）。
// 使用量の記録（ai_usage）は費用の計算に残し、旅と持ち主との結びつきだけ外れる（on delete set null）。
// 途中で失敗しても、もう一度呼べば続きから消せる（どの手順も、何度やっても同じ結果になる）。ログインのアカウントは最後に消す。

export async function deleteOwnerAccount(userId: string) {
  const { data: memories, error } = await supabase.from("memories").select("id").eq("owner_id", userId);
  if (error) throw error;
  for (const { id } of memories ?? []) {
    // 写真・動画は media/{旅のid}/、完成した思い出動画は dishes/{旅のid}/ にある。登録前に止まったアップロードも残さないよう、フォルダごと消す。
    await must(mediaStorage.markErasure(id));
    await mediaStorage.eraseTrip(id);
  }
  // 旅を消すと、写真・会話・この旅のあなた・動画の注文・記録カード・また出会うも一緒に消える（on delete cascade）。
  await must(supabase.from("memories").delete().eq("owner_id", userId));
  // 消している途中に届いたファイル（書き出し中だった動画・送信中だった写真）を、旅を消したあとでもう一度消す（10/18 Codexの見直し⑤）。
  // ここで消しきれなかった分も、動画の係が保存済みの削除依頼を再試行し、版ごと消す。
  for (const { id } of memories ?? []) {
    await mediaStorage.eraseTrip(id);
  }
  await must(supabase.from("books").update({ owner_id: null, linked_at: null }).eq("owner_id", userId));
  await must(supabase.from("remoris").update({ owner_id: null, linked_at: null }).eq("owner_id", userId));
  // 使ったシールのコードは使ったまま（もう一度は使えない）。だれが使ったかだけ消す。
  await must(supabase.from("link_codes").update({ used_by: null }).eq("used_by", userId));
  await must(supabase.from("link_attempts").delete().eq("user_id", userId));
  // 持ち主の行。記憶ノート（owner_notes）とREMORIの呼び名も一緒に消える。
  await must(supabase.from("owners").delete().eq("id", userId));
  const { error: authError } = await supabase.auth.admin.deleteUser(userId);
  // すでに消えている（前回の途中で消えた）ときは、消せたものとして扱う。
  if (authError && authError.status !== 404) throw authError;
}

async function must(query: PromiseLike<{ error: unknown }>) {
  const { error } = await query;
  if (error) throw error;
}

