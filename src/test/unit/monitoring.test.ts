import { expect, test } from "bun:test";
import { GET as health } from "@/app/api/health/route";
import { Metrics } from "@/server/monitoring";

test("Liveness не зависит от БД и не кэшируется", async () => {
  const response = health();
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({ status: "ok" });
});

test("Мониторинг сбрасывает интервальные счётчики и сохраняет активные SSE", () => {
  const metrics = new Metrics();
  metrics.command(10);
  metrics.command(35);
  metrics.apiError(409);
  metrics.apiError(500);
  metrics.sseOpen();
  metrics.database(true);
  metrics.database(false);
  expect(JSON.parse(metrics.flush())).toEqual({
    event: "metrics", commands: 2, commandTotalMs: 45, commandMaxMs: 35,
    api4xx: 1, api5xx: 1, sseActive: 1, sseOpened: 1, sseClosed: 0,
    dbChecks: 2, dbFailures: 1,
  });
  expect(JSON.parse(metrics.flush())).toMatchObject({ sseActive: 1, commands: 0, dbChecks: 0 });
  metrics.sseClose();
  expect(JSON.parse(metrics.flush())).toMatchObject({ sseActive: 0, sseClosed: 1 });
});
