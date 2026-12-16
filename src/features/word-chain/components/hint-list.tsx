import { Lock } from "lucide-react";
import { cn } from "cn";

import { PlayerAvatar } from "@/features/room/components/avatar";
import { Badge } from "@/components/ui/badge";
import type { HintItem, PlayerSummary } from "@/shared/contracts/game";

export type HintListProps = {
  viewerPlayerId: string;
  players?: PlayerSummary[];
  hints: readonly HintItem[];
  prioritizeViewer?: boolean;
};

// Список назначений «автор → адресат» со словом второй строкой. Собственное
// слово зрителя в PLAYING приходит персональным DTO со word=null и
// wordHidden=true: здесь оно никогда не попадает в разметку — ни в текст, ни в
// атрибуты. prioritizeViewer поднимает строки зрителя первыми стабильной
// сортировкой копии, порядок DTO не меняется.
export function HintList({
  viewerPlayerId,
  hints,
  players = [],
  prioritizeViewer = false,
}: HintListProps) {
  const orderedHints = prioritizeViewer
    ? [...hints].sort(
        (a, b) => Number(b.target.id === viewerPlayerId) - Number(a.target.id === viewerPlayerId),
      )
    : hints;

  return (
    <ul className="flex flex-col gap-2">
      {orderedHints.map((hint) => {
        const isViewerTarget = hint.target.id === viewerPlayerId;
        const hiddenViewerWord = prioritizeViewer && isViewerTarget && hint.wordHidden;
        return (
          <li
            key={hint.assignmentId}
            className={cn("flex min-h-11 items-center gap-3", hiddenViewerWord ? "ticket" : "sheet")}
          >
            {!hiddenViewerWord && <PlayerAvatar id={hint.target.id} players={players} />}
            <span className="min-w-0 flex-1 wrap-anywhere">
              <span
                className={hiddenViewerWord ? "block text-sm" : "block text-sm text-muted-foreground"}
              >
                {hint.author.name}
                <span aria-hidden="true"> → </span>
                {isViewerTarget ? (
                  "вам"
                ) : (
                  <strong className="text-foreground">{hint.target.name}</strong>
                )}
              </span>
              <span className="block break-words text-xl font-bold">
                {hiddenViewerWord ? (
                  <span className="inline-flex items-center gap-2 text-base">
                    <Lock aria-hidden="true" className="size-3.5 shrink-0" />
                    Ваше слово скрыто
                  </span>
                ) : hint.wordHidden ? (
                  <span className="text-muted-foreground">слово скрыто</span>
                ) : (
                  (hint.word ?? "—")
                )}
              </span>
            </span>
            {prioritizeViewer &&
              !isViewerTarget &&
              players.find((p) => p.id === hint.target.id)?.hasGuessed && (
                <Badge variant="success">✓ Угадал</Badge>
              )}
          </li>
        );
      })}
    </ul>
  );
}
