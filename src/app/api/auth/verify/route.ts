import { loginRoute, verifyEmail } from "@/lib/server/two-step";
export async function POST(request: Request) { return loginRoute(() => verifyEmail(request)); }
