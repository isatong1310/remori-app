import { authClient } from "@/lib/server/auth";
import { cookies } from "next/headers";
import { TWO_STEP_COOKIE } from "@/lib/server/auth-proof";

export async function POST() {
  (await cookies()).delete(TWO_STEP_COOKIE);
  await (await authClient()).auth.signOut();
  return Response.json({ ok: true });
}
