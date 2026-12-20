import { z } from "zod";
import { jsonError, parseBody } from "@/lib/server/api";
import { checkoutMetadata, currentOffer, RESERVE_CLOSES_AT, reservationConfig } from "@/lib/server/reservation";
import { CheckoutClosedError, createCheckoutSession } from "@/lib/server/stripe";
import { CANCEL_POLICY, NOTICE_CONSENT, PRODUCT } from "@/lib/reservation-terms";

// agree：利用規約・特商法の表記への同意と、予約の確認（特定商取引法13条の通知）を文字のメールで受け取る同意（13条2項）。
// consent：画面に出した同意の言葉の版。同意した時刻とあわせて決済に持たせ、注文に残す（10/17 Codexの見直し⑦）。
// priceYen：画面に出ていた価格。押すまでに先着がなくなって価格が変わったら、決済に進まず画面を出し直してもらう。
const ReserveSchema = z.object({
  agree: z.literal(true),
  consent: z.literal(NOTICE_CONSENT.version),
  priceYen: z.number().int().positive(),
});

// 予約：Stripeの決済画面（30分で切れる・カードだけ）をつくって、そのURLを返す。
export async function POST(request: Request) {
  const parsed = await parseBody(request, ReserveSchema);
  if (!parsed.success) return jsonError(400, "同意のチェックを確かめて、もう一度押してね。");
  const config = reservationConfig();
  if (!config) return jsonError(409, "予約の受付は、まだ始まっていないよ。");

  try {
    const offer = await currentOffer(config);
    if (offer.priceYen !== parsed.data.priceYen) {
      return jsonError(409, "価格が変わりました。画面を開き直して、新しい価格を確かめてね。");
    }
    const baseUrl = process.env.APP_BASE_URL ?? new URL(request.url).origin;
    // 決済画面のボタンの下にも、発送の期限とキャンセル・返品のきまりを全部出す（12条の6・15条の3、同⑥）
    const submitMessage = [`${offer.shipBy}までに発送します（予約の順に発送・${offer.position}番目）。`, ...CANCEL_POLICY, `くわしくは ${baseUrl}/legal`].join("\n");
    const session = await createCheckoutSession({
      productName: PRODUCT.name,
      priceYen: offer.priceYen,
      baseUrl,
      submitMessage,
      metadata: checkoutMetadata(offer.priceYen, offer.shipBy, new Date().toISOString()),
      notAfter: RESERVE_CLOSES_AT,
    });
    return Response.json({ url: session.url });
  } catch (e) {
    if (e instanceof CheckoutClosedError) return jsonError(409, "予約の受付は、終わりました。");
    console.error("reserve failed", e instanceof Error ? e.message.slice(0, 120) : "unknown");
    return jsonError(500, "うまくいかなかったみたい。少ししてから、もう一度押してね。");
  }
}
