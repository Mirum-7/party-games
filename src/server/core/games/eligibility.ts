import type { StartBlockReason } from "@/shared/contracts/game";
import type { GameDefinition } from "./types";

export function startBlockReasonFor(
  players: readonly { isReady: boolean }[],
  definition: Pick<GameDefinition, "minPlayers" | "maxPlayers">,
): StartBlockReason | null {
  if (players.length < definition.minPlayers) return "NOT_ENOUGH_PLAYERS";
  if (players.length > definition.maxPlayers) return "GAME_FULL";
  return players.every((player) => player.isReady) ? null : "NOT_ALL_READY";
}
