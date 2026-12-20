// AndroidアプリのApp Links（2026-10-17）。NFCの本のページ・REMORIの底のURLにタッチしたとき、アプリが入っていればアプリで開く。
// package jp.remori.app（mobile/app.json）。指紋は、EASの署名鍵（Expoのサーバーにある。10/17の最初のAndroidの組み立てのAPKから読んだ）。
// Google Playから入れたアプリは、Playが自分の鍵で署名し直すので、Playの署名鍵の指紋も要る（10/31 足した）。
const PACKAGE = "jp.remori.app";
const SHA256_FINGERPRINTS: string[] = [
  // EASの署名鍵（試し用のAPK・ストアに出す前の組み立て）
  "CE:82:F6:D0:95:06:A5:FD:6E:D7:2B:2C:16:64:D6:A2:71:E3:67:0F:DC:EF:10:D2:6B:C2:68:56:AE:C0:F3:58",
  // Google Playの署名鍵（Play Console「Google Play による保護」→ アプリ署名鍵の証明書。10/31 社長）
  "75:3C:45:63:00:94:BF:3A:7D:6F:87:51:14:BA:44:7E:18:CB:28:D8:5A:E6:3C:01:FB:87:83:92:D6:9D:4A:96",
];

export function GET() {
  const statements = SHA256_FINGERPRINTS.length
    ? [
        {
          relation: ["delegate_permission/common.handle_all_urls"],
          target: { namespace: "android_app", package_name: PACKAGE, sha256_cert_fingerprints: SHA256_FINGERPRINTS },
        },
      ]
    : [];
  return Response.json(statements, { headers: { "cache-control": "public, max-age=3600" } });
}
