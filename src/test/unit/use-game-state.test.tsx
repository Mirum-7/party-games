import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";

import { subscribeToResume, useGameState } from "@/features/room/hooks/use-game-state";
import type { GameStateResponse } from "@/shared/contracts/game";
import { makeGameState } from "./playing-fixture";

function Consumer({ code, initialState }: { code: string; initialState: GameStateResponse }) {
  const state = useGameState(code, initialState);
  return (
    <output>
      <span data-slot="status">{state.connectionStatus}</span>
      <span data-slot="revision">{state.game.game.revision}</span>
      <span data-slot="pending">{String(state.mutationPending)}</span>
    </output>
  );
}

describe("useGameState SSR", () => {
  test("renderToString рендерит потребителя без ошибок и без открытия EventSource", () => {
    // В среде Bun глобального EventSource нет: любая попытка открыть поток во
    // время серверного рендера (эффекты не выполняются) упала бы с ошибкой.
    const html = renderToString(<Consumer code="k7q2" initialState={makeGameState(4)} />);

    expect(html).toContain("connecting");
    expect(html).toContain(">4<");
    expect(html).toContain("false");
  });

  test("серверный снапшот совпадает с начальным DTO независимо для двух рендеров", () => {
    const first = renderToString(<Consumer code="k7q2" initialState={makeGameState(4)} />);
    const second = renderToString(<Consumer code="k7q2" initialState={makeGameState(4)} />);

    expect(first).toBe(second);
  });
});

test("возврат на страницу, online и pageshow запрашивают снимок до отписки", () => {
  const page = new EventTarget();
  const doc = Object.assign(new EventTarget(), { visibilityState: "hidden" as DocumentVisibilityState });
  let calls = 0;
  const unsubscribe = subscribeToResume(() => { calls++; }, page, doc);
  doc.dispatchEvent(new Event("visibilitychange"));
  expect(calls).toBe(0);
  doc.visibilityState = "visible";
  for (const active of [true, false]) {
    if (!active) unsubscribe();
    doc.dispatchEvent(new Event("visibilitychange"));
    page.dispatchEvent(new Event("online"));
    page.dispatchEvent(new Event("pageshow"));
    expect(calls).toBe(3);
  }
});
