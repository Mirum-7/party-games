import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import manifest from "@/app/manifest";

const worker = readFileSync("public/sw.js", "utf8");

function serviceWorker(network?: Response) {
  type FetchEvent = { request: object; respondWith: (response: Promise<Response>) => void };
  let handle: (event: FetchEvent) => void;
  const writes: string[] = [];
  runInNewContext(worker, {
    URL, Response,
    self: {
      location: { origin: "https://example.org" },
      addEventListener(name: string, handler: typeof handle) {
        if (name === "fetch") handle = handler;
      },
    },
    fetch: async () => {
      if (!network) throw new Error("offline");
      return network;
    },
    caches: {
      match: async (path: string) => new Response(path),
      open: async () => ({
        match: async () => undefined,
        put: async (request: Request) => { writes.push(request.url); },
      }),
    },
  });
  function navigate(path: string, headers = {}, options = {}) {
    let result: Promise<Response> | undefined;
    handle({
      request: {
        url: new URL(path, "https://example.org").href,
        method: "GET", headers: new Headers(headers), mode: "navigate", destination: "document",
        ...options,
      },
      respondWith(response) { result = response; },
    });
    return result;
  }
  return { navigate, writes };
}

test("Резервная страница только для навигации без сети", async () => {
  const { navigate } = serviceWorker();
  expect(await (await navigate("/game/ABC"))?.text()).toBe("/offline.html");
  expect(navigate("/game/ABC", {}, { destination: "iframe" })).toBeUndefined();
  expect(navigate("/game/ABC", {}, { method: "POST" })).toBeUndefined();
  expect(navigate("/api/v1/games/ABC/state")).toBeUndefined();
  expect(navigate("/game/ABC?_rsc=hash")).toBeUndefined();
  expect(navigate("/game/ABC", { RSC: "1" })).toBeUndefined();
  expect(navigate("/events", { Accept: "text/event-stream" })).toBeUndefined();
  expect(navigate("https://external.org/")).toBeUndefined();
  const online = serviceWorker(new Response("error", { status: 503 }));
  expect((await online.navigate("/"))?.status).toBe(503);
  expect(online.writes).toEqual([]);
});

test("В кэш попадает только неизменяемая статика сборки", async () => {
  for (const policy of ["no-store", "private, immutable", "public, immutable"]) {
    const { navigate, writes } = serviceWorker(new Response("script", {
      headers: { "Content-Type": "application/javascript", "Cache-Control": policy },
    }));
    const script = { mode: "cors", destination: "script" };
    await navigate("/_next/static/chunks/hash.js", {}, script);
    await navigate("/game/hash.js", {}, script);
    expect(writes).toEqual(policy === "public, immutable" ? ["https://example.org/_next/static/chunks/hash.js"] : []);
  }
});

test("Размеры иконок соответствуют манифесту", () => {
  expect(manifest().display).toBe("standalone");
  for (const icon of manifest().icons ?? []) {
    const png = readFileSync("public" + icon.src);
    expect(png.readUInt32BE(16) + "x" + png.readUInt32BE(20)).toBe(icon.sizes!);
  }
});
