// iPhoneアプリのユニバーサルリンク（2026-10-15）。NFCの本のページ・REMORIの底のURLにタッチしたとき、
// アプリが入っていればアプリで開く。入っていなければ、いままでどおりウェブが開く。
// チームID WW62VADL7C（Apple Developer Program、個人）・bundle id jp.remori.app（docs/app.md）。
const APP_ID = "WW62VADL7C.jp.remori.app";

export function GET() {
  return Response.json(
    {
      applinks: {
        details: [
          {
            appIDs: [APP_ID],
            components: [
              { "/": "/p/*", comment: "本のページ（その旅）" },
              { "/": "/r/*", comment: "REMORIの底（その人の全体）" },
            ],
          },
        ],
      },
    },
    { headers: { "cache-control": "public, max-age=3600" } },
  );
}
