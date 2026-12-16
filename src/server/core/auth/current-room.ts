import "server-only";
import { prisma } from "@/server/db";
import { isValidPlayerId } from "../players/id";

export async function currentRoom(id: string | null) {
  if (!id || !isValidPlayerId(id)) return;
  const player = await prisma.player.findUnique({
    where: { id },
    select: { game: { select: { code: true } } },
  });
  return player?.game.code;
}
