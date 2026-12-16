import type { PlayerSummary } from "@/shared/contracts/game";

const colors = [
  "#c5b7ff",
  "#ffce59",
  "#8be3c5",
  "#ffa9b1",
  "#90d8fb",
  "#ffc79a",
  "#dddd78",
  "#edacf6",
  "#99e0ed",
  "#ffac91",
  "#b4e688",
  "#b0bfff",
];

export function avatarSlots(players: Pick<PlayerSummary, "id">[]) {
  const slots = new Map<string, number>();
  const taken = new Set<number>();
  for (const { id } of players) {
    let n = 0;
    for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
    n %= colors.length;
    while (taken.size < colors.length && taken.has(n)) n = (n + 1) % colors.length;
    slots.set(id, n);
    taken.add(n);
  }
  return slots;
}

export function PlayerAvatar({ id, players }: { id: string; players: PlayerSummary[] }) {
  const n = avatarSlots(players).get(id) ?? 0;
  return (
    <svg aria-hidden="true" className="size-[38px] shrink-0" viewBox="0 0 48 48">
      <g transform={`rotate(${n % 2 ? 8 : -8} 24 24)`} fill={colors[n]}>
        {
          [
            <rect key="a" x="3" y="3" width="42" height="42" rx="14" />,
            <circle key="b" cx="24" cy="24" r="22" />,
            <path key="c" d="M24 2Q46 2 46 24V44H2V24Q2 2 24 2" />,
            <path
              key="d"
              d="M24 6C38-5 53 12 42 24C53 38 38 52 24 42C10 52-5 38 6 24C-5 10 10-5 24 6"
            />,
          ][n % 4]
        }
        <g stroke="#281e42" strokeLinecap="round" strokeWidth="3.5" fill="none">
          <path
            d={n < 4 ? "M17 19v4m14-4v4" : n < 8 ? "M14 22q3-5 6 0m8 0q3-5 6 0" : "M17 19v4m11-1 6-2"}
          />
          <path d={`M17 29q7 ${[8, 11, 6, 9][n % 4]} 14 0`} strokeWidth="2.6" />
        </g>
      </g>
    </svg>
  );
}
