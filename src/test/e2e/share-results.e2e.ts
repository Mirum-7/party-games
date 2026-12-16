import { expect, test } from "@playwright/test";
import { openIndependentContexts, toPlayingApi, type ApiRoom } from "./acceptance-helpers";
import { API_PREFIX, createGameViaApi, joinGameViaApi, originHeaders } from "./helpers";

test("Предпросмотр PNG содержит только рейтинг, без слов и кода комнаты", async ({ browser }) => {
  const names = ["Лена", "Анна", "Дима", "Кирилл"];
  const { pages, close } = await openIndependentContexts(browser, names);
  const [host] = pages;
  try {
    const created = await createGameViaApi(host.request, names[0]);
    const code = created.state.game.code;
    const room: ApiRoom = { code, members: [] };
    for (const [i, page] of pages.entries()) {
      const joined = i === 0 ? created : await joinGameViaApi(page.request, code, names[i]);
      room.members.push({ name: names[i], ctx: page.request, id: joined.state.viewer.playerId });
    }
    await toPlayingApi(room, ["Марс", "Луна", "Венера", "Земля"]);
    for (const action of ["guessed", "finish"]) {
      const response = await host.request.post(`${API_PREFIX}/${code}/${action}`, {
        headers: originHeaders,
      });
      expect(response.status()).toBe(200);
    }

    await host.goto(`/game/${code}`);
    await expect(host.getByRole("heading", { name: "Итоги игры" })).toBeVisible();
    const labels: string[] = [];
    await host.exposeFunction("recordLabel", (value: string) => labels.push(value));
    await host.evaluate(() => {
      const original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (...args) {
        if (this.canvas.getAttribute("aria-label") === "Предпросмотр результатов") {
          const record = (window as Window & { recordLabel?: (text: string) => void }).recordLabel;
          record?.(args[0]);
        }
        original.apply(this, args);
      };
    });
    await host.getByRole("button", { name: "Поделиться результатами" }).click();
    const dialog = host.getByRole("dialog");
    await expect(dialog.getByLabel("Предпросмотр результатов")).toBeVisible();
    const download = dialog.getByRole("button", { name: "Скачать PNG" });
    await expect(download).toBeEnabled();
    await expect.poll(() => labels.length).toBe(17);
    expect(labels).toEqual([
      "Words Game",
      "Итоги игры",
      "Место",
      "Игрок",
      "Очки",
      "1",
      "4",
      names[0],
      "—",
      "0",
      names[1],
      "—",
      "0",
      names[2],
      "—",
      "0",
      names[3],
    ]);
    const file = host.waitForEvent("download");
    await download.click();
    expect((await file).suggestedFilename()).toBe("words-game.png");
  } finally {
    await close();
  }
});
