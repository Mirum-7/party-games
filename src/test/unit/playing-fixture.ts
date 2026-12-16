import type { GameStateResponse } from "@/shared/contracts/game";

export function makeGameState(revision: number): GameStateResponse {
  const refs = ["Маша", "Петя", "Ваня"].map((name, i) => ({ id: `player-${i + 1}`, name }));
  return {
    game: {
      code: "K7Q2",
      type: "WORD_CHAIN",
      phase: "PLAYING",
      revision,
      minPlayers: 3,
      maxPlayers: 12,
      settings: { hideTargetNamesDuringSetup: true },
      startedAt: "2026-11-22T10:00:00.000Z",
      playingStartedAt: "2026-11-22T10:05:00.000Z",
      finishedAt: null,
    },
    viewer: { playerId: "player-1" },
    players: refs.map((player, index) => ({
      ...player,
      isHost: index === 0,
      isReady: true,
      hasSubmittedWord: true,
      hasGuessed: false,
    })),
    setup: null,
    hints: refs.map((author, i) => {
      const target = refs[(i + 1) % refs.length];
      const wordHidden = target === refs[0];
      return {
        assignmentId: `assignment-${i + 1}`,
        author,
        target,
        word: wordHidden ? null : ["компас", "озеро"][i],
        wordHidden,
      };
    }),
    results: null,
    capabilities: {
      canEditSettings: false,
      canManagePlayers: false,
      startBlockReason: null,
      canStart: false,
      canSubmitWord: false,
      canMarkGuessed: true,
      canFinish: true,
      canCancel: false,
      canRestart: false,
      canLeave: false,
    },
  };
}
