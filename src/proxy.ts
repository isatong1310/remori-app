import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// 1. 書き込み系のAPIは、このサイトの画面から送られたものだけを通す（外部サイトからのなりすまし送信を防ぐ）。
//    iPhoneアプリからの Bearer 付きのリクエストは Origin を持たないので通す。ブラウザは Bearer を自動で付けないうえ、
//    Bearer 付きのときは cookie を見ない（auth.ts の currentUser）ので、なりすまし送信には使えない。
//    Stripeからの知らせ（/api/stripe/webhook）も Origin を持たない。そちらは署名を確かめる（route.ts）。
// 2. ログインのセッション（1時間で切れるトークン）を、本のページ・REMORIのページ・APIへのリクエストのたびに更新する。
export async function proxy(request: NextRequest) {
  const bearer = /^Bearer\s+\S+$/i.test(request.headers.get("authorization")?.trim() ?? "");
  const webhook = request.nextUrl.pathname === "/api/stripe/webhook";
  if (request.nextUrl.pathname.startsWith("/api/") && !["GET", "HEAD"].includes(request.method) && !bearer && !webhook) {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    if (!origin || !host || new URL(origin).host !== host) {
      return NextResponse.json({ error: "この操作はできないよ" }, { status: 403 });
    }
  }

  let response = NextResponse.next({ request });
  // cookie の形は auth.ts と同じ（本番は Secure・HttpOnly）。proxy は server-only を読めないので、ここに同じ値を書く
  const supabase = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: { path: "/", sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list) {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  await supabase.auth.getClaims();
  return response;
}

export const config = {
  matcher: ["/p/:path*", "/r/:path*", "/api/:path*", "/home", "/account/:path*"],
};
