import type { Metadata } from "next";
import { currentUser } from "@/lib/server/auth";
import { indexPageId } from "@/lib/server/auth-proof";
import { homeBooks } from "@/lib/server/home";
import { HomeApp, HomeEntry } from "./HomeApp";
import { openedFromRemori } from "@/lib/server/remori";
import { readOwnerReflection } from "@/lib/server/reflection";

export const metadata: Metadata = { title: "ホーム | REMORI" };

// ホーム（1012_05）：本を抱えたREMORI・本をめくる・本棚・下のタブ。購入の案内は入れない。
export default async function HomeScreen(props: PageProps<"/home">) {
  // 写真URL・本棚・記憶ノートを読む前に判定する。URLのクエリでは開けない。
  if (!(await openedFromRemori())) return <HomeEntry />;
  const user = await currentUser();
  if (!user) {
    return <HomeEntry />;
  }

  // 本棚はアプリの GET /api/home と同じ（home.ts）
  const [view, reflection] = await Promise.all([homeBooks(user.id), readOwnerReflection().catch(() => null)]);

  // 結んだ直後などに ?page=<pageId> で来たら、そのページを開いた状態で見せる
  const { page } = await props.searchParams;
  return <HomeApp books={view} reflection={reflection} openPage={typeof page === "string" ? indexPageId(user.id, page) : null} />;
}
