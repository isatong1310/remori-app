import { z } from "zod";
import { currentUser } from "@/lib/server/auth";
import { supabase } from "@/lib/server/clients";
import { jsonError, parseBody } from "@/lib/server/api";
import { RegisterSchema, registerAppTrip } from "@/lib/server/trip-registration";

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  const parsed = await parseBody(request, z.object({ requestId: z.uuid(), trip: RegisterSchema }));
  if (!parsed.success) return jsonError(400, "思い出の情報を確かめてね");
  const remoris = await supabase.from("remoris").select("id", { count: "exact", head: true }).eq("owner_id", user.id);
  if (remoris.error) throw remoris.error;
  if (!remoris.count) return jsonError(409, "はじめに、きみのREMORIをつないでね", "UNLINKED");
  const trip = await registerAppTrip(user.id, parsed.data.requestId, parsed.data.trip);
  if (!trip) return jsonError(409, "思い出を用意しているよ。少ししてから、もう一度ためしてね");
  return Response.json(trip, { headers: { "Cache-Control": "private, no-store" } });
}
