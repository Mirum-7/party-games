import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";

import { getStartBlockReason, Lobby } from "@/features/room/components/lobby";
import { INVITE_COPIED_RESET_MS, inviteLink } from "@/features/room/components/invite";
import { startBlockReasonFor } from "@/server/core/games/eligibility";
import type { GameStateResponse } from "@/shared/contracts/game";

// Фокусные SSR-тесты разметки лобби и чистых хелперов. Индикатор соединения
// и баннер ошибок рисует оболочка GameRoomView (см. game-room.test.tsx);
// клики и диалоги доказываются browser E2E.

let seq = 0;
function player(
  name: string,
  overrides: Partial<GameStateResponse["players"][number]> = {},
) {
  seq += 1;
  return {
    id: `player-${seq}`,
    name,
    isHost: false,
    isReady: true,
    hasSubmittedWord: false,
    hasGuessed: false,
    ...overrides,
  };
}

const limits = { minPlayers: 3, maxPlayers: 12 } as const;

function makeState(players: GameStateResponse["players"]): GameStateResponse {
  const reason = startBlockReasonFor(players, limits);
  return {
    game: {
      code: "K7Q2MN",
      type: "WORD_CHAIN",
      phase: "LOBBY",
      revision: 1,
      minPlayers: 3,
      maxPlayers: 12,
      settings: { hideTargetNamesDuringSetup: false },
      startedAt: null,
      playingStartedAt: null,
      finishedAt: null,
    },
    viewer: { playerId: players[0]?.id ?? "player-0" },
    players,
    setup: null,
    hints: null,
    results: null,
    capabilities: {
      canEditSettings: true,
      canManagePlayers: true,
      startBlockReason: reason,
      canStart: reason === null,
      canSubmitWord: false,
      canMarkGuessed: false,
      canFinish: false,
      canCancel: false,
      canRestart: false,
      canLeave: true,
    },
  };
}

const callbacks = {
  onToggleReady: () => Promise.resolve(),
  onUpdateSettings: () => Promise.resolve(),
  onStart: () => Promise.resolve(),
  onRemove: () => Promise.resolve(),
  onLeave: () => Promise.resolve(),
};

function renderLobby(state: GameStateResponse, mutationPending = false) {
  return renderToString(
    <Lobby state={state} mutationPending={mutationPending} {...callbacks} />,
  );
}

test("ссылка приглашения содержит только origin и код комнаты", () => {
  expect(inviteLink("https://example.org:8443/path?q=1#test", "K7Q2MN")).toBe(
    "https://example.org:8443/game/K7Q2MN",
  );
});

describe("getStartBlockReason", () => {
  test("при любом допустимом составе нужна готовность каждого игрока", () => {
    for (let count = 3; count <= 12; count++) {
      const players = Array.from({ length: count }, () => ({ isReady: true }));
      expect(startBlockReasonFor(players, limits)).toBeNull();
      for (const player of players) {
        player.isReady = false;
        expect(startBlockReasonFor(players, limits)).toBe("NOT_ALL_READY");
        player.isReady = true;
      }
    }
  });

  test("ограничение размера имеет приоритет над готовностью", () => {
    expect(startBlockReasonFor([{ isReady: false }], limits)).toBe("NOT_ENOUGH_PLAYERS");
    expect(startBlockReasonFor(Array(13).fill({ isReady: false }), limits)).toBe("GAME_FULL");
  });

  test("null, когда три готовых участника", () => {
    const players = [player("Маша"), player("Петя"), player("Оля")];
    expect(getStartBlockReason(startBlockReasonFor(players, limits))).toBeNull();
  });

  test("русская причина при меньше трёх участников", () => {
    expect(getStartBlockReason(startBlockReasonFor([player("Маша"), player("Петя")], limits))).toBe(
      "Для старта нужно минимум 3 участника",
    );
  });

  test("русская причина при больше двенадцати участников", () => {
    const players = Array.from({ length: 13 }, (_, i) => player(`Игрок ${i + 1}`));
    expect(getStartBlockReason(startBlockReasonFor(players, limits))).toBe(
      "Для старта допускается максимум 12 участников",
    );
  });

  test("русская причина, когда не все готовы", () => {
    const players = [
      player("Маша"),
      player("Петя"),
      player("Оля", { isReady: false }),
    ];
    expect(getStartBlockReason(startBlockReasonFor(players, limits))).toBe("Не все участники готовы");
  });
});

describe("Lobby", () => {
  test("показывает код в accent-карточке, порядок игроков, хоста и статусы готовности", () => {
    const html = renderLobby(
      makeState([
        player("Маша", { isHost: true }),
        player("Петя", { isReady: false }),
        player("Оля"),
      ]),
    );
    expect(html).toContain("K7Q2MN");
    expect(html).toContain('aria-label="Приглашение"');
    expect(html).toContain("Скопировать код");
    expect(html).toContain('aria-label="QR-код"');
    expect(html).toContain('aria-label="Поделиться приглашением"');
    expect(html).toMatch(/<progress[^>]*value="2"[^>]*max="3"/);
    expect(html.indexOf("Маша")).toBeLessThan(html.indexOf("Петя"));
    expect(html.indexOf("Петя")).toBeLessThan(html.indexOf("Оля"));
    expect(html).toContain("Ведущий");
    expect(html).toContain("Готов");
    expect(html).toContain("Пока не готов");
    expect(html).toContain('data-variant="success"');
    expect(html).toContain('data-variant="warning"');
  });

  test("флаги слова и угадывания показываются только когда есть в DTO", () => {
    const withFlags = renderLobby(
      makeState([
        player("Маша", { isHost: true, hasSubmittedWord: true, hasGuessed: true }),
        player("Петя"),
        player("Оля"),
      ]),
    );
    expect(withFlags).toContain("Слово загадано");
    expect(withFlags).toContain("Угадал");

    const withoutFlags = renderLobby(
      makeState([
        player("Маша", { isHost: true }),
        player("Петя"),
        player("Оля"),
      ]),
    );
    expect(withoutFlags).not.toContain("Слово загадано");
    expect(withoutFlags).not.toContain("Угадал");
  });

  test("удаление участника живёт в строке ростера, отдельного списка кнопок нет", () => {
    const html = renderLobby(
      makeState([
        player("Маша", { isHost: true }),
        player("Петя"),
        player("Оля"),
      ]),
    );
    for (const name of ["Петя", "Оля"]) {
      const label = `aria-label="Удалить участника «${name}»"`;
      expect(html).toContain(label);
      const actionAt = html.indexOf(label);
      const item = html.slice(html.lastIndexOf("<li", actionAt), html.indexOf("</li>", actionAt));
      expect(item).toContain(name);
    }
    expect(html).not.toContain('aria-label="Удалить участника «Маша»"');
    expect(html.slice(html.indexOf("</ol>"))).not.toContain("Удалить участника");
    expect(html).toContain('aria-label="Настройки"');
    expect(html).toContain("Начать игру");
  });

  test("не-админ не видит управляющих контролов, но управляет своей готовностью", () => {
    const state = makeState([
      player("Маша", { isHost: true }),
      player("Петя"),
      player("Оля"),
    ]);
    state.viewer = { playerId: state.players[1].id };
    state.capabilities = { ...state.capabilities, canEditSettings: false, canManagePlayers: false, canStart: false };
    const html = renderLobby(state);
    expect(html).not.toContain("Скрывать имена адресатов");
    expect(html).not.toContain("Удалить участника");
    expect(html).not.toContain("Начать игру");
    expect(html).toContain('id="ready-button"');
  });

  test("старт заблокирован с видимой русской причиной", () => {
    const html = renderLobby(
      makeState([player("Маша", { isHost: true }), player("Петя")]),
    );
    expect(html).toContain("Для старта нужно минимум 3 участника");
    expect(html).toMatch(/Начать игру/);
  });

  test("текст и блокировка старта определяются серверным DTO", () => {
    const state = makeState([player("Маша"), player("Петя"), player("Оля")]);
    state.capabilities.canStart = false;
    state.capabilities.startBlockReason = "NOT_ALL_READY";
    const html = renderLobby(state);
    expect(html).toContain("Не все участники готовы");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Начать игру/);
  });

  test("готовность — одна кнопка вместо переключателя", () => {
    const notReady = renderLobby(
      makeState([
        player("Маша", { isHost: true, isReady: false }),
        player("Петя"),
        player("Оля"),
      ]),
    );
    expect(notReady.match(/id="ready-button"/g)?.length).toBe(1);
    expect(notReady).toContain("Я готов");
    expect(notReady).not.toContain("ready-switch");

    const ready = renderLobby(
      makeState([
        player("Маша", { isHost: true }),
        player("Петя"),
        player("Оля"),
      ]),
    );
    expect(ready).toContain("Снять готовность");
    expect(ready).not.toContain("ready-switch");
  });

  test("«Ждём начала игры ведущим» видит только готовый не-хост", () => {
    const hostView = renderLobby(
      makeState([
        player("Маша", { isHost: true }),
        player("Петя"),
        player("Оля"),
      ]),
    );
    expect(hostView).not.toContain("Ждём начала игры ведущим");

    const readyGuestState = makeState([
      player("Маша", { isHost: true }),
      player("Петя"),
      player("Оля"),
    ]);
    readyGuestState.viewer = { playerId: readyGuestState.players[1].id };
    const readyGuestView = renderLobby(readyGuestState);
    expect(readyGuestView).toContain("Ждём начала игры ведущим");

    // Неготовый участник ещё действует, а не ждёт: подсказка не показана.
    const notReadyGuestState = makeState([
      player("Маша", { isHost: true }),
      player("Петя", { isReady: false }),
      player("Оля"),
    ]);
    notReadyGuestState.viewer = { playerId: notReadyGuestState.players[1].id };
    const notReadyGuestView = renderLobby(notReadyGuestState);
    expect(notReadyGuestView).not.toContain("Ждём начала игры ведущим");
  });

  test("copied feedback сбрасывается таймером 2–3 с с очисткой", () => {
    expect(INVITE_COPIED_RESET_MS).toBeGreaterThanOrEqual(2000);
    expect(INVITE_COPIED_RESET_MS).toBeLessThanOrEqual(3000);
  });

  test("выход использует доступный диалог подтверждения", () => {
    const html = renderLobby(
      makeState([
        player("Маша", { isHost: true }),
        player("Петя"),
        player("Оля"),
      ]),
    );
    expect(html).toContain("Выйти из игры");
    expect(html).toMatch(/aria-haspopup="dialog"/);
  });

  test("pending блокирует повторную отправку", () => {
    const html = renderLobby(
      makeState([
        player("Маша", { isHost: true }),
        player("Петя"),
        player("Оля"),
      ]),
      true,
    );
    expect(html.match(/disabled=""/g)?.length).toBeGreaterThanOrEqual(4);
  });

  test("контролы имеют touch-таргет не менее 44px", () => {
    const html = renderLobby(
      makeState([
        player("Маша", { isHost: true }),
        player("Петя"),
        player("Оля"),
      ]),
    );
    expect(html).toContain("min-h-11");
    expect(html).toContain("size-11");
    expect(html).toContain("focus-visible");
  });
});
