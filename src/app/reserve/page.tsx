import type { Metadata } from "next";
import { ReserveSite } from "./ReserveSite";

export const metadata: Metadata = {
  title: "REMORI｜埋もれる思い出の お守り",
  description: "REMORIの底にさわると、あなたの思い出が開く。2026年12月4日 発売。",
};
export const dynamic = "force-dynamic";

// 予約サイト（10/21 社長）。中身は ReserveSite（トップと同じ）。有料の受付は、11/1以降に条件がそろうまで開かない（reservation.ts）
export default async function Reserve(props: PageProps<"/reserve">) {
  const { from } = await props.searchParams;
  const source = typeof from === "string" && /^[a-z0-9_-]{1,40}$/i.test(from) ? from : null;
  return <ReserveSite source={source} />;
}
