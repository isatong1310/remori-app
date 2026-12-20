import { NextResponse } from "next/server";
import { REMORI_OPEN_COOKIE, REMORI_OPEN_MINUTES, remoriAccess, remoriOpenToken } from "@/lib/server/remori";

// 持ち主のREMORIなら、REMORIから開いたしるし（30分）を置いてホームへ。そうでなければ /r/{id} に戻して、その状態の画面を見せる。
export async function GET(request: Request, ctx: RouteContext<"/r/[remoriId]/open">) {
  const { remoriId } = await ctx.params;
  const access = await remoriAccess(remoriId);
  if (access.state !== "owner") {
    return NextResponse.redirect(new URL(`/r/${encodeURIComponent(remoriId)}`, request.url));
  }
  const response = NextResponse.redirect(new URL("/home", request.url));
  response.cookies.set(REMORI_OPEN_COOKIE, remoriOpenToken(remoriId, access.ownerId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: REMORI_OPEN_MINUTES * 60,
  });
  return response;
}
