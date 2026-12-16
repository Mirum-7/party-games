import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import type { GameStateResponse } from "../../shared/contracts/game";
import {
  openIndependentContexts,
  readyAllApi,
  startApi,
  submitWordsApi,
  type ApiRoom,
} from "./acceptance-helpers";
import { API_PREFIX, createGameViaApi, joinGameViaApi, originHeaders } from "./helpers";

const names = ["Маша", "Петя", "Ваня", "Саша"];
const words = ["Парус", "Корабль", "Остров", "Штурвал"];

// Реальные фазы и права, фиксированные значения для макета. Только GET зрителя
// в тестовом браузере. До финала у последней пары с адресатом «Маша» нет слова.
function visualFixture(state: GameStateResponse) {
  const refs = names.map((name, i) => ({ id: `player-${i}`, name }));
  state.game.code = "K7Q2DF";
  state.players = state.players.map((player, i) => ({ ...player, ...refs[i] }));
  state.viewer.playerId = refs[0].id;
  if (state.setup) state.setup.target = refs[1];
  if (state.hints) {
    state.hints = refs.map((author, i) => {
      const target = refs[(i + 1) % refs.length];
      const wordHidden = target.id === state.viewer.playerId && state.game.phase !== "FINISHED";
      return { assignmentId: String(i), author, target, wordHidden, word: wordHidden ? null : words[i] };
    });
  }
  for (const result of state.results ?? []) {
    result.playerId = refs.find((ref) => ref.name === result.name)!.id;
    if (result.place !== null) result.durationMs = result.place * 24000;
  }
  return state;
}

// Chromium сравнивает PNG, оба движка проверяют роли, геометрию и доступность.
async function inspectScreen(page: Page, name: string, snapshot: string) {
  await test.step(name, async () => {
    await expect(page.locator("body")).toMatchAriaSnapshot(snapshot);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    // Проверяем геометрию sticky-панели в её нижнем положении: при прокрутке
    // элементы списка закономерно проходят под закреплёнными кнопками.
    await page.evaluate(() => {
      if (
        document.querySelector(".actionbar") &&
        !document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
      }
    });
    const mask =
      name === "invite"
        ? [page.locator("#join-code"), page.getByText("Введите имя, чтобы присоединиться")]
        : name === "qr"
          ? [page.locator("canvas")]
          : [];
    if (test.info().project.name === "chromium") {
      await expect(page).toHaveScreenshot(name + ".png", {
        fullPage: true,
        animations: "disabled",
        caret: "hide",
        mask,
        maskColor:"#ded9f3",
        maxDiffPixelRatio: 0.02,
      });
    }
    const image = await page.screenshot({
      fullPage: true,
      animations: "disabled",
      caret: "hide",
      mask,
    });
    await test.info().attach(`${name}.png`, { body: image, contentType: "image/png" });

    const defects = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const errors = document.documentElement.scrollWidth > width ? ["horizontal overflow"] : [];
      const root = document.querySelector('[role="dialog"], [role="alertdialog"]') ?? document.body;
      const targets = root.querySelectorAll(
        'button, input:not([type="checkbox"]), select, h1, h2, [role="alert"]',
      );
      const boxes: DOMRect[] = [];
      for (const node of targets) {
        const rect = node.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const key = node.id || node.getAttribute("aria-label") || node.tagName;
        if (rect.left < -1 || rect.right > width + 1) errors.push(`${key} clipped`);
        if (node.matches("button, input, select")) {
          if (
            boxes.some(
              (b) =>
                b.left < rect.right - 1 &&
                rect.left < b.right - 1 &&
                b.top < rect.bottom - 1 &&
                rect.top < b.bottom - 1,
            )
          )
            errors.push(`${key} overlap`);
          boxes.push(rect);
        }
      }
      return errors;
    });
    expect.soft(defects, name).toEqual([]);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));

    const report = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect
      .soft(
        report.violations.map(({ id, nodes }) => ({
          id,
          nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
        })),
        name,
      )
      .toEqual([]);
  });
}

test("мобильные экраны — визуальная регрессия и доступность", async ({ browser, browserName }) => {
  test.setTimeout(120_000);
  const { pages, close } = await openIndependentContexts(browser, names, { serviceWorkers: "block" });
  const [host, guest] = pages;
  try {
    for (const page of pages) {
      await page.setViewportSize({ width: 360, height: 780 });
      await page.emulateMedia({
        colorScheme: browserName === "webkit" ? "dark" : "light",
        reducedMotion: "reduce",
      });
    }
    // Перехватываем /state для одинаковых демонстрационных данных в обоих движках.
    await host.goto("/");
    await inspectScreen(host, "home", '- button "Создать комнату"');
    const created = await createGameViaApi(host.request, names[0]);
    expect(created.response.status()).toBe(201);
    const code = created.state.game.code;
    const path = `/game/${code}`;
    await guest.goto(path);
    await inspectScreen(guest, "invite", '- textbox "Ваше имя"\n- button "Подключиться"');

    const room: ApiRoom = { code, members: [] };
    for (const [i, page] of pages.entries()) {
      const joined = i === 0 ? created : await joinGameViaApi(page.request, code, names[i]);
      expect(joined.response.ok()).toBe(true);
      room.members.push({ name: names[i], ctx: page.request, id: joined.state.viewer.playerId });
    }
    await host.route(`**/${code}/state`, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ json: visualFixture(await response.json()) });
    });
    await host.goto(path);
    await expect(host.getByText("K7Q2DF", { exact: false }).first()).toBeVisible();
    await inspectScreen(host, "lobby", '- heading "Лобби"');

    for (const [label, name] of [
      ["Настройки", "settings"],
      ["QR-код", "qr"],
    ]) {
      await host.getByRole("button", { name: label }).click();
      const dialog = host.getByRole("dialog");
      await expect(dialog).toBeVisible();
      if (name === "qr") {
        await expect(dialog.locator("canvas")).toHaveAttribute("width", "512");
      }
      await inspectScreen(host, name, '- dialog:\n  - button "Закрыть"');
      await dialog.getByRole("button", { name: "Закрыть" }).click();
      await expect(dialog).toBeHidden();
    }

    await readyAllApi(room);
    await startApi(room);
    await inspectScreen(host, "word", '- button "Сохранить слово"');
    await submitWordsApi(room, words);
    await expect(host.getByRole("heading", { name: "Игра идёт" })).toBeVisible();
    await inspectScreen(host, "playing", '- button "Я угадал"');
    await host.getByRole("button", { name: "Я угадал" }).click();
    await inspectScreen(host, "modal", '- alertdialog:\n  - button "Отмена"\n  - button "Я угадал"');
    await host.getByRole("alertdialog").getByRole("button", { name: "Отмена" }).click();
    for (const page of pages) {
      const response = await page.request.post(`${API_PREFIX}/${code}/guessed`, {
        headers: originHeaders,
      });
      expect(response.status()).toBe(200);
    }
    await inspectScreen(
      host,
      "final",
      '- heading "Итоги игры"\n- region "Результаты":\n  - heading "Результаты"',
    );

    await host.route(`**/${code}/state`, (route) => route.fulfill({ status: 404, json: {} }));
    await host.evaluate(() => window.dispatchEvent(new Event("online")));
    await inspectScreen(host, "error", '- heading "Комната недоступна"');
  } finally {
    await close();
  }
});
