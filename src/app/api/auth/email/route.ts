import { loginRoute, startEmail } from "@/lib/server/two-step";
export async function POST(request: Request) { return loginRoute(() => startEmail(request)); }
