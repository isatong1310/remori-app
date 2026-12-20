// 予約の注文（orders）の宛名の一覧と、発送済みにする（docs/reservation.md）。
// 実行：
//   node --env-file=.env.local scripts/orders.mjs                          … 発送前（支払い済み）の宛名の一覧と、確かめが要る注文
//   node --env-file=.env.local scripts/orders.mjs ship <予約の番号> <追跡番号>  … 発送済みにして、発送のメールを送る
//   node --env-file=.env.local scripts/orders.mjs resend-ship <予約の番号>      … 発送のメールだけを送り直す（前回送れなかったとき）
//   node --env-file=.env.local scripts/orders.mjs close                       … 受付を閉じたあと、まだ開いている決済画面を全部失効させる（閉じたあとに払われないように）
// 予約の番号は、通知のメールに書いた8文字（注文のIDの先頭）。追跡番号はレターパックのお問い合わせ番号。
// 宛名（名前・住所・電話番号）は画面に出すだけで、ファイルには書かない。
// 先に状態を変えてからメールを送る。発送済みにできるのは「支払い済み」の注文だけ（キャンセルされた注文を上書きしない・10/17 Codexの見直し②）。
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const [command, number, tracking] = process.argv.slice(2);
const short = (id) => id.slice(0, 8);

async function findOne(status) {
  if (!/^[0-9a-f]{8}$/.test(number ?? "")) throw new Error("予約の番号は8文字です");
  const { data, error } = await supabase.from("orders").select("id, email, name, status, tracking_number, ship_notified_at").eq("status", status);
  if (error) throw error;
  const hits = data.filter((o) => o.id.startsWith(number));
  if (hits.length !== 1) throw new Error(hits.length ? "番号が重なっています。IDを確かめてください" : `「${status}」の注文に、その番号はありません`);
  return hits[0];
}

async function sendShipMail(order, trackingNumber) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json", "idempotency-key": `order-ship/${order.id}` },
    body: JSON.stringify({
      from: "REMORI <no-reply@remori.jp>",
      to: [order.email],
      reply_to: "remori.official@gmail.com",
      subject: "【REMORI】発送しました",
      text: [
        `${order.name} さま`,
        "",
        `ご予約（番号 ${short(order.id)}）の REMORI 旅のセットを発送しました。`,
        `レターパックのお問い合わせ番号：${trackingNumber}`,
        "日本郵便の「郵便追跡サービス」で、届くまでの様子を見られます。",
        "",
        "届いたら、本のページにスマホをタッチしてください。",
        "届いた商品がこわれていた・ちがう商品が届いたときは、届いてから7日以内に remori.official@gmail.com へご連絡ください。",
      ].join("\n"),
    }),
  });
  if (!res.ok) throw new Error(`発送のメールを送れなかった（${res.status}）。あとで resend-ship で送り直してください`);
  const { error } = await supabase.from("orders").update({ ship_notified_at: new Date().toISOString() }).eq("id", order.id);
  if (error) throw error;
}

if (!command) {
  const { data: orders, error } = await supabase
    .from("orders")
    .select("id, name, postal_code, address, phone, quantity, paid_at, notified_at, notice_attempted_at, refund_status, status, paid_while_closed")
    .order("paid_at");
  if (error) throw error;
  const paid = orders.filter((o) => o.status === "paid");
  console.log(`発送前：${paid.length}件`);
  for (const o of paid) {
    console.log(`\n[${short(o.id)}] ${o.paid_at.slice(0, 10)} ×${o.quantity}`);
    console.log(`〒${o.postal_code} ${o.address}`);
    console.log(`${o.name} さま　${o.phone ?? "（電話番号なし）"}`);
  }
  const check = orders.filter((o) => !o.notified_at || o.refund_status === "failed" || (o.paid_while_closed && o.status === "paid"));
  // 閉じたあとの支払いは、社長へのメールが届いていなくても、ここに必ず出る
  if (check.length) {
    console.log(`\n確かめが要る注文：${check.length}件`);
    for (const o of check) {
      const why = [
        !o.notified_at && "予約の通知メールが送れていない",
        o.refund_status === "failed" && "返金が失敗した（Stripeで確かめる）",
        o.paid_while_closed && o.status === "paid" && "受付を閉じたあとに支払われた（受け付けるか返金するかを決める）",
      ].filter(Boolean);
      console.log(`[${short(o.id)}] ${why.join("／")}`);
    }
  }
} else if (command === "ship") {
  if (!/^[0-9-]{6,40}$/.test(tracking ?? "")) throw new Error("使い方：orders.mjs ship <予約の番号8文字> <追跡番号>");
  const order = await findOne("paid");
  const { data: moved, error } = await supabase
    .from("orders")
    .update({ status: "shipped", shipped_at: new Date().toISOString(), tracking_number: tracking })
    .eq("id", order.id)
    .eq("status", "paid")
    .select("id");
  if (error) throw error;
  if (!moved.length) throw new Error("この注文は、もう支払い済みではありません（キャンセルなど）。発送済みにしていません");
  await sendShipMail(order, tracking);
  console.log(`発送済みにして、メールを送りました：[${short(order.id)}] ${order.name} さま`);
} else if (command === "resend-ship") {
  const order = await findOne("shipped");
  if (order.ship_notified_at) {
    console.log("この注文の発送のメールは、もう送ってあります");
  } else {
    await sendShipMail(order, order.tracking_number);
    console.log(`発送のメールを送りました：[${short(order.id)}] ${order.name} さま`);
  }
} else if (command === "close") {
  // 受付を閉じたあとの決済画面の失効（src/lib/server/stripe.ts の expireOpenCheckouts と同じ）。この予約ページから出した画面だけ
  // 失効に失敗した画面は払えるまま残るので、1件ずつ3回まで試し、残ったものを出して失敗で終える（10/21 Codexの見直し）
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY がありません");
  const headers = { authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` };
  // 失効を頼み、うまくいかなければ画面の今の状態を読み直す（一覧を読んだあとに払われた・失効した画面は、失効の頼みにエラーが返る）。通信のエラーも試し直す
  const statusOf = async (id) => {
    try {
      const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${id}`, { headers });
      return res.ok ? (await res.json()).status : null;
    } catch {
      return null;
    }
  };
  const expireOne = async (id) => {
    for (let i = 0; i < 3; i++) {
      try {
        const done = await fetch(`https://api.stripe.com/v1/checkout/sessions/${id}/expire`, { method: "POST", headers });
        const body = await done.json().catch(() => null);
        if (done.ok && body?.status === "expired") return true;
      } catch {
        // 通信のエラー：下で状態を読み直してから試し直す
      }
      const now = await statusOf(id);
      if (now === "expired") return true;
      if (now === "complete") return "paid";
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
    return false;
  };
  let expired = 0;
  const failed = [];
  const paidMeanwhile = [];
  let after = "";
  for (;;) {
    let res;
    let json = null;
    try {
      res = await fetch(`https://api.stripe.com/v1/checkout/sessions?status=open&limit=100${after ? `&starting_after=${after}` : ""}`, { headers });
      json = await res.json().catch(() => null);
    } catch {
      res = null;
    }
    if (!res?.ok || !json?.data) {
      console.error(`Stripeの一覧を読めなかった（${res?.status ?? "通信のエラー"}）。ここまでに失効させたのは${expired}件です。もう一度 close を実行してください`);
      for (const id of failed) console.error(`失効できなかった画面：${id}`);
      process.exitCode = 1;
      break;
    }
    for (const s of json.data) {
      if (s.metadata?.source !== "remori-reserve") continue;
      const result = await expireOne(s.id);
      if (result === true) expired++;
      else if (result === "paid") paidMeanwhile.push(s.id);
      else failed.push(s.id);
    }
    if (!json.has_more || !json.data.length) break;
    after = json.data[json.data.length - 1].id;
  }
  console.log(`開いていた決済画面を${expired}件、失効させました`);
  if (paidMeanwhile.length) console.log(`失効の前に支払われた画面：${paidMeanwhile.length}件（注文と社長へのメールで確かめる）`);
  if (failed.length) {
    console.error(`失効できなかった画面：${failed.length}件（まだ払えます）。もう一度 close を実行するか、Stripeの管理画面で失効させてください`);
    for (const id of failed) console.error(id);
    process.exitCode = 1;
  }
} else {
  console.log("使い方は、このファイルの先頭を見てください");
}
