import type { Metadata } from "next";
import { getRemoriName, pageAccess } from "@/lib/server/owners";
import { ownerPageContent } from "@/lib/server/page-content";
import { PageFlow } from "./PageFlow";
import { LinkBook, LoosePage, NameRemori, OtherOwner, PageMissing, SignIn } from "./OwnerGate";

export const metadata: Metadata = {
  title: "REMORI",
};

// 旅1つの思い出を開く旧ウェブ画面。REMORIから開いた確認は ownerPageContent で行う。
export default async function BookPage(props: PageProps<"/p/[pageId]">) {
  const { pageId } = await props.params;
  const access = await pageAccess(pageId);

  if (access.state === "missing") return <PageMissing />;
  if (access.state === "signedOut") return <SignIn />;
  if (access.state === "loosePage") return <LoosePage pageId={pageId} />;
  if (access.state === "unlinked") return <LinkBook pageId={pageId} email={access.email} needsCode={access.book.needs_code} firstBook={access.firstBook} />;
  if (access.state === "otherOwner") return <OtherOwner />;

  // はじめて思い出をアカウントにつないだあと、一度だけREMORIの呼び名を決める（画面05）
  const remoriName = await getRemoriName(access.ownerId);
  if (remoriName === null) return <NameRemori />;

  // 中身はアプリの GET /api/p/{pageId}/view と同じ（page-content.ts）
  const { memory, media, chat, video, quote } = await ownerPageContent(pageId, access.ownerId);

  return (
    <PageFlow
      pageId={pageId}
      pagePosition={access.page.position}
      remoriName={remoriName}
      memory={memory}
      media={media}
      chat={chat}
      video={video}
      quote={quote}
    />
  );
}
