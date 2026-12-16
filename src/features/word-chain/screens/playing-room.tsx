"use client";

import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/features/room/components/confirm-dialog";
import { HintList } from "@/features/word-chain/components/hint-list";
import type { GameStateResponse } from "@/shared/contracts/game";

// Узкий контракт для будущей интеграции с хуком GameRoom: сервер фиксирует
// первое угадывание и повторяет проверку прав на досрочное завершение.
export type PlayingRoomProps = {
  state: GameStateResponse;
  mutationPending: boolean;
  onGuessed: () => Promise<void>;
  onFinish: () => Promise<void>;
};

export function PlayingRoom({ state, mutationPending, onGuessed, onFinish }: PlayingRoomProps) {
  const { players, viewer, hints, capabilities } = state;
  const viewerPlayer = players.find((player) => player.id === viewer.playerId) ?? null;
  const hasGuessed = viewerPlayer?.hasGuessed ?? false;
  const guessedCount = players.filter((player) => player.hasGuessed).length;

  return (
    <div className="game-screen">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold tracking-tight">Игра идёт</h1>
        <Badge variant="secondary">{`Угадали ${guessedCount} из ${players.length}`}</Badge>
      </header>

      <h2>Подсказки</h2>
      <HintList
        viewerPlayerId={viewer.playerId}
        hints={hints ?? []}
        players={players}
        prioritizeViewer
      />
      <div className="actionbar">
        {hasGuessed ? (
          <Card>
            <CardContent className="guess-success flex flex-col gap-2" role="status">
              <Badge variant="success" className="w-fit">
                Вы угадали
              </Badge>
              <p className="text-sm text-muted-foreground">Теперь вы зритель. Ждём остальных игроков.</p>
            </CardContent>
          </Card>
        ) : (
          <ConfirmDialog
            trigger={
              <Button
                type="button"
                variant="success"
                disabled={mutationPending || !capabilities.canMarkGuessed}
                className="min-h-11 w-full"
              >
                {mutationPending ? "Отмечаем…" : "Я угадал"}
              </Button>
            }
            title="Вы угадали своё слово?"
            description="Ваше место и время сохранятся. Отменить действие нельзя."
            actionLabel="Я угадал"
            actionVariant="success"
            onAction={onGuessed}
          />
        )}

        {capabilities.canFinish ? (
          <section aria-label="Действия ведущего" className="flex flex-col gap-2">
            <ConfirmDialog
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  disabled={mutationPending}
                  className="min-h-11 w-full"
                >
                  Завершить игру
                </Button>
              }
              title="Завершить игру досрочно?"
              description="Уже угадавшие сохранят места и очки. Остальные получат 0 очков без места."
              actionLabel="Завершить игру"
              actionVariant="destructive"
              onAction={onFinish}
            />
          </section>
        ) : null}
      </div>
    </div>
  );
}
