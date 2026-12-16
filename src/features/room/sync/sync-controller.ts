import { z } from "zod";

import {
  ApiClientError,
  getGameState,
  sendGameMutation,
  type MutationMethod,
  type SyncFetch,
} from "@/features/room/api/api-client";
import {
  createGameSyncState,
  gameSyncReducer,
  shouldRefreshForRevision,
  type GameSyncAction,
  type GameSyncState,
} from "@/features/room/sync/sync-reducer";
import type { GameStateResponse } from "@/shared/contracts/game";

export const REFRESH_FAILED_MESSAGE = "Не удалось обновить состояние игры. Попробуйте ещё раз.";
export const MUTATION_PENDING_MESSAGE = "Действие уже выполняется.";
export const MUTATION_CANCELLED_MESSAGE = "Действие отменено.";

export type EventSourceLike = {
  readonly readyState: number;
  onopen: ((event: Event) => void) | null;
  onerror: ((event: Event) => void) | null;
  addEventListener(type: string, listener: (event: { data: unknown }) => void): void;
  removeEventListener(type: string, listener: (event: { data: unknown }) => void): void;
  close(): void;
};

export type CreateEventSource = (url: string) => EventSourceLike;

export type GameSyncControllerOptions = {
  code: string;
  initialState: GameStateResponse;
  fetcher?: SyncFetch;
  refreshTimeoutMs?: number;
  createEventSource?: CreateEventSource;
  scheduleRetry?: (callback: () => void, delayMs: number) => () => void;
};

const revisionEventSchema = z.object({ revision: z.number().int().nonnegative() });

function scheduleRetry(callback: () => void, delayMs: number): () => void {
  const timer = setTimeout(callback, delayMs);
  return () => clearTimeout(timer);
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name: unknown }).name === "AbortError"
  );
}

function defaultCreateEventSource(url: string): EventSourceLike {
  return new EventSource(url);
}

// Контроллер не зависит от React: состояние хранится в редьюсере, внешний мир
// получает его через getSnapshot/subscribe. Все опоздавшие ответы отбрасываются
// по поколению запуска и ревизии; тела ответов и запросы в
// лог не пишутся.
export class GameSyncController {
  private state: GameSyncState;
  private readonly refreshTimeoutMs: number;
  private readonly code: string;
  private readonly fetcher?: SyncFetch;
  private readonly createEventSource: CreateEventSource;
  private readonly listeners = new Set<() => void>();

  private eventSource: EventSourceLike | null = null;
  private generation = 0;
  private readonly scheduleRetry: typeof scheduleRetry;
  private cancelRetry: (() => void) | null = null;
  private retryDelayMs = 1000;
  private cancelReconnect: (() => void) | null = null;
  private reconnectDelayMs = 1000;
  private pendingRevision = 0;
  private refreshing: Promise<void> | null = null;
  private refreshAbort: AbortController | null = null;
  private mutationAbort: AbortController | null = null;

  constructor(options: GameSyncControllerOptions) {
    this.code = options.code;
    this.refreshTimeoutMs = options.refreshTimeoutMs ?? 12000;
    this.scheduleRetry = options.scheduleRetry ?? scheduleRetry;
    this.state = createGameSyncState(options.initialState);
    this.fetcher = options.fetcher;
    this.createEventSource = options.createEventSource ?? defaultCreateEventSource;
  }

  getSnapshot(): GameSyncState {
    return this.state;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  start(): void {
    if (this.eventSource !== null || this.state.unavailable) return;
    this.generation += 1;
    this.dispatch({ type: "connecting" });
    this.connect();
  }

  private connect(): void {
    const source = this.createEventSource(`/api/v1/games/${encodeURIComponent(this.code)}/events`);
    this.eventSource = source;
    source.onopen = () => {
      if (this.eventSource !== source) return;
      this.reconnectDelayMs = 1000;
      this.dispatch({ type: "open" });
      void this.refresh();
    };
    source.onerror = () => {
      if (this.eventSource !== source) return;
      this.dispatch({ type: "disconnected" });
      // CONNECTING переподключается сам. При CLOSED узнаём статус через GET.
      if (source.readyState === 2 && !this.cancelRetry && !this.cancelReconnect) {
        void this.refresh();
      }
    };
    source.addEventListener("game.changed", this.onGameChanged);
  }

  private disconnect(): void {
    const source = this.eventSource;
    if (source !== null) {
      this.eventSource = null;
      source.onopen = null;
      source.onerror = null;
      source.removeEventListener("game.changed", this.onGameChanged);
      source.close();
    }
  }

  private reconnectClosedStream(): void {
    const source = this.eventSource;
    if (source?.readyState !== 2 || this.cancelReconnect) return;
    this.cancelReconnect = this.scheduleRetry(() => {
      if (this.eventSource !== source) return;
      this.cancelReconnect = null;
      this.disconnect();
      this.connect();
    }, this.reconnectDelayMs);
    this.reconnectDelayMs = Math.min(this.reconnectDelayMs * 2, 15000);
  }

  close(): void {
    this.disconnect();
    this.cancelReconnect?.();
    this.cancelReconnect = null;
    this.reconnectDelayMs = 1000;
    // Инвалидирует обработчики старого поколения и отменяет поздние ответы.
    this.generation += 1;
    this.cancelRetry?.();
    this.cancelRetry = null;
    this.retryDelayMs = 1000;
    this.pendingRevision = 0;
    this.refreshing = null;
    this.refreshAbort?.abort();
    this.mutationAbort?.abort();
    if (this.state.mutationPending) {
      this.dispatch({ type: "mutationFailed", message: MUTATION_CANCELLED_MESSAGE });
    }
  }

  dismissError(): void {
    this.dispatch({ type: "dismissError" });
  }

  refresh(): Promise<void> {
    if (this.state.unavailable) return Promise.resolve();
    if (this.refreshing) return this.refreshing;

    this.cancelRetry?.();
    this.cancelRetry = null;
    const generation = this.generation;
    this.refreshing = this.readState(generation);
    return this.refreshing;
  }

  private async readState(generation: number): Promise<void> {
    try {
      do {
        // Только события во время запроса могут потребовать ещё одного снимка.
        this.pendingRevision = 0;
        const abort = new AbortController();
        this.refreshAbort = abort;
        const timer = setTimeout(() => abort.abort(), this.refreshTimeoutMs);
        let game: GameStateResponse;
        try {
          game = await getGameState(this.code, { fetcher: this.fetcher, signal: abort.signal });
        } catch (error) {
          if (abort.signal.aborted && this.isCurrent(generation)) {
            throw new ApiClientError(REFRESH_FAILED_MESSAGE, { status: null, code: "NETWORK_ERROR" });
          }
          throw error;
        } finally {
          clearTimeout(timer);
        }
        if (!this.isCurrent(generation)) return;
        this.retryDelayMs = 1000;
        this.dispatch({ type: "stateReceived", game });
        this.reconnectClosedStream();
      } while (this.isCurrent(generation) && this.pendingRevision > this.state.game.game.revision);
    } catch (error) {
      if (!this.isCurrent(generation) || isAbortError(error)) return;
      if (error instanceof ApiClientError) {
        const { status, code } = error;
        if (status === 401 || status === 403 || status === 404) {
          this.dispatch({ type: "unavailable" });
          this.close();
          return;
        }
        if (code === "NETWORK_ERROR" || (status !== null && status >= 500 && status < 600)) {
          this.cancelRetry = this.scheduleRetry(() => {
            if (this.isCurrent(generation)) void this.refresh();
          }, this.retryDelayMs);
          this.retryDelayMs = Math.min(this.retryDelayMs * 2, 15000);
        }
      }
      this.dispatch({ type: "refreshFailed", message: REFRESH_FAILED_MESSAGE });
    } finally {
      if (this.isCurrent(generation)) {
        this.refreshing = null;
        this.refreshAbort = null;
      }
    }
  }

  async mutate(method: MutationMethod, path: string, body?: unknown): Promise<void> {
    if (this.state.unavailable) throw new Error(MUTATION_CANCELLED_MESSAGE);
    if (this.state.mutationPending) {
      throw new Error(MUTATION_PENDING_MESSAGE);
    }
    const generation = this.generation;
    this.dispatch({ type: "mutationStarted" });
    const abort = new AbortController();
    this.mutationAbort = abort;

    try {
      const game = await sendGameMutation(this.code, method, path, body, {
        fetcher: this.fetcher,
        signal: abort.signal,
      });
      if (this.generation !== generation) return;
      this.dispatch({ type: "mutationSucceeded", game });
    } catch (error) {
      if (this.generation !== generation) return;
      if (isAbortError(error)) {
        this.dispatch({ type: "mutationFailed", message: MUTATION_CANCELLED_MESSAGE });
        throw error;
      }
      const apiError =
        error instanceof Error ? error : new Error("Не удалось выполнить действие. Попробуйте ещё раз.");
      this.dispatch({ type: "mutationFailed", message: apiError.message });
      throw error;
    }
  }

  private readonly onGameChanged = (event: { data: unknown }): void => {
    const revision = parseRevisionEvent(event.data);
    if (revision === null) return;
    if (!shouldRefreshForRevision(this.state.game.game.revision, revision)) return;
    if (this.refreshing || this.cancelRetry) {
      this.pendingRevision = Math.max(this.pendingRevision, revision);
      return;
    }
    void this.refresh();
  };

  private isCurrent(generation: number): boolean {
    return this.generation === generation;
  }

  private dispatch(action: GameSyncAction): void {
    const prev = this.state;
    const next = gameSyncReducer(prev, action);
    if (next === prev) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  }
}

function parseRevisionEvent(data: unknown): number | null {
  if (typeof data !== "string") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }
  const result = revisionEventSchema.safeParse(parsed);
  return result.success ? result.data.revision : null;
}
