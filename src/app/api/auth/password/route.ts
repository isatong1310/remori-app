import { finishPassword, loginRoute } from "@/lib/server/two-step";
export async function POST(request: Request) { return loginRoute(() => finishPassword(request)); }
