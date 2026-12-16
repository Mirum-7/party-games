import { HomeFormsFlow } from "@/features/home/components/home-forms";
import { currentRoom } from "@/server/core/auth/current-room";
import { getOptionalPlayerId } from "@/server/core/auth/session";

export default async function HomePage() {
  const current = await currentRoom(await getOptionalPlayerId());
  return <HomeFormsFlow current={current} />;
}
