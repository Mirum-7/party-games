"use client";

import Link from "next/link";
import * as React from "react";
import { useRouter } from "next/navigation";

import { joinGame } from "@/features/room/api/api-client";
import { ConnectionIndicator } from "@/features/room/components/connection-indicator";
import { JoinForm, normalizeInviteCode } from "@/features/home/components/join-form";
import { Lobby } from "@/features/room/components/lobby";
import type { ConnectionStatus } from "@/features/room/sync/sync-reducer";
import { useGameActions } from "@/features/room/hooks/use-game-actions";
import { Brand } from "@/features/room/components/preferences";
import { phaseState } from "@/features/room/api/phase";
import { FinalResults } from "@/features/word-chain/screens/final-results";
import { PlayingRoom } from "@/features/word-chain/screens/playing-room";
import { WordSetup } from "@/features/word-chain/screens/word-setup";
import { Button } from "@/components/ui/button";
import type { GameStateResponse, UpdateSettingsRequest } from "@/shared/contracts/game";

// Общий баннер комнаты: свежая ошибка выхода важнее застойной ошибки мутации
// или обновления — иначе leave-ошибку маскирует прежний mutationError, и
// пользователь не видит причину отказа выхода.
export function roomErrorMessage(errorMessage: string | null, leaveError: string | null): string | null {
  return leaveError ?? errorMessage;
}

export type GameRoomViewProps = {
  game: GameStateResponse;
  connectionStatus: ConnectionStatus;
  mutationPending: boolean;
  // Общая ошибка мутации или обновления состояния; null скрывает баннер.
  errorMessage: string | null;
  dismiss?: () => void;
  refresh: () => Promise<void>;
  onToggleReady: (ready: boolean) => Promise<void>;
  onUpdateSettings: (settings: UpdateSettingsRequest) => Promise<void>;
  onStart: () => Promise<void>;
  onRemove: (playerId: string) => Promise<void>;
  onLeave: () => Promise<void>;
  onRestart: () => Promise<void>;
  onSubmitWord: (word: string) => Promise<void>;
  onCancel: () => Promise<void>;
  onGuessed: () => Promise<void>;
  onFinish: () => Promise<void>;
};

// Презентационная оболочка: индикатор соединения и баннер ошибок общие для
// всех фаз, экран выбирается по фазе персонального DTO.
export function GameRoomView({
  game,
  connectionStatus,
  mutationPending,
  errorMessage,
  dismiss,
  refresh,
  onToggleReady,
  onUpdateSettings,
  onStart,
  onRemove,
  onLeave,
  onRestart,
  onSubmitWord,
  onCancel,
  onGuessed,
  onFinish,
}: GameRoomViewProps) {
  let screen: React.ReactNode;
  const phase = phaseState(game);
  if (!phase)
    return (
      <main className="game-screen">
        <h1>Не удалось загрузить игру</h1>
        <Button onClick={() => void refresh()}>Обновить</Button>
      </main>
    );
  switch (phase.phase) {
    case "LOBBY":
      screen = (
        <Lobby
          errorMessage={errorMessage}
          state={game}
          mutationPending={mutationPending}
          onToggleReady={onToggleReady}
          onUpdateSettings={onUpdateSettings}
          onStart={onStart}
          onRemove={onRemove}
          onLeave={onLeave}
        />
      );
      break;
    case "ASSIGNING_WORDS":
      screen = (
        <WordSetup
          state={game}
          mutationPending={mutationPending}
          onSubmitWord={onSubmitWord}
          onCancel={onCancel}
        />
      );
      break;
    case "PLAYING":
      screen = (
        <PlayingRoom
          state={game}
          mutationPending={mutationPending}
          onGuessed={onGuessed}
          onFinish={onFinish}
        />
      );
      break;
    case "FINISHED":
      screen = (
        <FinalResults
          state={game}
          mutationPending={mutationPending}
          onRestart={onRestart}
          onLeave={onLeave}
        />
      );
      break;
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <Brand />
        <ConnectionIndicator status={connectionStatus} />
      </div>
      {errorMessage !== null ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3"
        >
          <p className="w-full wrap-anywhere text-sm">{errorMessage}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => void refresh()}
          >
            Обновить
          </Button>
          {dismiss && (
            <Button variant="ghost" aria-label="Закрыть ошибку" onClick={dismiss}>
              ×
            </Button>
          )}
        </div>
      ) : null}
      {screen}
    </main>
  );
}

export type GameRoomProps = {
  code: string;
  initialState: GameStateResponse;
};

// Связка useGameState с экранами: все действия — серверные мутации по
// зафиксированным путям API; capabilities из DTO лишь скрывают контролы.
export function GameRoom({ code, initialState }: GameRoomProps) {
  const {
    game,
    connectionStatus,
    unavailable,
    mutationPending,
    errorMessage,
    leaveError,
    refresh,
    dismiss,
    actions,
  } = useGameActions(code, initialState);
  if (unavailable)
    return (
      <main className="game-screen mx-auto max-w-md px-5">
        <Brand />
        <h1>Комната недоступна</h1>
        <p>Комната закрыта или вы больше не участвуете в игре.</p>
        <Button asChild>
          <Link href="/" prefetch={false}>
            В главное меню
          </Link>
        </Button>
      </main>
    );
  return (
    <GameRoomView
      {...{ game, connectionStatus, mutationPending, refresh, dismiss }}
      errorMessage={roomErrorMessage(errorMessage, leaveError)}
      onToggleReady={actions.toggleReady}
      onUpdateSettings={actions.updateSettings}
      onStart={actions.start}
      onRemove={actions.remove}
      onLeave={actions.leave}
      onRestart={actions.restart}
      onSubmitWord={actions.submitWord}
      onCancel={actions.cancel}
      onGuessed={actions.markGuessed}
      onFinish={actions.finish}
    />
  );
}

// Экран входа для устройства без действительного членства: код комнаты уже
// известен из адреса, имя обязательно. Успешный вход ставит cookie, после
// чего серверный рендер страницы покажет GameRoom.
export function GameRoomJoin({ code, current }: { code: string; current?: string }) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  async function handleJoin(name: string, enteredCode: string): Promise<void> {
    if (pending) return;
    setPending(true);
    try {
      const normalized = normalizeInviteCode(enteredCode);
      await joinGame(normalized, name);
      if (normalized !== code) {
        router.push(`/game/${encodeURIComponent(normalized)}`);
      }
      router.refresh();
    } finally {
      // Ошибку показывает JoinForm: проброс нужен, чтобы catch формы сработал.
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 p-4">
      <Brand />
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Войти в игру</h1>
        <p className="text-muted-foreground">Введите имя, чтобы присоединиться к комнате {code}.</p>
      </div>
      <JoinForm current={current} onJoin={handleJoin} pending={pending} initialCode={code} />
    </main>
  );
}
