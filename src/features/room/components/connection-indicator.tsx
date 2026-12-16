"use client";

import { cn } from "cn";

import type { ConnectionStatus } from "@/features/room/sync/sync-reducer";

export type { ConnectionStatus };

const STATUS_META: Record<ConnectionStatus, { label: string; dot: string }> = {
  connecting: {
    label: "Подключение…",
    dot: "bg-muted-foreground/60 animate-pulse motion-reduce:animate-none",
  },
  connected: { label: "В сети", dot: "bg-success" },
  reconnecting: {
    label: "Восстанавливаем соединение…",
    dot: "bg-warning animate-pulse motion-reduce:animate-none",
  },
};

// Ненавязчивый индикатор состояния синхронизации; не блокирует интерфейс.
// Маленькая видимая точка дублирует цветовой смысл статуса для скорости чтения.
export function ConnectionIndicator({ status }: { status: ConnectionStatus }) {
  const meta = STATUS_META[status];
  return (
    <span role="status" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span aria-hidden="true" className={cn("size-2 rounded-full", meta.dot)} />
      {meta.label}
    </span>
  );
}
