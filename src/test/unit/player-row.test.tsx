import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";

import { avatarSlots } from "@/features/room/components/avatar";
import { PlayerRow } from "@/features/room/components/player-row";
import { Badge } from "@/components/ui/badge";
import type { PlayerSummary } from "@/shared/contracts/game";

function makePlayer(overrides: Partial<PlayerSummary> = {}): PlayerSummary {
  return {
    id: "p1",
    name: "Маша",
    isHost: true,
    isReady: true,
    hasSubmittedWord: false,
    hasGuessed: false,
    ...overrides,
  };
}

function avatarOf(html: string): string {
  const match = html.match(/<svg .*?<\/svg>/);
  if (!match) throw new Error("аватар не найден в разметке");
  return match[0];
}

describe("PlayerRow", () => {
  test("рендерит имя, «Ведущий», «Вы» и текст статуса", () => {
    const html = renderToString(
      <PlayerRow
        player={makePlayer()}
        isViewer={true}
        status={<Badge variant="success">Готов</Badge>}
      />,
    );
    expect(html).toContain("Маша");
    expect(html).toContain("Ведущий");
    expect(html).toContain("Вы");
    // Статус виден как текст, без опоры на цветовой класс.
    expect(html).toContain("Готов");
  });

  test("действие и статус находятся внутри одного li", () => {
    const html = renderToString(
      <PlayerRow
        player={makePlayer()}
        isViewer={false}
        status={<Badge variant="success">Готов</Badge>}
        action={<button type="button">Удалить</button>}
      />,
    );
    const liStart = html.indexOf("<li");
    const liEnd = html.indexOf("</li>");
    expect(liStart).toBeGreaterThanOrEqual(0);
    expect(liEnd).toBeGreaterThan(liStart);
    const liBody = html.slice(liStart, liEnd);
    expect(liBody).toContain("Маша");
    expect(liBody).toContain("Готов");
    expect(liBody).toContain("Удалить");
    expect(html.match(/<li[\s>]/g)).toHaveLength(1);
  });

  test("область действия — 44×44, интерактивный потомок заполняет её целиком", () => {
    const html = renderToString(
      <PlayerRow
        player={makePlayer()}
        isViewer={false}
        status={null}
        action={<button type="button">Удалить</button>}
      />,
    );
    // React экранирует «>» и «&» в атрибутах — нормализуем для читаемости.
    const normalized = html.replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    expect(normalized).toContain("[&>*]:size-full");
    const wrapperMatch = normalized.match(/class="([^"]*\[&>\*\]:size-full[^"]*)"/);
    expect(wrapperMatch).not.toBeNull();
    const wrapperClass = wrapperMatch?.[1] ?? "";
    expect(wrapperClass).toContain("items-center");
    expect(wrapperClass).toContain("justify-center");
    expect(wrapperClass).toContain("size-11");
  });

  test("переименование игрока не меняет аватар", () => {
    const first = renderToString(
      <PlayerRow player={makePlayer({ name: "Маша" })} isViewer={false} status={null} />,
    );
    const second = renderToString(
      <PlayerRow player={makePlayer({ name: "Совсем другое имя" })} isViewer={false} status={null} />,
    );
    expect(avatarOf(first)).toBe(avatarOf(second));
  });

  test("аватар декоративный, Unicode-имя отображается целиком", () => {
    const html = renderToString(
      <PlayerRow player={makePlayer({ name: "😀 Улыбка" })} isViewer={false} status={null} />,
    );
    expect(html).toContain("😀 Улыбка");
    expect(avatarOf(html)).toContain('aria-hidden="true"');
  });

  test("аватары уникальны даже при коллизиях и стабильны при добавлении игроков", () => {
    const players = Array.from({ length: 12 }, (_, i) => ({ id: String.fromCharCode(65 + i * 12) }));
    const slots = avatarSlots(players);
    expect(new Set(slots.values()).size).toBe(12);
    expect(avatarSlots(players)).toEqual(slots);
    for (const [id, slot] of avatarSlots(players.slice(0, 6))) {
      expect(slots.get(id)).toBe(slot);
    }
  });

  test("не показывает «Вы» чужому игроку и «Ведущий» не-хосту", () => {
    const html = renderToString(
      <PlayerRow player={makePlayer({ isHost: false })} isViewer={false} status={null} />,
    );
    expect(html).not.toContain("Вы");
    expect(html).not.toContain("Ведущий");
  });

  test("строка имеет минимальную сенсорную высоту", () => {
    const html = renderToString(
      <PlayerRow player={makePlayer()} isViewer={true} status={null} />,
    );
    expect(html).toContain("<li");
    expect(html).toContain("min-h-11");
  });
});
