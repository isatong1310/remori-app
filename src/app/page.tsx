import type { Metadata } from "next";
import { ReserveSite } from "./reserve/ReserveSite";

export const metadata: Metadata = {
  title: "REMORI｜埋もれる思い出の お守り",
  description: "REMORIの底にさわると、あなたの思い出が開く。2026年12月4日 発売。",
};
export const dynamic = "force-dynamic";

// トップ：予約サイト（10/21 社長「予約サイト」）。SNSから来た人の受け皿で、/reserve と同じ中身。
// 前の事前登録のページ（古い価格・ブラウザで使える説明・12月発送）は、この中身に置きかえた。?from= は事前登録の入口の記録に使う
export default async function Top(props: PageProps<"/">) {
  const { from } = await props.searchParams;
  const source = typeof from === "string" && /^[a-z0-9_-]{1,40}$/i.test(from) ? from : null;
  return <ReserveSite source={source} />;
}
