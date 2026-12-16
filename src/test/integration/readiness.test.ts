import { expect, test } from "bun:test";
import { GET } from "@/app/api/ready/route";

test("Readiness проверяет подключение к тестовой БД", async () => {
  const response = await GET();
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({ status: "ready" });
});
