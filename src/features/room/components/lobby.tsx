"use client";

import { InviteCard } from "@/features/room/components/invite";
import { PreferencesSheet } from "@/features/room/components/preferences";
import { UserMinus } from "lucide-react";

import { ConfirmDialog } from "@/features/room/components/confirm-dialog";
import { PlayerRow } from "@/features/room/components/player-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type {
  GameStateResponse,
  StartBlockReason,
  UpdateSettingsRequest,
} from "@/shared/contracts/game";

// Узкий контракт для интеграции с GameRoom: индикатор соединения и баннер
// ошибок рисует оболочка GameRoomView; здесь только действия лобби.
export type LobbyProps = {
  errorMessage?: string | null;
  state: GameStateResponse;
  mutationPending: boolean;
  onToggleReady: (ready: boolean) => Promise<void>;
  onUpdateSettings: (settings: UpdateSettingsRequest) => Promise<void>;
  onStart: () => Promise<void>;
  onRemove: (playerId: string) => Promise<void>;
  onLeave: () => Promise<void>;
};

export function getStartBlockReason(reason: StartBlockReason | null) {
  if (reason === "NOT_ENOUGH_PLAYERS") return "Для старта нужно минимум 3 участника";
  if (reason === "GAME_FULL") return "Для старта допускается максимум 12 участников";
  if (reason === "NOT_ALL_READY") return "Не все участники готовы";
  return null;
}

export function Lobby({
  errorMessage,
  state,
  mutationPending,
  onToggleReady,
  onUpdateSettings,
  onStart,
  onRemove,
  onLeave,
}: LobbyProps) {
  const { game, players, viewer, capabilities } = state;
  const viewerPlayer = players.find((player) => player.id === viewer.playerId) ?? null;
  const startBlockReason = getStartBlockReason(capabilities.startBlockReason);
  const canStart = capabilities.canStart && startBlockReason === null;
  // Кнопку запуска и причину недоступности видит админ в лобби: даже когда
  // старт невозможен, причина обязана быть видимой. Сервер повторяет все
  // проверки при POST /start, показ контрола ничего не разрешает.
  const showStartControls = capabilities.canStart || capabilities.canEditSettings;

  const readyCount = players.filter((p) => p.isReady).length;
  return (
    <div className="game-screen">
      <header className="flex items-center justify-between">
        <h1>Лобби</h1>
        <PreferencesSheet>
          {capabilities.canEditSettings ? (
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="hide-targets-switch" className="flex min-h-11 flex-1 items-center">
                Скрывать имена адресатов до старта
              </Label>
              <Switch
                id="hide-targets-switch"
                checked={game.settings.hideTargetNamesDuringSetup}
                disabled={mutationPending}
                onCheckedChange={(checked) =>
                  void onUpdateSettings({ hideTargetNamesDuringSetup: checked })
                }
                className="h-7 w-14 relative after:absolute after:inset-x-0 after:-inset-y-2"
              />
            </div>
          ) : null}

          {errorMessage && (
            <p role="alert" className="text-sm text-destructive">
              {errorMessage}
            </p>
          )}
        </PreferencesSheet>
      </header>
      <InviteCard code={game.code} />
      <div className="grid gap-2">
        <div className="flex items-center flex-wrap justify-between gap-1">
          <h2>
            Участники ({players.length}/{game.maxPlayers})
          </h2>
          <span aria-live="polite" className="text-sm text-muted-foreground">
            Готовы {readyCount} из {players.length}
          </span>
        </div>
        <progress
          className="w-full h-1.5 rounded-full overflow-hidden accent-primary"
          aria-label="Готовность"
          value={readyCount}
          max={players.length}
        />
      </div>
      <ol className="sheet roster">
        {players.map((player) => (
          <PlayerRow
            key={player.id}
            player={player}
            players={players}
            isViewer={player.id === viewer.playerId}
            status={
              <>
                {player.hasSubmittedWord ? <Badge variant="secondary">Слово загадано</Badge> : null}
                {player.hasGuessed ? <Badge variant="secondary">Угадал</Badge> : null}
                {player.isReady ? (
                  <Badge variant="success">Готов</Badge>
                ) : (
                  <Badge variant="warning">Пока не готов</Badge>
                )}
              </>
            }
            action={
              capabilities.canManagePlayers && player.id !== viewer.playerId ? (
                <ConfirmDialog
                  trigger={
                    <Button
                      type="button"
                      variant="ghost"
                      className="size-11 shrink-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      aria-label={`Удалить участника «${player.name}»`}
                      disabled={mutationPending}
                    >
                      <UserMinus aria-hidden="true" />
                    </Button>
                  }
                  title={`Удалить участника «${player.name}»?`}
                  description="Игрок будет исключён из комнаты. Это действие нельзя отменить."
                  actionLabel="Удалить"
                  actionVariant="destructive"
                  onAction={() => onRemove(player.id)}
                />
              ) : undefined
            }
          />
        ))}
      </ol>
      <div className="actionbar">
        <div className={showStartControls ? "grid grid-cols-2 gap-2" : "grid"}>
          <Button
            type="button"
            id="ready-button"
            variant={viewerPlayer?.isReady ? "secondary" : "default"}
            disabled={mutationPending || !viewerPlayer}
            onClick={() => void onToggleReady(!(viewerPlayer?.isReady ?? false))}
            className="min-h-11 w-full"
          >
            {viewerPlayer?.isReady ? "Снять готовность" : "Я готов"}
          </Button>
          {showStartControls && (
            <Button
              variant={canStart ? "default" : "secondary"}
              disabled={mutationPending || !canStart}
              aria-describedby={startBlockReason ? "start-block-reason" : undefined}
              onClick={() => void onStart()}
            >
              Начать игру
            </Button>
          )}
        </div>
        {startBlockReason && (
          <p id="start-block-reason" className="text-center text-sm text-muted-foreground">
            {startBlockReason}
          </p>
        )}
        {viewerPlayer?.isReady && !viewerPlayer.isHost && (
          <p className="text-center text-sm text-muted-foreground">Ждём начала игры ведущим</p>
        )}
        <ConfirmDialog
          trigger={
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 w-full"
              disabled={mutationPending || !capabilities.canLeave}
            >
              Выйти из игры
            </Button>
          }
          title="Выйти из игры?"
          description="Вы покинете комнату и вернётесь на главную страницу."
          actionLabel="Выйти"
          onAction={onLeave}
        />
      </div>
    </div>
  );
}
