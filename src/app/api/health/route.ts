import { jsonResponse } from "@/server/http/errors";

export const dynamic = "force-dynamic";

export function GET() {
  return jsonResponse(200, { status: "ok" });
}
