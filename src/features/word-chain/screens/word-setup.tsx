"use client";

import { PlayerAvatar } from "@/features/room/components/avatar";
import * as React from "react";

import { Check } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/features/room/components/confirm-dialog";
import { PlayerRow } from "@/features/room/components/player-row";
import {
  MAX_WORD_LENGTH,
  normalizeWordInput,
  wordInputError,
} from "@/features/word-chain/helpers/helpers";
import type { GameStateResponse } from "@/shared/contracts/game";

// Узкий контракт для будущей интеграции с хуком GameRoom: сервер повторяет все
// проверки, capabilities лишь скрывают контролы, DTO уже персонализирован.
export type WordSetupProps = {
  state: GameStateResponse;
  mutationPending: boolean;
  onSubmitWord: (word: string) => Promise<void>;
  onCancel: () => Promise<void>;
};

export function WordSetup({ state, mutationPending, onSubmitWord, onCancel }: WordSetupProps) {
  const { game, players, viewer, setup, capabilities } = state;
  const [editing, setEditing] = React.useState(false);
  const savedWord = setup?.word ?? null;
  const [word, setWord] = React.useState(savedWord ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const lastSavedWord = React.useRef(savedWord);

  // Сервер — источник истины сохранённого слова: ответ мутации приходит уже
  // нормализованным, поэтому после сохранения поле синхронизируется с DTO.
  // Пока серверное значение не менялось, введённый локально черновик
  // не затирается.
  React.useEffect(() => {
    if (savedWord !== lastSavedWord.current) {
      lastSavedWord.current = savedWord;
      setWord(savedWord ?? "");
      setEditing(false);
    }
  }, [savedWord]);

  const saved = !!savedWord && !editing;
  const inputDisabled = mutationPending || !capabilities.canSubmitWord;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inputDisabled) return;
    const validationError = wordInputError(word);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    if (normalizeWordInput(word) === savedWord) {
      setWord(savedWord);
      setEditing(false);
      return;
    }
    await onSubmitWord(normalizeWordInput(word));
  }

  const targetName = setup?.target != null && !setup.targetHidden ? setup.target.name : null;
  const submittedCount = players.filter((player) => player.hasSubmittedWord).length;
  const lengthHint = `От 1 до ${MAX_WORD_LENGTH} символов. Слово можно изменить до начала игры.`;

  return (
    <div className="game-screen">
      <header className="grid gap-2">
        {targetName != null && setup?.target ? (
          <h1 aria-label={`Загадайте слово для игрока: ${targetName}`}>
            Загадайте слово
            <span className="mt-4 flex gap-3 items-center text-base font-semibold tracking-normal">
              <PlayerAvatar id={setup.target.id} players={players} />
              <span>
                <span className="block text-xs text-muted-foreground">Кто угадывает</span>
                {targetName}
              </span>
            </span>
          </h1>
        ) : (
          <h1>Введите загаданное слово</h1>
        )}
        <Badge variant="secondary">{`Слова сохранены: ${submittedCount} из ${players.length}`}</Badge>
        <progress
          className="h-1 w-full accent-primary"
          aria-label="Слова сохранены"
          value={submittedCount}
          max={players.length}
        />
      </header>

      {setup?.targetHidden ? (
        <p className="flex items-center gap-3 text-sm text-muted-foreground">
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary font-bold text-xl"
          >
            ?
          </span>
          Адресат будет назван после начала угадывания.
        </p>
      ) : null}

      <Card className="gap-4 py-4">
        {saved && (
          <CardHeader className="gap-0">
            <CardTitle className="text-base">Слово сохранено</CardTitle>
          </CardHeader>
        )}
        <CardContent>
          <form
            onSubmit={saved ? (e) => e.preventDefault() : handleSubmit}
            className="flex flex-col gap-3"
            noValidate
          >
            <div className="flex flex-col gap-1.5">
              <Label className={saved ? "sr-only" : ""} htmlFor="word-input">
                Загаданное слово
              </Label>
              <Input
                onFocus={(e) => e.currentTarget.form?.scrollIntoView({ block: "center" })}
                id="word-input"

                autoComplete="off"
                readOnly={saved}
                value={word}
                onChange={(event) => setWord(event.target.value)}
                disabled={inputDisabled}
                aria-invalid={error != null}
                aria-describedby={`word-input-hint${error != null ? " word-input-error" : ""}`}
                className="min-h-11"
              />
            </div>
            {error != null ? (
              <p role="alert" id="word-input-error" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            {saved ? (
              <>
                <p className="text-success text-sm" role="status">
                  ✓ Ждём остальных игроков
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={inputDisabled}
                  onClick={() => {
                    setEditing(true);
                    requestAnimationFrame(() => document.getElementById("word-input")?.focus());
                  }}
                >
                  Изменить слово
                </Button>
              </>
            ) : (
              <Button type="submit" disabled={inputDisabled} className="min-h-11 w-full">
                {mutationPending ? "Сохраняем…" : "Сохранить слово"}
              </Button>
            )}
            <p id="word-input-hint" className="text-sm text-muted-foreground">
              {lengthHint}
            </p>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Участники ({players.length}/{game.maxPlayers})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col divide-y">
            {players.map((player) => (
              <PlayerRow
                key={player.id}
                player={player}
                players={players}
                isViewer={player.id === viewer.playerId}
                status={
                  player.hasSubmittedWord ? (
                    <Badge variant="success">
                      <Check aria-hidden="true" />
                      Слово готово
                    </Badge>
                  ) : (
                    <Badge variant="outline">Ждём слово</Badge>
                  )
                }
              />
            ))}
          </ul>
        </CardContent>
      </Card>

      {capabilities.canCancel ? (
        <ConfirmDialog
          trigger={
            <Button
              type="button"
              variant="outline"
              disabled={mutationPending}
              className="min-h-11 w-full"
            >
              Отменить попытку
            </Button>
          }
          title="Отменить попытку?"
          description="Назначения и слова будут удалены, комната вернётся в лобби. Участники и настройки сохранятся."
          actionLabel="Отменить попытку"
          actionVariant="destructive"
          onAction={onCancel}
        />
      ) : null}
    </div>
  );
}
