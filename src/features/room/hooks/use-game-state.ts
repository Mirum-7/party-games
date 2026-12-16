"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import type { GameStateResponse } from "@/shared/contracts/game";

import type { MutationMethod } from "@/features/room/api/api-client";
import { GameSyncController } from "@/features/room/sync/sync-controller";
import type { GameSyncState } from "@/features/room/sync/sync-reducer";

export type UseGameStateResult = GameSyncState & {
  dismissError: () => void;
  refresh: () => Promise<void>;
  mutate: (method: MutationMethod, path: string, body?: unknown) => Promise<void>;
};

export function subscribeToResume(
  refresh: () => void,
  page: EventTarget,
  doc: EventTarget & Pick<Document, "visibilityState">,
): () => void {
  const onVisibilityChange = () => {
    if (doc.visibilityState === "visible") refresh();
  };
  doc.addEventListener("visibilitychange", onVisibilityChange);
  page.addEventListener("online", refresh);
  page.addEventListener("pageshow", refresh);
  return () => {
    doc.removeEventListener("visibilitychange", onVisibilityChange);
    page.removeEventListener("online", refresh);
    page.removeEventListener("pageshow", refresh);
  };
}

// Тонкая обёртка над GameSyncController: контроллер вне React — здесь только
// подписка через useSyncExternalStore и жизненный цикл в эффекте. Смена кода
// пересоздаёт контроллер; старый закрывается cleanup-предыдущего эффекта.
export function useGameState(code: string, initialState: GameStateResponse): UseGameStateResult {
  const [controller, setController] = useState(() => new GameSyncController({ code, initialState }));
  const [prevCode, setPrevCode] = useState(code);

  if (prevCode !== code) {
    setPrevCode(code);
    setController(new GameSyncController({ code, initialState }));
  }

  useEffect(() => {
    controller.start();
    const unsubscribe = subscribeToResume(() => void controller.refresh(), window, document);
    return () => {
      unsubscribe();
      controller.close();
    };
  }, [controller]);

  const getSnapshot = useCallback(() => controller.getSnapshot(), [controller]);
  const state = useSyncExternalStore(
    useCallback((onStoreChange) => controller.subscribe(onStoreChange), [controller]),
    getSnapshot,
    getSnapshot,
  );

  const refresh = useCallback(() => controller.refresh(), [controller]);
  const mutate = useCallback(
    (method: MutationMethod, path: string, body?: unknown) => controller.mutate(method, path, body),
    [controller],
  );

  const dismissError = useCallback(() => controller.dismissError(), [controller]);
  return { ...state, refresh, mutate, dismissError };
}
