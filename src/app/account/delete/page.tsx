import type { Metadata } from "next";
import { currentUser } from "@/lib/server/auth";
import { SignIn } from "@/app/p/[pageId]/OwnerGate";
import { DeleteAccount } from "./DeleteAccount";

export const metadata: Metadata = { title: "アカウントを消す | REMORI" };

// ウェブの「アカウントを消す」ページ。Google Playの決まり（アプリを入れていなくても消し方が分かるURL）と、アプリを消してしまった人のため。
// アプリの中の「アカウントを消す」と同じAPI（DELETE /api/account）を使う。
export default async function DeleteAccountPage() {
  const user = await currentUser();
  if (!user) return <SignIn forDelete />;
  return <DeleteAccount email={user.email} />;
}
