/// <reference path="./.sst/platform/config.d.ts" />

// REMORIのサイトとAPIを AWS（東京）に置く（2026-10-18 社長「AWSに完全に切り替えてもらって構わない」）。
// production＝remori.jp（mainに入ると置き直す）。試しの場所（staging）は本番と同じDBと鍵を使ってしまうので置かない（10/18 Codexの見直し⑧）。
// 組み立てと置くのは GitHub Actions（.github/workflows/deploy-aws.yml。OpenNextはWindowsで完全には動かないため）。
// 鍵は GitHub の Secrets から環境変数で受け取り、サーバーの関数に入れる（コードに書かない）。
export default $config({
  app(input) {
    return {
      name: "remori",
      removal: input?.stage === "production" ? "retain" : "remove",
      home: "aws",
      providers: { aws: { region: "ap-northeast-1" } },
    };
  },
  async run() {
    const env = (name: string) => process.env[name] ?? "";
    // 写真・動画の置き場所（2026-10-31 社長「AWS に全部移行して」「100ギガ3750円と100ギガ400円だったら明らかに AWS の方が良くない？」）。
    // データの表とログインは Supabase の無料のまま。旅の写真・動画は media/、思い出の動画は dishes/（旧 Storage のバケット名をそのまま頭に）。
    // 見るのも送るのも、サーバーが出す期限つきのURLだけ（公開しない）。消しても30日は戻せる（版を残す）。
    // 名前はアカウント番号つきで固定（動画の係・家のPCの係・移しの道具が同じ名前で使う）。
    const media = new sst.aws.Bucket("Media", {
      versioning: true,
      cors: {
        allowOrigins: ["https://remori.jp"],
        allowMethods: ["GET", "HEAD", "PUT"],
        allowHeaders: ["*"],
        exposeHeaders: ["ETag"],
        maxAge: "1 hour",
      },
      transform: {
        bucket: (args) => {
          args.bucket = "remori-media-<AWS_ACCOUNT_ID>";
        },
      },
    });
    new aws.s3.BucketLifecycleConfiguration("MediaKeepDeleted", {
      bucket: media.name,
      rules: [
        {
          id: "keep-deleted-30-days",
          status: "Enabled",
          filter: { prefix: "" },
          noncurrentVersionExpiration: { noncurrentDays: 30 },
          abortIncompleteMultipartUpload: { daysAfterInitiation: 7 },
        },
      ],
    });
    // データの表の毎晩の写し（.github/workflows/db-backup.yml）。Supabase の無料プランには自動の写しがないため。30日分を残す。
    const backups = new sst.aws.Bucket("DbBackups", {
      cors: false,
      lifecycle: [{ id: "keep-30-days", expiresIn: "30 days" }],
      transform: {
        bucket: (args) => {
          args.bucket = "remori-db-backups-<AWS_ACCOUNT_ID>";
        },
      },
    });
    const web = new sst.aws.Nextjs("Web", {
      link: [media],
      // 住所録（DNS）は Route 53（remori.jp のゾーン）。証明書もここで確かめる。www は remori.jp へ移す。
      // override：Vercelを指していた remori.jp・www の記録を、CloudFront を指す記録に置きかえる
      domain:
        $app.stage === "production"
          ? {
              name: "remori.jp",
              redirects: ["www.remori.jp"],
              dns: sst.aws.dns({ zone: "<ROUTE53_ZONE_ID>", override: true }),
            }
          : undefined,
      server: {
        memory: "1024 MB",
        // CloudFront は1回の返事を60秒までしか待たない（上げるにはAWSサポートへの申請が要る）。
        // 会話は少しずつ流すので、合間が60秒をこえなければ切れない。写真の準備（1回で返す）は60秒以内に終わる必要がある
        timeout: "60 seconds",
      },
      // 関数そのものは300秒まで動ける。CloudFront の60秒は「合間」の上限なので、少しずつ流す会話は60秒をこえても切れない。
      // 会話のあとの記録カード・記憶ノート（after()）も同じ関数の時間の中で動くので、会話の120秒に足して余裕を持たせる（10/18 Codexの見直し⑦）
      transform: {
        server: (args) => {
          args.timeout = "300 seconds";
        },
      },
      environment: {
        SUPABASE_URL: env("SUPABASE_URL"),
        SUPABASE_PUBLISHABLE_KEY: env("SUPABASE_PUBLISHABLE_KEY"),
        SUPABASE_SERVICE_ROLE_KEY: env("SUPABASE_SERVICE_ROLE_KEY"),
        ANTHROPIC_API_KEY: env("ANTHROPIC_API_KEY"),
        // 写真と動画を読み取る係（video/deploy-reader.mjs で置く）
        REMORI_READING_URL: env("REMORI_READING_URL"),
        REMORI_READING_TOKEN: env("REMORI_READING_TOKEN"),
        RESEND_API_KEY: env("RESEND_API_KEY"),
        APP_BASE_URL: env("APP_BASE_URL"),
        // 写真・動画の置き場所（上の Media）。権限は link でつく
        MEDIA_BUCKET: media.name,
        // 予約（docs/reservation.md）。どれかが空のあいだは、予約の受付は開かない（reservation.ts）
        RESERVE_OPEN: env("RESERVE_OPEN"),
        RESERVE_FIRST_PRICE: env("RESERVE_FIRST_PRICE"),
        RESERVE_REGULAR_PRICE: env("RESERVE_REGULAR_PRICE"),
        RESERVE_FIRST_SLOTS: env("RESERVE_FIRST_SLOTS"),
        RESERVE_SHIP_BY: env("RESERVE_SHIP_BY"),
        RESERVE_SHIP_PLAN: env("RESERVE_SHIP_PLAN"),
        SELLER_NAME: env("SELLER_NAME"),
        SELLER_ADDRESS: env("SELLER_ADDRESS"),
        SELLER_PHONE: env("SELLER_PHONE"),
        STRIPE_SECRET_KEY: env("STRIPE_SECRET_KEY"),
        STRIPE_WEBHOOK_SECRET: env("STRIPE_WEBHOOK_SECRET"),
      },
    });
    return { url: web.url, media: media.name, backups: backups.name };
  },
});
