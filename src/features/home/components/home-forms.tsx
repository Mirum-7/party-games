"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createGame, joinGame, ApiClientError } from "@/features/room/api/api-client";
import { normalizeInviteCode } from "@/features/home/components/join-form";

import { BottomSheet, Brand, PreferencesSheet } from "@/features/room/components/preferences";
import { confirmSwitch, usePlayerName } from "@/features/home/hooks/name";
import { Cards } from "@/components/illustrations/cards";

export type HomeFormsProps = {
  current?: string;
  // onCreate возвращает код созданной комнаты для навигации.
  onCreate: (name: string) => Promise<string>;
  onJoin: (name: string, code: string) => Promise<void>;
};

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof ApiClientError ? cause.message : fallback;
}

// Серверные ошибки валидации имени показываются у общего поля #player-name.
function serverNameError(cause: unknown): string | null {
  if (cause instanceof ApiClientError) {
    return cause.fieldErrors?.name?.[0] ?? null;
  }
  return null;
}

// Две явно разделённые операции — «Создать комнату» и «Подключиться по коду» —
// используют одно общее поле имени, чтобы гость вводил его один раз.
export function HomeForms({ current, onCreate, onJoin }: HomeFormsProps) {
  const navigation = useRouter();
  const { name, setName, consent, persist } = usePlayerName();
  const [open, setOpen] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [createError, setCreateError] = React.useState<string | null>(null);
  const [joinError, setJoinError] = React.useState<string | null>(null);
  const [createPending, setCreatePending] = React.useState(false);
  const [joinPending, setJoinPending] = React.useState(false);

  // Обе операции меняют гостевую cookie, поэтому во время любой из них
  // блокируем обе формы и общее поле, чтобы исключить конкурирующий submit.
  const pending = createPending || joinPending;

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError("Введите имя");
      return;
    }
    if (!confirmSwitch(current)) return;
    setCreatePending(true);
    setNameError(null);
    setCreateError(null);
    try {
      await onCreate(trimmedName);
      persist();
    } catch (cause) {
      const fieldError = serverNameError(cause);
      if (fieldError) {
        setNameError(fieldError);
      } else {
        setCreateError(errorMessage(cause, "Не удалось создать комнату"));
      }
      setCreatePending(false);
    }
  }

  async function handleJoin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError("Введите имя");
      return;
    }
    const normalizedCode = normalizeInviteCode(code);
    if (!normalizedCode) {
      setJoinError("Введите код приглашения");
      return;
    }
    if (current === normalizedCode) {
      navigation.push("/game/" + current);
      return;
    }
    if (!confirmSwitch(current, normalizedCode)) return;
    setJoinPending(true);
    setNameError(null);
    setJoinError(null);
    try {
      await onJoin(trimmedName, normalizedCode);
      persist();
    } catch (cause) {
      const fieldError = serverNameError(cause);
      if (fieldError) {
        setNameError(fieldError);
      } else {
        setJoinError(errorMessage(cause, "Не удалось подключиться"));
      }
      setJoinPending(false);
    }
  }

  const field = (
    <div className="grid gap-1">
      <Label htmlFor="player-name">Ваше имя</Label>
      <Input
        form={open ? "join-game" : "create-game"}
        id="player-name"
        autoComplete="name"
        maxLength={24}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setNameError(null);
        }}
        disabled={pending}
        className="min-h-11"
      />
      {nameError && (
        <p role="alert" className="text-sm text-destructive">
          {nameError}
        </p>
      )}
      <fieldset disabled={pending}>{consent}</fieldset>
    </div>
  );
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-3 px-5">
      <div className="flex items-center justify-between">
        <Brand />
        <PreferencesSheet />
      </div>
      <div className="my-auto flex flex-col items-center text-center gap-2 py-2">
        <div className="w-[min(21dvh,168px)] rounded-[46%_54%_48%_52%] bg-[var(--brand)]">
          <Cards />
        </div>
        <h1 className="!text-4xl">Words Game</h1>
        <p>
          Загадывайте слова друзьям,
          <br />
          объясняйте вживую и угадывайте своё.
        </p>
        <span className="text-sm text-muted-foreground">3–12 игроков</span>
      </div>
      {current && (
        <Button asChild>
          <a href={"/game/" + current}>Вернуться в игру · {current}</a>
        </Button>
      )}
      {!open && field}
      <form id="create-game" onSubmit={handleCreate} noValidate>
        {createError && (
          <p role="alert" className="mb-2 text-sm text-destructive">
            {createError}
          </p>
        )}
        <Button
          type="submit"
          className="w-full"
          variant={current ? "outline" : "default"}
          disabled={pending}
        >
          {createPending ? "Создаём…" : "Создать комнату"}
        </Button>
      </form>
      <BottomSheet
        title="Подключиться по коду"
        open={open}
        onOpenChange={(v) => {
          if (!pending) setOpen(v);
        }}
        trigger={
          <Button variant="secondary" disabled={pending}>
            Войти по коду
          </Button>
        }
      >
        <form id="join-game" className="grid gap-3" onSubmit={handleJoin} noValidate>
          {field}
          <Label htmlFor="join-code">Код приглашения</Label>
          <Input
            id="join-code"
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={16}
            value={code}
            onChange={(e) => setCode(normalizeInviteCode(e.target.value))}
            disabled={pending}
          />
          {joinError && (
            <p role="alert" className="text-sm text-destructive">
              {joinError}
            </p>
          )}
          <Button type="submit" disabled={pending}>
            {joinPending ? "Подключаемся…" : "Подключиться"}
          </Button>
        </form>
      </BottomSheet>
      <BottomSheet title="Как играть" trigger={<Button variant="ghost">Как играть?</Button>}>
        <ol className="list-decimal pl-5 space-y-4">
          <li>
            <b>Загадайте слово.</b> Когда все будут готовы, придумайте слово для другого игрока.
          </li>
          <li>
            <b>Объясняйте друзьям.</b> На экране видны все слова, кроме вашего.
          </li>
          <li>
            <b>Угадайте своё.</b> Нажмите «Я угадал» и подтвердите результат.
          </li>
        </ol>
      </BottomSheet>
    </main>
  );
}

// Готовая связка для домашней страницы: реальные API-вызовы и навигация
// в /game/{code} после успеха.
export function HomeFormsFlow({ current }: { current?: string }) {
  const router = useRouter();

  const handleCreate = React.useCallback(
    async (name: string) => {
      const code = await createGame(name);
      router.push(`/game/${encodeURIComponent(code)}`);
      return code;
    },
    [router],
  );

  const handleJoin = React.useCallback(
    async (name: string, code: string) => {
      const normalized = normalizeInviteCode(code);
      await joinGame(normalized, name);
      router.push(`/game/${encodeURIComponent(normalized)}`);
    },
    [router],
  );

  return <HomeForms current={current} onCreate={handleCreate} onJoin={handleJoin} />;
}
