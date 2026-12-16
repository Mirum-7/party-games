import { prisma } from "@/server/db";
import { jsonResponse } from "@/server/http/errors";
import { metrics } from "@/server/monitoring";

export const dynamic = "force-dynamic";

// Не накапливаем запросы в пуле во время недоступности БД.
let pending: Promise<boolean> | undefined;

async function ping() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export async function GET() {
  pending ??= ping().finally(() => { pending = undefined; });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), 2000);
  });
  const ready = await Promise.race([pending, timeout]);
  clearTimeout(timer);
  metrics().database(ready);
  return ready
    ? jsonResponse(200, { status: "ready" })
    : jsonResponse(503, { status: "unavailable" });
}
