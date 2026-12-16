import { test, type Page } from "@playwright/test";

// При повторе клика WebKit иногда сообщает ошибку обработчика самого Playwright.
// Учитываем только точный стек внедрённого скрипта без URL приложения.
const injectedHitTest = [
  /^TypeError: The provided value is non-finite$/,
  /^at elementsFromPoint \(undefined:\d+:\d+\)$/,
  /^at expectHitTarget \(:\d+:\d+\)$/,
  /^at listener \(:\d+:\d+\)$/,
];

export function watchConsole(page: Page, errors: string[]): void {
  const info = test.info();
  page.on("console", (message) => {
    // Ожидаемые ошибки HTTP проверяются отдельно в сценариях.
    if (message.type() !== "error" || message.text().startsWith("Failed to load resource")) return;
    errors.push(message.text());
  });
  page.on("pageerror", (error) => {
    const stack = error.stack?.trim().split(/\n\s*/u) ?? [];
    if (
      info.project.name === "webkit" &&
      stack.length === injectedHitTest.length &&
      injectedHitTest.every((pattern, index) => pattern.test(stack[index]!))
    ) {
      info.annotations.push({ type: "Playwright WebKit", description: error.stack });
      return;
    }
    errors.push(error.stack || String(error));
  });
}
