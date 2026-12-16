"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { ApiClientError, leaveGame } from "@/features/room/api/api-client";
import { haptic } from "@/features/room/components/preferences";
import { useGameState } from "@/features/room/hooks/use-game-state";
import type { GameStateResponse, UpdateSettingsRequest } from "@/shared/contracts/game";

export function useGameActions(code: string, initialState: GameStateResponse) {
  const router = useRouter();
  const {
    game,
    connectionStatus,
    mutationPending,
    errorMessage,
    refresh,
    mutate,
    dismissError,
    unavailable,
  } = useGameState(code, initialState);
  const [leaveError, setLeaveError] = React.useState<string | null>(null);
  // Выход идёт через отдельный helper без mutationPending: держим собственный
  // флаг, чтобы блокировать финальные кнопки и защищать повторный запуск.
  const [leavePending, setLeavePending] = React.useState(false);

  // Контроллер уже записал message ошибки в errorMessage; повторный throw
  // превратился бы в unhandled rejection из обработчиков экранов.
  const runGuarded = React.useCallback(async (action: () => Promise<void>): Promise<void> => {
    try {
      setLeaveError(null);
      await action();
    } catch {
      // Ошибка уже отражена в баннере.
    }
  }, []);

  const handleToggleReady = React.useCallback(
    (ready: boolean) => runGuarded(() => mutate("POST", "/readiness", { ready })),
    [mutate, runGuarded],
  );
  const handleUpdateSettings = React.useCallback(
    (settings: UpdateSettingsRequest) => runGuarded(() => mutate("PATCH", "/settings", settings)),
    [mutate, runGuarded],
  );
  const handleStart = React.useCallback(
    () => runGuarded(() => mutate("POST", "/start")),
    [mutate, runGuarded],
  );
  const handleRemove = React.useCallback(
    (playerId: string) => runGuarded(() => mutate("DELETE", `/players/${encodeURIComponent(playerId)}`)),
    [mutate, runGuarded],
  );
  const handleSubmitWord = React.useCallback(
    (word: string) => runGuarded(() => mutate("PUT", "/word", { word }).then(haptic)),
    [mutate, runGuarded],
  );
  const handleCancel = React.useCallback(
    () => runGuarded(() => mutate("POST", "/cancel")),
    [mutate, runGuarded],
  );
  const handleGuessed = React.useCallback(
    () => runGuarded(() => mutate("POST", "/guessed").then(haptic)),
    [mutate, runGuarded],
  );
  const handleFinish = React.useCallback(
    () => runGuarded(() => mutate("POST", "/finish")),
    [mutate, runGuarded],
  );
  const handleRestart = React.useCallback(
    () => runGuarded(() => mutate("POST", "/restart")),
    [mutate, runGuarded],
  );

  // Выход — единственное действие с ответом 204 без тела: используем
  // специальный хелпер, при успехе уходим на главную. Повторный запуск
  // заблокирован, pending снимается в finally; навигация на `/` — только
  // после успешного 204.
  const handleLeave = React.useCallback(async (): Promise<void> => {
    if (leavePending) return;
    setLeavePending(true);
    try {
      await leaveGame(code);
      setLeaveError(null);
      router.replace("/");
      router.refresh();
    } catch (error) {
      setLeaveError(
        error instanceof ApiClientError
          ? error.message
          : "Не удалось выйти из игры. Попробуйте ещё раз.",
      );
    } finally {
      setLeavePending(false);
    }
  }, [code, leavePending, router]);

  return {
    game,
    connectionStatus,
    unavailable,
    mutationPending: mutationPending || leavePending,
    errorMessage,
    leaveError,
    refresh,
    dismiss: () => (leaveError ? setLeaveError(null) : dismissError()),
    actions: {
      toggleReady: handleToggleReady,
      updateSettings: handleUpdateSettings,
      start: handleStart,
      remove: handleRemove,
      leave: handleLeave,
      restart: handleRestart,
      submitWord: handleSubmitWord,
      cancel: handleCancel,
      markGuessed: handleGuessed,
      finish: handleFinish,
    },
  };
}
