"use client";

import { ChevronDown, Star, Trophy } from "lucide-react";
import { cn } from "cn";

import { PlayerAvatar } from "@/features/room/components/avatar";
import { Cards } from "@/components/illustrations/cards";
import { ShareResults } from "@/features/word-chain/components/share-results";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/features/room/components/confirm-dialog";
import { HintList } from "@/features/word-chain/components/hint-list";
import { formatDuration } from "@/features/word-chain/helpers/helpers";
import type { GameStateResponse } from "@/shared/contracts/game";

export type FinalResultsProps = {
  state: GameStateResponse;
  mutationPending: boolean;
  onRestart: () => Promise<void>;
  onLeave: () => Promise<void>;
};

const PLACE_BADGE_CLASS: Record<number, string> = {
  1: "bg-amber-100 text-amber-800 dark:bg-amber-400/20 dark:text-amber-200",
  2: "bg-slate-200 text-slate-700 dark:bg-slate-400/20 dark:text-slate-200",
  3: "bg-orange-100 text-orange-800 dark:bg-orange-400/20 dark:text-orange-200",
};

export function FinalResults({ state, mutationPending, onRestart, onLeave }: FinalResultsProps) {
  const { viewer, results, hints, capabilities } = state;
  const winner = results?.find((item) => item.place === 1) ?? null;
  const own = hints?.find((item) => item.target.id === viewer.playerId);
  return (
    <div className="game-screen">
      <header className="flex items-center justify-between gap-2">
        <h1>Итоги игры</h1>
        {results && results.length > 0 && <ShareResults results={results} />}
      </header>
      <div className="ticket">
        <div className="art">
          <Cards />
        </div>
        {winner ? (
          <>
            <div className="pointer-events-none absolute inset-0 motion-reduce:hidden" aria-hidden>
              {Array.from({ length: 22 }, (_, i) => (
                <i
                  key={i}
                  className="absolute h-2 w-1 rounded-sm"
                  style={{
                    left: ((i * 37) % 100) + "%",
                    background: ["var(--gold)", "var(--pink)", "#8be3c5"][i % 3],
                    animation: "sprinkle 1.8s ease-in both",
                    animationDelay: -(i % 7) * 0.1 + "s",
                  }}
                />
              ))}
            </div>
            <div className="relative w-2/3">
              <p className="flex items-center gap-2 text-sm font-bold">
                <Trophy aria-hidden className="size-5 text-[var(--gold)]" /> Победитель
              </p>
              <strong className="my-1 block text-3xl font-extrabold tracking-tight [overflow-wrap:anywhere]">
                {winner.name}
              </strong>
              <p className="text-sm">
                {winner.score} {winner.score === 1 ? "очко" : winner.score <= 4 ? "очка" : "очков"}
                {winner.durationMs != null && ` · ${formatDuration(winner.durationMs)}`}
              </p>
            </div>
          </>
        ) : (
          <p className="relative w-2/3 py-4 text-xl font-bold">Никто не угадал своё слово</p>
        )}
      </div>
      {own?.word && (
        <div className="sheet flex items-center">
          <PlayerAvatar id={own.author.id} players={state.players} />
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <p className="text-sm text-muted-foreground">Ваше слово · Автор — {own.author.name}</p>
            <strong className="text-lg">{own.word}</strong>
          </div>
        </div>
      )}
      <section aria-labelledby="final-results-title">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="final-results-title">Результаты</h2>
          <span className="text-xs text-muted-foreground">Время · Очки</span>
        </div>
        <ol className="sheet roster">
          {results?.map((item) => (
            <li key={item.playerId} className="flex items-center gap-2 py-2">
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full text-sm font-extrabold",
                  item.place && PLACE_BADGE_CLASS[item.place],
                )}
              >
                {item.place == null ? (
                  "—"
                ) : (
                  <>
                    <span aria-hidden>{item.place}</span>
                    <span className="sr-only">{`${item.place} место`}</span>
                  </>
                )}
              </span>
              <PlayerAvatar id={item.playerId} players={state.players} />
              <div className="min-w-0 flex-1">
                <b className="block text-sm [overflow-wrap:anywhere]">{item.name}</b>
                {item.playerId === viewer.playerId && (
                  <span className="block text-xs font-bold text-primary">Вы</span>
                )}
                {item.place == null && (
                  <span className="block text-xs text-muted-foreground">Не угадал</span>
                )}
              </div>
              <span className="text-sm text-muted-foreground tabular-nums">
                {item.durationMs != null ? formatDuration(item.durationMs) : "—"}
              </span>
              <span
                role="img"
                className="inline-flex min-w-10 items-center justify-end gap-1 font-extrabold tabular-nums"
                aria-label={`Очки: ${item.score}`}
              >
                {item.score}
                <Star aria-hidden className="size-4 fill-[var(--gold)] text-amber-500" />
              </span>
            </li>
          ))}
        </ol>
      </section>
      {hints && hints.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between rounded-xl bg-card px-4 [&::-webkit-details-marker]:hidden">
            <h2>Все слова</h2>
            <ChevronDown aria-hidden className="size-5 group-open:rotate-180" />
          </summary>
          <div className="mt-2">
            <HintList viewerPlayerId={viewer.playerId} hints={hints} players={state.players} />
          </div>
        </details>
      )}
      <section aria-label="Действия после финала" className="actionbar">
        {capabilities.canRestart ? (
          <ConfirmDialog
            trigger={
              <Button type="button" disabled={mutationPending} className="min-h-11 w-full">
                {mutationPending ? "Возвращаем в лобби…" : "Сыграть ещё с этим составом"}
              </Button>
            }
            title="Новый раунд с этим составом?"
            description="Слова и результаты этого раунда будут удалены. Участники, код комнаты и настройки сохранятся."
            actionLabel="Сыграть ещё с этим составом"
            onAction={onRestart}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            Ведущий может вернуть всех в лобби для нового раунда.
          </p>
        )}
        {capabilities.canLeave ? (
          <ConfirmDialog
            trigger={
              <Button
                type="button"
                variant="outline"
                disabled={mutationPending}
                className="min-h-11 w-full"
              >
                В главное меню
              </Button>
            }
            title="Выйти в главное меню?"
            description="Вы покинете комнату. Остальные участники вернутся в лобби, а результаты этого раунда будут очищены."
            actionLabel="В главное меню"
            actionVariant="destructive"
            onAction={onLeave}
          />
        ) : null}
      </section>
    </div>
  );
}
