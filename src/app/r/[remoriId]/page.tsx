import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { remoriAccess } from "@/lib/server/remori";
import { LinkRemori, OtherOwner, PageMissing, SignIn } from "@/app/p/[pageId]/OwnerGate";

export const metadata: Metadata = {
  title: "REMORI",
};

// REMORI本体（底のフタのNFC）にタッチすると開くページ。持ち主なら、しるしを置いてホーム（その人の全体）へ送る。
export default async function RemoriPage(props: PageProps<"/r/[remoriId]">) {
  const { remoriId } = await props.params;
  const access = await remoriAccess(remoriId);

  if (access.state === "missing") return <PageMissing subject="remori" />;
  if (access.state === "signedOut") return <SignIn />;
  if (access.state === "unlinked") return <LinkRemori remoriId={remoriId} email={access.email} />;
  if (access.state === "otherOwner") return <OtherOwner subject="remori" />;

  // Cookieはページの描画中には書けないので、書くための入口（open/route.ts）を通す
  redirect(`/r/${remoriId}/open`);
}
