import { test, expect } from "@playwright/test";
import { newBrowserContext, APP_ORIGIN, joinGameViaApi, newScenarioContext } from "./helpers";

test("Имя только по согласию, тема, возврат, приглашение и локальный кэш", async ({
  browser,
  browserName,
}) => {
  const ctx = await newBrowserContext(browser);
  try {
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page.getByRole("checkbox")).not.toBeChecked();
    await page.getByLabel("Ваше имя").fill("Лена");
    await page.getByRole("checkbox").check();
    expect(await page.evaluate(() => localStorage.getItem("wg.playerName"))).toBeNull();
    await page.getByRole("button", { name: "Создать комнату" }).click();
    await expect(page.getByRole("heading", { name: "Лобби" })).toBeVisible();
    const url = page.url();
    await page.getByRole("button", { name: "Настройки" }).click();
    await page.getByLabel("Тема").selectOption("dark");
    await page.getByRole("button", { name: "Закрыть" }).click();
    await page.evaluate(() => {
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: (data: ShareData) => {
          document.body.dataset.invite = data.url;
          return Promise.resolve();
        },
      });
    });
    await page.getByRole("button", { name: "Поделиться приглашением" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-invite", url);
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.locator("#player-name")).toHaveValue("Лена");
    await page.getByLabel("Запомнить моё имя").uncheck();
    await page.getByRole("link", { name: /Вернуться в игру/ }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("heading", { name: "Лобби" })).toBeVisible();
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(["wg.preferences"]);
    if (browserName === "chromium") {
      await expect
        .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
        .toBe(true);
      const paths = await page.evaluate(async () => {
        const keys = await caches.keys();
        const entries = await Promise.all(keys.map(async (k) => (await caches.open(k)).keys()));
        return entries.flat().map((r) => new URL(r.url).pathname);
      });
      expect(paths).toContain("/offline.html");
      for (const path of paths)
        expect(path).toMatch(/^\/(offline\.html|_next\/static\/.*\.(css|js|woff2))$/);
      await ctx.setOffline(true);
      await page.goto(APP_ORIGIN + "/");
      await expect(page.locator("h1")).toHaveText("Нет связи с игрой");
      expect(await page.locator("body").innerText()).not.toContain("Лена");
    }
  } finally {
    await ctx.close();
  }
});

test("12 длинных имён, готовность и запуск доступны без прокрутки", async ({ browser }) => {
  const context = await newBrowserContext(browser);
  const page = await context.newPage();
  try {
    await page.goto("/");
    await page.locator("#player-name").fill("АлександраАлександровна");
    await page.getByRole("button", { name: "Создать комнату" }).click();
    await expect(page.getByRole("heading", { name: "Лобби" })).toBeVisible();
    const code = new URL(page.url()).pathname.split("/").pop()!;
    for (let i = 1; i <= 11; i++) {
      const guest = await newScenarioContext();
      try {
        expect((await joinGameViaApi(guest, code, "ДлинноеИмяУчастника" + i)).response.ok()).toBe(true);
      } finally {
        await guest.dispose();
      }
    }
    await expect(page.getByRole("listitem")).toHaveCount(12);
    for (const width of [320, 360, 390, 430, 768, 1440]) {
      await page.setViewportSize({ width, height: 740 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(page.locator("#ready-button")).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("button", { name: "Начать игру" })).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  } finally {
    await context.close();
  }
});
