import { PlayerAvatar } from "@/features/room/components/avatar";
import * as React from "react";

import type { PlayerSummary } from "@/shared/contracts/game";

export type PlayerRowProps = {
  players?: PlayerSummary[];
  player: PlayerSummary;
  isViewer: boolean;
  status: React.ReactNode;
  action?: React.ReactNode;
};

export function PlayerRow({ player, players = [player], isViewer, status, action }: PlayerRowProps) {
  return (
    <li className="flex min-h-11 items-center gap-2 py-1">
      <PlayerAvatar id={player.id} players={players} />
      <span className="min-w-0 flex-1">
        <span className="block font-bold wrap-anywhere">{player.name}</span>
        {(player.isHost || isViewer) && (
          <span className="flex flex-wrap gap-1 text-[12px] text-muted-foreground">
            {isViewer && <span>Вы</span>}
            {isViewer && player.isHost && <span aria-hidden>·</span>}
            {player.isHost && <span>Ведущий</span>}
          </span>
        )}
      </span>
      <span className="flex max-w-[36%] flex-wrap gap-1">{status}</span>
      {action ? (
        <span className="flex size-11 shrink-0 items-center justify-center [&>*]:size-full">
          {action}
        </span>
      ) : null}
    </li>
  );
}
