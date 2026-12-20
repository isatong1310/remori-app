import { loginRoute, loginStatus } from "@/lib/server/two-step";
export async function GET() { return loginRoute(loginStatus); }
