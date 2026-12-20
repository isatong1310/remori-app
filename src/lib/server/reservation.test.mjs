import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { SourceTextModule, SyntheticModule } from "node:vm";
import ts from "typescript";

// 実際の reservation.ts・stripe.ts を、鍵・通信なしで実行する。DB（orders）とメール・Stripeへの通信だけを差し替える。
async function load(path, mocks) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = new SourceTextModule(output);
  await loaded.link((name) => {
    assert.ok(name in mocks, `想定外の依存: ${name}`);
    const values = mocks[name];
    return new SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    });
  });
  await loaded.evaluate();
  return loaded.namespace;
}

const realTerms = await load("../reservation-terms.ts", {});
const terms = { ...realTerms, POLICY_IS_DRAFT: false, TERMS_UNDECIDED: [] }; // きまりと規約が決まったあとの動き（下書き・決めていない規約の扱いは別のテスト）
const crypto = await import("node:crypto");
process.env.RESEND_API_KEY = "re_test_見本";

// orders だけを持つ、にせのDB。
function fakeDb(rows = [], { failUpdates = [] } = {}) {
  const table = rows.map((r) => ({ ...r }));
  let n = 0;
  const query = (kind, payload, opts) => {
    const filters = [];
    let selected = false;
    const run = async () => {
      const match = (r) => filters.every((f) => f(r));
      if (kind === "select" || kind === "count") return table.filter(match);
      if (kind === "upsert") {
        if (table.some((r) => r[opts.onConflict] === payload[opts.onConflict])) return [];
        const row = { id: `order${++n}-0000-0000`, notified_at: null, notice_attempted_at: null, cancel_notified_at: null, refund_status: null, ...payload };
        table.push(row);
        return selected ? [row] : [];
      }
      if (Object.keys(payload).some((key) => failUpdates.includes(key))) throw new Error("DB update failed");
      const hit = table.filter(match);
      for (const r of hit) Object.assign(r, payload);
      return hit;
    };
    const q = {
      eq(c, v) { filters.push((r) => r[c] === v); return q; },
      in(c, vs) { filters.push((r) => vs.includes(r[c])); return q; },
      is(c, v) { filters.push((r) => (r[c] ?? null) === v); return q; },
      select() { selected = true; return q; },
      async single() { const r = await run(); return { data: r[0] ? structuredClone(r[0]) : null, error: r.length === 1 ? null : new Error("not single") }; },
      async maybeSingle() { const r = await run(); return { data: r[0] ? structuredClone(r[0]) : null, error: null }; },
      then(resolve, reject) {
        return run().then((r) => (kind === "count" ? { count: r.length, error: null } : { data: r, error: null })).then(resolve, reject);
      },
    };
    return q;
  };
  const supabase = {
    from(name) {
      assert.equal(name, "orders");
      return {
        select: (_cols, o) => query(o?.head ? "count" : "select"),
        upsert: (row, o) => query("upsert", row, o),
        update: (v) => query("update", v),
      };
    },
  };
  return { table, supabase };
}

// メール（Resend）とStripeへの通信を記録する。fail に入れたURLは失敗させる。
function fakeFetch({ fail = [] } = {}) {
  const calls = [];
  const state = { fail };
  globalThis.fetch = async (url, init) => {
    calls.push({ url, headers: init.headers, body: init.body });
    if (state.fail.some((f) => url.includes(f))) return new Response(JSON.stringify({ error: { message: "だめ" } }), { status: 500 });
    if (url.includes("stripe.com")) return new Response(JSON.stringify({ id: "cs_test_1", url: "https://checkout.stripe.com/c/pay/cs_test_1" }));
    return new Response("{}");
  };
  calls.state = state;
  return calls;
}

async function reservation(db, t = terms) {
  return load("./reservation.ts", { "server-only": {}, "./clients": { supabase: db.supabase }, "@/lib/reservation-terms": t });
}

// 予約の受付を始めた日のあと（受付の日付の確かめを通す）
const OPEN = Date.parse("2026-11-02T12:00:00+09:00");
const ENV = {
  RESERVE_OPEN: "1",
  RESERVE_FIRST_PRICE: "3980",
  RESERVE_REGULAR_PRICE: "4480",
  RESERVE_FIRST_SLOTS: "30",
  RESERVE_SHIP_BY: "2026年12月25日",
  SELLER_NAME: "見本 太郎",
  SELLER_ADDRESS: "滋賀県見本市1-2-3",
  SELLER_PHONE: "050-0000-0000",
  STRIPE_SECRET_KEY: "sk_test_見本",
  STRIPE_WEBHOOK_SECRET: "whsec_見本",
  RESEND_API_KEY: "re_test_見本",
};
const SELLER = { name: "見本 太郎", address: "滋賀県見本市1-2-3", phone: "050-0000-0000" };

// 2026年11月1日 9:00（日本時間）に支払いが済んだ、この予約ページから出した決済画面の中身。
const PAID_AT = Date.UTC(2026, 10, 1, 0, 0, 0) / 1000;
const META = {
  source: "remori-reserve",
  product: "travel_set",
  price_yen: "3980",
  ship_by: "2026年12月20日", // 買った時点の約束（あとで環境変数を変えても、これが通知に載る）
  policy: "2026-10-17-draft",
  notice_consent: "email-text-v1",
  notice_consent_at: "2026-11-01T00:00:00.000Z",
};
const session = (over = {}) => ({
  id: "cs_test_1",
  payment_status: "paid",
  payment_intent: "pi_1",
  amount_total: 3980,
  currency: "jpy",
  customer_details: { email: "buyer@example.com", name: "カード 名前", phone: "+819000000000", address: null },
  collected_information: {
    shipping_details: { name: "届け先 花子", address: { postal_code: "520-0000", state: "滋賀県", city: "大津市", line1: "見本町1-1", line2: "見本ハイツ101" } },
  },
  metadata: { ...META },
  ...over,
});

test("受付を開くのは、きまりが決まり・Stripeとメールの鍵・販売業者の情報が全部そろったときだけ。閉じたあとも通知は送れる", async () => {
  const { reservationConfig } = await reservation(fakeDb());
  for (const missing of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "RESEND_API_KEY", "SELLER_PHONE", "RESERVE_SHIP_BY"]) {
    assert.equal(reservationConfig({ ...ENV, [missing]: "" }, { now: OPEN }), null, `${missing} がないのに開いた`);
  }
  assert.equal(reservationConfig({ ...ENV, RESERVE_OPEN: "" }, { now: OPEN }), null);
  assert.equal(reservationConfig({ ...ENV, RESERVE_FIRST_PRICE: "30" }, { now: OPEN }), null, "Stripeの最低額50円より安い");
  assert.equal(reservationConfig({ ...ENV, RESERVE_OPEN: "", STRIPE_SECRET_KEY: "" }, { forNotice: true })?.seller.phone, "050-0000-0000");
  assert.equal(reservationConfig({ ...ENV, RESEND_API_KEY: "" }, { forNotice: true }), null, "メールの鍵がなければ通知も送れない");
  assert.equal(reservationConfig(ENV, { now: OPEN })?.firstPrice, 3980);
  // 10/21 社長：予約の受付は11月1日から。条件がそろっていても、その前は開かない
  assert.equal(reservationConfig(ENV, { now: Date.parse("2026-10-31T23:59:59+09:00") }), null, "11月1日より前に開いた");
  assert.ok(reservationConfig(ENV, { now: Date.parse("2026-11-01T00:00:00+09:00") }), "11月1日0時には開く");
  // 予約サイトに出す受付の状態（10/21）：11/1より前は「始まる予定」、過ぎても条件がそろうまでは「準備中」
  const { reservationState } = await reservation(fakeDb());
  assert.equal(reservationState(null, Date.parse("2026-10-31T23:59:59+09:00")), "before");
  assert.equal(reservationState(null, Date.parse("2026-11-01T00:00:00+09:00")), "preparing");
  assert.equal(reservationState(reservationConfig(ENV, { now: OPEN }), OPEN), "open");
  const draft = await reservation(fakeDb(), { ...realTerms, POLICY_IS_DRAFT: true });
  assert.equal(draft.reservationConfig(ENV, { now: OPEN }), null, "キャンセルのきまりが下書きのあいだは開かない");
});

test("手元の開始日上書きは、開発・テスト環境とテスト用の鍵だけ。画面・支払いの受付判定をそろえる", async () => {
  const r = await reservation(fakeDb());
  const now = Date.parse("2026-10-26T12:00:00+09:00");
  const local = { ...ENV, NODE_ENV: "development", RESERVE_TEST_OPENS_AT: "2026-10-26T00:00:00+09:00" };
  for (const NODE_ENV of ["development", "test"]) {
    const env = { ...local, NODE_ENV };
    const config = r.reservationConfig(env, { now });
    assert.ok(config);
    assert.equal(r.reservationState(config, now), "open");
    assert.ok(r.reservationConfig(env, { paidAt: now }));
    assert.equal(r.reservationConfig(env, { now: Date.parse(local.RESERVE_TEST_OPENS_AT) - 1 }), null);
  }
  for (const NODE_ENV of ["production", undefined, "staging", ""]) {
    const env = { ...local, NODE_ENV };
    assert.equal(r.reservationConfig(env, { now }), null, `${NODE_ENV} で開始日を上書きした`);
    assert.equal(r.reservationConfig(env, { paidAt: now }), null);
    assert.ok(r.reservationConfig(env, { now: r.RESERVE_OPENS_AT }));
  }
  for (const STRIPE_SECRET_KEY of ["sk_live_見本", "rk_test_見本", "", undefined]) {
    assert.equal(r.reservationConfig({ ...local, STRIPE_SECRET_KEY }, { now }), null);
  }
  for (const RESERVE_TEST_OPENS_AT of [undefined, "", "不正な日付", "2026-11-02T00:00:00+09:00"]) {
    const env = { ...local, RESERVE_TEST_OPENS_AT };
    assert.equal(r.reservationConfig(env, { now }), null);
    assert.ok(r.reservationConfig(env, { now: r.RESERVE_OPENS_AT }), "通常の開始日を遅らせない");
  }
});

test("手元の開始日上書きでも、受付の終了・設定不足・未確定の規約は通さない", async () => {
  const r = await reservation(fakeDb());
  const now = Date.parse("2026-10-26T12:00:00+09:00");
  const local = { ...ENV, NODE_ENV: "development", RESERVE_TEST_OPENS_AT: "2026-10-26T00:00:00+09:00" };
  for (const missing of ["RESERVE_OPEN", "STRIPE_WEBHOOK_SECRET", "RESEND_API_KEY", "SELLER_NAME", "SELLER_ADDRESS", "SELLER_PHONE", "RESERVE_SHIP_BY"]) {
    assert.equal(r.reservationConfig({ ...local, [missing]: "" }, { now }), null, `${missing} がなくても開いた`);
  }
  assert.equal(r.reservationConfig(local, { now: r.RESERVE_LAST_CHECKOUT_AT }), null);
  assert.ok(r.reservationConfig(local, { paidAt: r.RESERVE_CLOSES_AT - 1 }));
  assert.equal(r.reservationConfig(local, { paidAt: r.RESERVE_CLOSES_AT }), null);
  const draft = await reservation(fakeDb(), { ...terms, POLICY_IS_DRAFT: true });
  assert.equal(draft.reservationConfig(local, { now }), null);
  const undecided = await reservation(fakeDb(), { ...terms, TERMS_UNDECIDED: ["未確定"] });
  assert.equal(undecided.reservationConfig(local, { now }), null);
});

test("先着の残りは、支払いが済んだ数（発送済みを含み、キャンセルは数えない）から出す", async () => {
  const rows = [
    { product: "travel_set", status: "paid" },
    { product: "travel_set", status: "shipped" },
    { product: "travel_set", status: "canceled" },
  ];
  const r = await reservation(fakeDb(rows));
  const config = r.reservationConfig(ENV, { now: OPEN });
  assert.deepEqual(await r.currentOffer({ ...config, firstSlots: 3 }), { priceYen: 3980, label: "先着の予約価格", firstLeft: 1, position: 3, shipBy: "2026年12月25日" });
  assert.deepEqual(await r.currentOffer({ ...config, firstSlots: 2 }), { priceYen: 4480, label: "価格", firstLeft: 0, position: 3, shipBy: "2026年12月25日" });
});

test("発送の期限は予約の順で分ける（10/22 社長「注文順」）。形がおかしい期限の書き方では受付を開かない", async () => {
  const r = await reservation(fakeDb());
  const plan = r.parseShipPlan("2=2026年11月22日;4=2026年11月29日;*=2026年12月13日", undefined);
  assert.deepEqual(plan, [
    { upTo: 2, date: "2026年11月22日" },
    { upTo: 4, date: "2026年11月29日" },
    { upTo: null, date: "2026年12月13日" },
  ]);
  assert.deepEqual([1, 2, 3, 4, 5, 300].map((n) => r.shipByFor(plan, n)), ["2026年11月22日", "2026年11月22日", "2026年11月29日", "2026年11月29日", "2026年12月13日", "2026年12月13日"]);
  assert.deepEqual(r.shipPlanLines(plan), ["1〜2番目：2026年11月22日まで", "3〜4番目：2026年11月29日まで", "5番目から：2026年12月13日まで"]);
  assert.deepEqual(r.parseShipPlan(undefined, "2026年12月25日"), [{ upTo: null, date: "2026年12月25日" }], "書き方がなければ全員同じ期限");
  assert.equal(r.parseShipPlan(undefined, "12月下旬"), null, "日付でない期限では開かない");
  assert.ok(r.parseShipPlan("2=2026年11月22日;4=2026年11月22日;*=2026年11月29日", undefined), "同じ日が続くのはよい");
  for (const bad of ["2=2026年11月22日", "4=2026年11月22日;2=2026年11月29日;*=2026年12月13日", "*=2026年11月22日;3=2026年11月29日", "0=2026年11月22日;*=2026年11月29日", "2=;*=2026年11月29日", "見本", "*=not-a-date", "2=2026年11月29日;*=2026年11月22日", "*=2026年2月30日"]) {
    assert.equal(r.parseShipPlan(bad, undefined), null, `${bad} を受けた`);
  }
  // 支払いが済んだ数から、次の予約の番目と期限を出す（キャンセルは数えない）
  const rows = [{ product: "travel_set", status: "paid" }, { product: "travel_set", status: "shipped" }, { product: "travel_set", status: "canceled" }];
  const r2 = await reservation(fakeDb(rows));
  const config = r2.reservationConfig({ ...ENV, RESERVE_SHIP_PLAN: "2=2026年11月22日;*=2026年12月13日" }, { now: OPEN });
  const offer = await r2.currentOffer(config);
  assert.equal(offer.position, 3);
  assert.equal(offer.shipBy, "2026年12月13日");
  assert.equal(r2.reservationConfig({ ...ENV, RESERVE_SHIP_PLAN: "2=2026年11月22日" }, { now: OPEN }), null, "最後が「*」でない（上限がある）書き方では開かない");
});

test("予約の受付は11月14日まで（10/22 社長）。新しい決済画面は23:30まで（30分で切れるので0時を過ぎて払えない）。支払いは0時までが受付の中。閉じたあとも通知は送れる", async () => {
  const { reservationConfig, reservationState } = await reservation(fakeDb());
  assert.ok(reservationConfig(ENV, { now: Date.parse("2026-11-14T23:29:59+09:00") }), "23:29はまだ決済画面を作れる");
  const last = Date.parse("2026-11-14T23:30:00+09:00");
  assert.equal(reservationConfig(ENV, { now: last }), null, "23:30を過ぎても決済画面を作れた");
  assert.equal(reservationState(null, last), "closed");
  // 支払いの知らせが0時をまたいで届いても、支払った時刻が0時より前なら受付の中
  assert.ok(reservationConfig(ENV, { now: Date.parse("2026-11-15T00:00:05+09:00"), paidAt: Date.parse("2026-11-14T23:59:59+09:00") }), "23:59の支払いを受付の外にした");
  assert.equal(reservationConfig(ENV, { paidAt: Date.parse("2026-11-15T00:00:00+09:00") }), null, "0時の支払いを受付の中にした");
  assert.equal(reservationConfig(ENV, { now: last, forNotice: true })?.seller.name, "見本 太郎");
});

test("先着の最後の1つを同時に2人が押したとき：2人とも同じ番目・先着の価格・早い方の期限で受ける（お客さまに不利にならない側。docs/reservation.md）", async () => {
  const rows = Array.from({ length: 99 }, () => ({ product: "travel_set", status: "paid" }));
  const r = await reservation(fakeDb(rows));
  const config = r.reservationConfig({ ...ENV, RESERVE_FIRST_SLOTS: "100", RESERVE_SHIP_PLAN: "100=2026年11月22日;*=2026年11月29日" }, { now: OPEN });
  const [a, b] = await Promise.all([r.currentOffer(config), r.currentOffer(config)]);
  assert.deepEqual(a, b);
  assert.equal(a.position, 100);
  assert.equal(a.priceYen, 3980);
  assert.equal(a.shipBy, "2026年11月22日");
});

test("支払いが済んだら1行入れて、13条の6つと『買った時点の』発送の期限・きまりを書いた通知を1回だけ送る", async () => {
  const db = fakeDb();
  const calls = fakeFetch();
  const r = await reservation(db);

  const first = await r.recordPaidOrder(session(), PAID_AT);
  assert.equal(await r.notifyOrder(first.order, SELLER), "sent");
  const again = await r.recordPaidOrder(session(), PAID_AT);
  assert.equal(again.order.id, first.order.id);
  assert.equal(await r.notifyOrder(again.order, SELLER), "already");

  assert.equal(db.table.length, 1);
  assert.equal(calls.length, 1);
  const mail = JSON.parse(calls[0].body);
  assert.equal(calls[0].headers["idempotency-key"], `order-notice/${first.order.id}`);
  for (const must of [
    "ご予約を受け付けました",
    "名前：見本 太郎", "住所：滋賀県見本市1-2-3", "電話番号：050-0000-0000",
    "お受け取りした金額：3,980円",
    "お受け取りした日：2026年11月1日",
    "商品：REMORI 旅のセット × 1",
    "2026年12月20日までに発送",
    "発送の前：いつでもキャンセルでき",
  ]) assert.ok(mail.text.includes(must), `通知に「${must}」がない`);
  assert.ok(mail.text.includes("〒520-0000 滋賀県 大津市 見本町1-1 見本ハイツ101 届け先 花子"));
  const row = db.table[0];
  assert.equal(row.ship_by, "2026年12月20日");
  assert.equal(row.policy_version, "2026-10-17-draft");
  assert.equal(row.notice_consent_at, "2026-11-01T00:00:00.000Z");
  assert.ok(row.notice_attempted_at && row.notified_at);
});

test("この予約ページから出していない決済・日本円でない決済・支払い前・届け先や約束が欠けた決済は入れない", async () => {
  const db = fakeDb();
  const r = await reservation(db);
  const cases = [
    [session({ metadata: { ...META, source: "" } }), "not-ours"],
    [session({ metadata: { ...META, product: "other" } }), "not-ours"],
    [session({ currency: "usd" }), "not-ours"],
    [session({ payment_status: "unpaid" }), "unpaid"],
    [session({ metadata: { ...META, ship_by: "" } }), "missing-terms"],
    [session({ metadata: { ...META, policy: "ない版" } }), "missing-terms"],
    [session({ collected_information: null, customer_details: { email: "a@example.com", name: "x", address: null } }), "missing-address"],
  ];
  for (const [s, reason] of cases) assert.deepEqual(await r.recordPaidOrder(s, PAID_AT), { skip: reason });
  assert.equal(db.table.length, 0);
});

test("メールが送れなかったら投げて、送った印を付けない。23時間以内なら送り直す。23時間をこえたら自動では送らない", async () => {
  const db = fakeDb();
  const calls = fakeFetch({ fail: ["resend.com"] });
  const r = await reservation(db);
  const { order } = await r.recordPaidOrder(session(), PAID_AT);
  const t0 = Date.parse("2026-11-01T00:00:05Z");
  await assert.rejects(r.notifyOrder(order, SELLER, t0));
  assert.equal(db.table[0].notified_at, null);
  assert.ok(db.table[0].notice_attempted_at);

  calls.state.fail = [];
  assert.equal(await r.notifyOrder({ ...db.table[0] }, SELLER, t0 + 60 * 60 * 1000), "sent", "1時間後の送り直し");

  const late = fakeDb([{ ...db.table[0], id: "order9-0000-0000", notified_at: null, notice_attempted_at: "2026-11-01T00:00:05.000Z" }]);
  const lateCalls = fakeFetch();
  const r2 = await reservation(late);
  assert.equal(await r2.notifyOrder(late.table[0], SELLER, t0 + 25 * 60 * 60 * 1000), "needsCheck");
  assert.equal(lateCalls.length, 0, "重複防止が切れたあとは送らない");
});

test("返金の知らせが注文より先に来たら投げて（Stripeが送り直す）、注文ができてからキャンセルにする", async () => {
  const db = fakeDb();
  fakeFetch();
  const r = await reservation(db);
  await assert.rejects(r.markRefunded({ payment_intent: "pi_1", refunded: true }), r.OrderNotYet);
  await r.recordPaidOrder(session(), PAID_AT);
  await r.markRefunded({ payment_intent: "pi_1", refunded: true });
  assert.equal(db.table[0].status, "canceled");
  assert.equal(db.table[0].refund_status, "refunded");
});

test("返金のメールが失敗しても、キャンセルにはしてある。送り直しでメールだけ送る。一部の返金は扱わない", async () => {
  const db = fakeDb([{ id: "order9-0000-0000", stripe_payment_intent: "pi_9", email: "b@example.com", name: "返金 さん", price_yen: 4480, quantity: 1, status: "paid", cancel_notified_at: null }]);
  const calls = fakeFetch({ fail: ["resend.com"] });
  const r = await reservation(db);
  assert.equal(await r.markRefunded({ payment_intent: "pi_9", refunded: false }), null);
  await assert.rejects(r.markRefunded({ payment_intent: "pi_9", refunded: true }));
  assert.equal(db.table[0].status, "canceled", "メールより先に状態を変える");
  assert.equal(db.table[0].cancel_notified_at, null);

  calls.state.fail = [];
  await r.markRefunded({ payment_intent: "pi_9", refunded: true });
  await r.markRefunded({ payment_intent: "pi_9", refunded: true });
  assert.ok(db.table[0].cancel_notified_at);
  const sent = calls.filter((c) => c.url.includes("resend.com") && JSON.parse(c.body).text.includes("4,480円をカードに返金しました"));
  assert.equal(sent.length, 2, "失敗した1回と、送り直しの1回だけ（3回目は送らない）");
});

test("返金メールの送信後にDB更新が失敗しても、重複防止の期限を過ぎたら再送せず確認を求める", async () => {
  const failUpdates = ["cancel_notified_at"];
  const db = fakeDb([{ id: "order9", stripe_payment_intent: "pi_9", email: "b@example.com", name: "返金 さん", price_yen: 3480, status: "paid", cancel_notified_at: null }], { failUpdates });
  const calls = fakeFetch();
  const r = await reservation(db);
  const charge = { payment_intent: "pi_9", refunded: true };
  const now = Date.parse("2026-10-26T12:00:00+09:00");
  await assert.rejects(r.markRefunded(charge, now), /DB update failed/);
  assert.equal(db.table[0].status, "canceled");
  assert.equal(db.table[0].canceled_at, new Date(now).toISOString());
  assert.equal(calls.length, 1, "メール送信自体は成功している");
  failUpdates.length = 0;
  assert.equal(await r.markRefunded(charge, now + 25 * 60 * 60 * 1000), "needsCheck");
  assert.equal(calls.length, 1, "Resendの重複防止が切れた後は送らない");
  assert.equal(db.table[0].cancel_notified_at, null);
  const unknown = await reservation(fakeDb([{ ...db.table[0], canceled_at: null }]));
  assert.equal(await unknown.markRefunded(charge, now), "needsCheck", "最初の送信時刻を判断できない場合も送らない");
});

test("返金メールは23時間以内なら同じ重複防止キーで再試行し、最初のキャンセル日時を保つ", async () => {
  const db = fakeDb([{ id: "order9", stripe_payment_intent: "pi_9", email: "b@example.com", name: "返金 さん", price_yen: 3480, status: "paid", cancel_notified_at: null }]);
  const calls = fakeFetch({ fail: ["resend.com"] });
  const r = await reservation(db);
  const charge = { payment_intent: "pi_9", refunded: true };
  const now = Date.parse("2026-10-26T12:00:00+09:00");
  await assert.rejects(r.markRefunded(charge, now));
  calls.state.fail = [];
  await r.markRefunded(charge, now + 23 * 60 * 60 * 1000);
  assert.equal(db.table[0].canceled_at, new Date(now).toISOString());
  assert.ok(db.table[0].cancel_notified_at);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].headers["idempotency-key"], calls[1].headers["idempotency-key"]);
  await r.markRefunded(charge, now + 25 * 60 * 60 * 1000);
  assert.equal(calls.length, 2, "送信済みなら期限後も送らない");
});

test("受付を閉じたあとに届いた支払い：最初の記録のときに印を付け、社長に1回だけ知らせる（受付中の支払いには送らない）", async () => {
  const db = fakeDb();
  const calls = fakeFetch();
  const r = await reservation(db);
  const { order } = await r.recordPaidOrder(session(), PAID_AT, true);
  assert.equal(order.paid_while_closed, true);
  await r.alertPaidWhileClosed(order);
  // Stripeの送り直し（受付を開き直したあと）でも、最初の印のまま・知らせは増えない
  const again = await r.recordPaidOrder(session(), PAID_AT, false);
  assert.equal(again.order.paid_while_closed, true);
  await r.alertPaidWhileClosed(again.order);
  const toOwner = calls.filter((c) => c.url.includes("resend.com") && JSON.parse(c.body).subject.includes("受付を閉じたあとに"));
  assert.equal(toOwner.length, 1);
  assert.ok(!JSON.parse(toOwner[0].body).text.includes("通知を送っています"), "まだ送っていない通知を、送ったと言わない");
  // 知らせようとしてから23時間をこえて、知らせた印がなければ、自動では送らない（Resendの重複防止は24時間）
  const stale = await reservation(fakeDb([{ id: "order7-0000-0000", paid_while_closed: true, closed_alert_attempted_at: "2026-11-01T00:00:00.000Z", closed_alerted_at: null }]));
  assert.equal(await stale.alertPaidWhileClosed({ id: "order7-0000-0000", paid_while_closed: true, closed_alert_attempted_at: "2026-11-01T00:00:00.000Z", closed_alerted_at: null }, Date.parse("2026-11-02T00:00:01.000Z")), "needsCheck");
  const open = await reservation(fakeDb());
  const paidOpen = await open.recordPaidOrder(session(), PAID_AT, false);
  await open.alertPaidWhileClosed(paidOpen.order);
  assert.equal(calls.filter((c) => c.url.includes("resend.com") && JSON.parse(c.body).subject.includes("受付を閉じたあとに")).length, 1);
});

test("返金があとから失敗したら、注文に印を付けて社長にだけ知らせる（1回だけ）", async () => {
  const db = fakeDb([{ id: "order9-0000-0000", stripe_payment_intent: "pi_9", status: "canceled", refund_status: "refunded" }]);
  const calls = fakeFetch();
  const r = await reservation(db);
  assert.equal(await r.markRefundFailed({ payment_intent: "pi_9", status: "pending", id: "re_1" }), null);
  await r.markRefundFailed({ payment_intent: "pi_9", status: "failed", id: "re_1" });
  await r.markRefundFailed({ payment_intent: "pi_9", status: "failed", id: "re_1" });
  assert.equal(db.table[0].refund_status, "failed");
  assert.equal(calls.length, 1);
  const mail = JSON.parse(calls[0].body);
  assert.deepEqual(mail.to, ["remori.official@gmail.com"]);
  assert.ok(mail.text.includes("返金が、Stripeで失敗しました"));
});

test("Stripeの決済画面：カードだけ・日本円・届け先は日本だけ・電話番号・30分で切れる・戻り先にセッションID", async () => {
  const calls = fakeFetch();
  process.env.STRIPE_SECRET_KEY = "sk_test_見本";
  const { createCheckoutSession, formEncode } = await load("./stripe.ts", { "server-only": {}, "node:crypto": crypto });
  assert.equal(formEncode({ a: [{ b: { c: 1 } }] }).toString(), "a%5B0%5D%5Bb%5D%5Bc%5D=1");

  const before = Math.floor(Date.now() / 1000);
  const out = await createCheckoutSession({ productName: "REMORI 旅のセット", priceYen: 3980, baseUrl: "https://remori.jp", submitMessage: "発送", metadata: { product: "travel_set" } });
  assert.equal(out.url, "https://checkout.stripe.com/c/pay/cs_test_1");
  const p = calls[0].body;
  assert.equal(calls[0].headers["Stripe-Version"], "2026-09-30.endive");
  assert.equal(p.get("allowed_payment_method_types[0]"), "card");
  assert.equal(p.get("allowed_payment_method_types[1]"), null);
  assert.equal(p.get("payment_method_types[0]"), null, "廃止された指定を送らない");
  assert.equal(p.get("mode"), "payment");
  assert.equal(p.get("line_items[0][price_data][currency]"), "jpy");
  assert.equal(p.get("line_items[0][price_data][unit_amount]"), "3980");
  assert.equal(p.get("shipping_address_collection[allowed_countries][0]"), "JP");
  assert.equal(p.get("phone_number_collection[enabled]"), "true");
  assert.equal(p.get("success_url"), "https://remori.jp/reserve/done?session_id={CHECKOUT_SESSION_ID}");
  const expires = Number(p.get("expires_at"));
  assert.ok(expires >= before + 1800 && expires <= before + 1805);

  fakeFetch({ fail: ["stripe.com"] });
  await assert.rejects(createCheckoutSession({ productName: "x", priceYen: 100, baseUrl: "https://remori.jp", submitMessage: "", metadata: {} }), /Stripe checkout 500: だめ/);
  // 締め切りを過ぎて支払えてしまう決済画面は、Stripeに頼む前に止める（DBを待つあいだに23:30を越えても0時を過ぎない）
  const callsBefore = calls.length;
  await assert.rejects(
    createCheckoutSession({ productName: "x", priceYen: 100, baseUrl: "https://remori.jp", submitMessage: "", metadata: {}, notAfter: Date.now() + 29 * 60 * 1000 }),
    /締め切りを過ぎる/,
  );
  assert.equal(calls.length, callsBefore, "締め切りを過ぎる決済画面をStripeに頼んだ");
});

test("決済に持たせる印：この予約ページの印・商品・価格・買った時点の発送の期限ときまりの版・同意の版と時刻", async () => {
  const r = await reservation(fakeDb());
  // きまりの版は、決済を作った時点の版（いまは CURRENT_POLICY）。古い版で買った注文は、その版のまま通知に載る（上のテスト）
  assert.deepEqual(r.checkoutMetadata(3980, "2026年12月20日", "2026-11-01T00:00:00.000Z"), { ...META, policy: realTerms.CURRENT_POLICY });
});

test("Stripeからの知らせの署名：正しいものだけ通す（中身の書きかえ・別の鍵・5分より古いものは通さない）", async () => {
  const { verifyStripeSignature } = await load("./stripe.ts", { "server-only": {}, "node:crypto": crypto });
  const secret = "whsec_見本";
  const payload = JSON.stringify({ type: "checkout.session.completed" });
  const now = 1_800_000_000;
  const sign = (t, body = payload, key = secret) => createHmac("sha256", key).update(`${t}.${body}`).digest("hex");
  assert.equal(verifyStripeSignature(payload, `t=${now},v1=${sign(now)}`, secret, now), true);
  assert.equal(verifyStripeSignature(payload, `t=${now},v1=deadbeef,v1=${sign(now)}`, secret, now), true);
  assert.equal(verifyStripeSignature(payload + " ", `t=${now},v1=${sign(now)}`, secret, now), false);
  assert.equal(verifyStripeSignature(payload, `t=${now},v1=${sign(now, payload, "whsec_別")}`, secret, now), false);
  assert.equal(verifyStripeSignature(payload, `t=${now - 301},v1=${sign(now - 301)}`, secret, now), false);
  assert.equal(verifyStripeSignature(payload, null, secret, now), false);
  assert.equal(verifyStripeSignature(payload, `t=${now},v1=${sign(now)}`, "", now), false);
});

test("利用規約に決めていないことが残っているあいだは、予約の受付を開かない（10/22 Codexの最後の確認①）", async () => {
  const undecided = await reservation(fakeDb(), { ...terms, TERMS_UNDECIDED: ["サービスを終えるとき：何か月前に知らせるか"] });
  assert.equal(undecided.reservationConfig(ENV, { now: OPEN }), null);
  assert.ok(undecided.reservationConfig(ENV, { forNotice: true }), "支払い済みの人への通知は送れる");
  const decided = await reservation(fakeDb());
  assert.ok(decided.reservationConfig(ENV, { now: OPEN }));
  assert.deepEqual(realTerms.TERMS_UNDECIDED, [], "10/22 社長が3つとも決めた");
});

test("署名付きwebhookの入口から予約・返金を2回ずつ処理しても、注文1行・各メール1通。署名なしは何もしない", async (t) => {
  const local = { ...ENV, NODE_ENV: "test", RESERVE_TEST_OPENS_AT: "2026-10-01T00:00:00+09:00" };
  const previous = Object.fromEntries(Object.keys(local).map((key) => [key, process.env[key]]));
  Object.assign(process.env, local);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const db = fakeDb();
  const calls = fakeFetch();
  const r = await reservation(db);
  const stripe = await load("./stripe.ts", { "server-only": {}, "node:crypto": crypto });
  const webhook = await load("../../app/api/stripe/webhook/route.ts", { "@/lib/server/reservation": r, "@/lib/server/stripe": stripe });
  const paid = { id: "evt_paid", type: "checkout.session.completed", created: Date.parse("2026-10-26T12:00:00+09:00") / 1000, data: { object: session() } };
  const refund = { id: "evt_refund", type: "charge.refunded", created: paid.created + 60, data: { object: { payment_intent: "pi_1", refunded: true } } };
  const request = (event, signed = true) => {
    const body = JSON.stringify(event);
    const at = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", local.STRIPE_WEBHOOK_SECRET).update(`${at}.${body}`).digest("hex");
    return new Request("http://localhost/api/stripe/webhook", { method: "POST", body, headers: signed ? { "stripe-signature": `t=${at},v1=${signature}` } : {} });
  };
  assert.equal((await webhook.POST(request(paid, false))).status, 400);
  assert.equal(db.table.length, 0);
  assert.equal(calls.length, 0);
  for (const event of [paid, paid]) assert.equal((await webhook.POST(request(event))).status, 200);
  assert.equal(db.table.length, 1);
  assert.equal(db.table[0].status, "paid");
  assert.equal(db.table[0].paid_while_closed, false, "手元で開いた予約を受付時間外と誤判定しない");
  assert.equal(calls.length, 1);
  for (const event of [refund, refund, paid]) assert.equal((await webhook.POST(request(event))).status, 200);
  assert.equal(db.table.length, 1);
  assert.equal(db.table[0].status, "canceled");
  assert.ok(db.table[0].cancel_notified_at);
  assert.deepEqual(calls.map((c) => JSON.parse(c.body).subject), ["【REMORI】ご予約を受け付けました", "【REMORI】ご予約のキャンセルと返金"]);
});

test("返金でキャンセルになった注文は、あとから注文の知らせが送り直されても、受付のメールを送らない（10/22 Codexの最後の確認②）", async () => {
  const db = fakeDb();
  const calls = fakeFetch({ fail: ["resend.com"] });
  const r = await reservation(db);
  const { order } = await r.recordPaidOrder(session(), PAID_AT);
  await assert.rejects(r.notifyOrder(order, SELLER), "1回目の受付のメールは送れなかった");
  calls.state.fail = [];
  await r.markRefunded({ payment_intent: "pi_1", refunded: true });
  const sentBefore = calls.length;
  const again = await r.recordPaidOrder(session(), PAID_AT);
  // 手もとの注文が古い（キャンセル前に読んだ）ままでも、送る直前に読み直して止める
  assert.equal(await r.notifyOrder({ ...again.order, status: "paid" }, SELLER), "canceled");
  assert.equal(calls.length, sentBefore, "受付のメールは送らない");
  assert.equal(db.table[0].notified_at, null);
});
