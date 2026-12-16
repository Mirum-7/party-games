import { describe, expect, test } from "bun:test";

import { ApiClientError, type SyncFetch } from "@/features/room/api/api-client";
import {
  GameSyncController,
  MUTATION_CANCELLED_MESSAGE,
  MUTATION_PENDING_MESSAGE,
  REFRESH_FAILED_MESSAGE,
  type EventSourceLike,
  type GameSyncControllerOptions,
} from "@/features/room/sync/sync-controller";
import { makeGameState } from "./playing-fixture";

const STATE_URL = "/api/v1/games/k7q2/state";
const EVENTS_URL = "/api/v1/games/k7q2/events";

type FetchCall = { input: string; init?: RequestInit };

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Пропускает микрозадачи: контроллер применяет ответы асинхронно.
function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function createFakeFetch() {
  const calls: FetchCall[] = [];
  const pending: Array<{ deferred: Deferred<Response>; call: FetchCall }> = [];
  const fetcher: SyncFetch = (input, init) => {
    const call: FetchCall = { input, init };
    calls.push(call);
    const d = deferred<Response>();
    pending.push({ deferred: d, call });
    return d.promise;
  };
  return {
    calls,
    fetcher,
    nextPending(): { deferred: Deferred<Response>; call: FetchCall } {
      const entry = pending.shift();
      if (!entry) throw new Error("ожидался fetch-запрос");
      return entry;
    },
    pendingCount(): number {
      return pending.length;
    },
  };
}

type FakeFetch = ReturnType<typeof createFakeFetch>;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type FakeEventSource = EventSourceLike & {
  url: string;
  closed: boolean;
  readyState: number;
  emitOpen(): void;
  emitError(): void;
  emitGameChanged(data: string): void;
  listenerCount(type: string): number;
};

function createFakeEventSourceFactory() {
  const created: FakeEventSource[] = [];
  const factory = (url: string): FakeEventSource => {
    const listeners = new Map<string, Set<(event: { data: unknown }) => void>>();
    const source: FakeEventSource = {
      url,
      closed: false,
      readyState: 0,
      onopen: null,
      onerror: null,
      addEventListener(type, listener) {
        const set = listeners.get(type) ?? new Set();
        set.add(listener);
        listeners.set(type, set);
      },
      removeEventListener(type, listener) {
        listeners.get(type)?.delete(listener);
      },
      close() {
        source.closed = true;
      },
      emitOpen() {
        source.readyState = 1;
        source.onopen?.(new Event("open"));
      },
      emitError() {
        source.onerror?.(new Event("error"));
      },
      emitGameChanged(data: string) {
        for (const listener of listeners.get("game.changed") ?? []) listener({ data });
      },
      listenerCount(type: string) {
        return listeners.get(type)?.size ?? 0;
      },
    };
    created.push(source);
    return source;
  };
  return { factory, created };
}

function setup(options?: {
  initialRevision?: number;
  scheduleRetry?: GameSyncControllerOptions["scheduleRetry"];
}) {
  const fetchMock = createFakeFetch();
  const eventSources = createFakeEventSourceFactory();
  const controller = new GameSyncController({
    code: "k7q2",
    initialState: makeGameState(options?.initialRevision ?? 1),
    fetcher: fetchMock.fetcher,
    createEventSource: eventSources.factory,
    scheduleRetry: options?.scheduleRetry,
  });
  return { controller, fetchMock, eventSources };
}

function stateCalls(fetchMock: FakeFetch): FetchCall[] {
  return fetchMock.calls.filter((call) => call.input === STATE_URL);
}

describe("GameSyncController", () => {
  test("начальное состояние — connecting без запросов до start", () => {
    const { controller, fetchMock, eventSources } = setup();

    expect(controller.getSnapshot().connectionStatus).toBe("connecting");
    expect(controller.getSnapshot().game.game.revision).toBe(1);
    expect(fetchMock.calls).toHaveLength(0);
    expect(eventSources.created).toHaveLength(0);
  });

  test("start открывает EventSource на /events; open подключает и запрашивает полный state", async () => {
    const { controller, fetchMock, eventSources } = setup();

    controller.start();
    const source = eventSources.created[0]!;
    expect(source.url).toBe(EVENTS_URL);
    expect(source.closed).toBe(false);
    expect(controller.getSnapshot().connectionStatus).toBe("connecting");
    expect(stateCalls(fetchMock)).toHaveLength(0);

    source.emitOpen();
    expect(controller.getSnapshot().connectionStatus).toBe("connected");
    expect(stateCalls(fetchMock)).toHaveLength(1);

    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(2)));
    await flush();
    expect(controller.getSnapshot().game.game.revision).toBe(2);
  });

  test("каждый open, включая reconnect, выполняет полный запрос state", async () => {
    const { controller, fetchMock, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;

    source.emitOpen();
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(2)));
    await flush();

    source.emitError();
    expect(controller.getSnapshot().connectionStatus).toBe("reconnecting");

    source.emitOpen();
    expect(controller.getSnapshot().connectionStatus).toBe("connected");
    expect(stateCalls(fetchMock)).toHaveLength(2);
    expect(fetchMock.pendingCount()).toBe(1);
  });

  test("game.changed с большей ревизией инициирует refresh, равная/меньшая — нет", async () => {
    const { controller, fetchMock, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;
    source.emitOpen();
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(5)));
    await flush();

    source.emitGameChanged(JSON.stringify({ revision: 6 }));
    expect(stateCalls(fetchMock)).toHaveLength(2);
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(6)));
    await flush();

    source.emitGameChanged(JSON.stringify({ revision: 6 }));
    source.emitGameChanged(JSON.stringify({ revision: 4 }));
    expect(stateCalls(fetchMock)).toHaveLength(2);
    expect(fetchMock.pendingCount()).toBe(0);

    source.emitGameChanged(JSON.stringify({ revision: 7 }));
    expect(stateCalls(fetchMock)).toHaveLength(3);
  });

  test("game.changed с повреждёнными данными игнорируется без запроса и без ошибки", () => {
    const { controller, fetchMock, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;
    source.emitOpen();
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(5)));

    source.emitGameChanged("не-json");
    source.emitGameChanged(JSON.stringify({ rev: 9 }));
    source.emitGameChanged(JSON.stringify({ revision: "9" }));
    source.emitGameChanged(JSON.stringify(null));

    expect(stateCalls(fetchMock)).toHaveLength(1);
    expect(controller.getSnapshot().errorMessage).toBeNull();
  });

  test("ошибка EventSource ставит reconnecting, сохраняет игроков и не покидает игру", () => {
    const { controller, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;
    const initialGame = controller.getSnapshot().game;

    source.emitError();

    const snapshot = controller.getSnapshot();
    expect(snapshot.connectionStatus).toBe("reconnecting");
    expect(snapshot.game).toBe(initialGame);
    expect(snapshot.game.players).toHaveLength(3);
  });

  test("сбой refresh сохраняет последнее удачное состояние и ставит общую русскую ошибку", async () => {
    const { controller, fetchMock, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;
    source.emitOpen();
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(3)));
    await flush();

    source.emitGameChanged(JSON.stringify({ revision: 4 }));
    fetchMock.nextPending().deferred.resolve(new Response("boom", { status: 500 }));
    await flush();

    const snapshot = controller.getSnapshot();
    expect(snapshot.game.game.revision).toBe(3);
    expect(snapshot.errorMessage).toBe(REFRESH_FAILED_MESSAGE);
    controller.close();
  });

  test("серия SSE во время refresh требует ещё один GET до максимальной ревизии", async () => {
    const { controller, fetchMock, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;
    source.emitOpen();
    const first = fetchMock.nextPending();

    source.emitGameChanged(JSON.stringify({ revision: 5 }));
    source.emitGameChanged(JSON.stringify({ revision: 3 }));
    expect(fetchMock.pendingCount()).toBe(0);
    expect(first.call.init?.signal?.aborted).toBe(false);

    first.deferred.resolve(jsonResponse(200, makeGameState(4)));
    await flush();
    expect(fetchMock.pendingCount()).toBe(1);
    source.emitGameChanged(JSON.stringify({ revision: 5 }));
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(5)));
    await flush();
    expect(controller.getSnapshot().game.game.revision).toBe(5);
    expect(stateCalls(fetchMock)).toHaveLength(2);
  });

  test("повторяет только GET при сетевой ошибке и 5xx с паузой до 15 с, успех сбрасывает паузу", async () => {
    const delays: number[] = [];
    let retry: (() => void) | undefined;
    const { controller, fetchMock } = setup({
      scheduleRetry(callback, delay) {
        delays.push(delay);
        retry = callback;
        return () => {
          retry = undefined;
        };
      },
    });
    controller.start();
    const first = controller.refresh();
    expect(controller.refresh()).toBe(first);
    fetchMock.nextPending().deferred.reject(new TypeError("offline"));
    await first;
    for (let attempt = 0; attempt < 5; attempt++) {
      retry!();
      fetchMock.nextPending().deferred.resolve(new Response(null, { status: 503 }));
      await flush();
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 15000, 15000]);
    expect(controller.getSnapshot().refreshError).toBe(REFRESH_FAILED_MESSAGE);
    retry!();
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(1)));
    await flush();
    expect(controller.getSnapshot().errorMessage).toBeNull();
    expect(retry).toBeUndefined();

    const mutation = controller.mutate("POST", "/guessed");
    fetchMock.nextPending().deferred.reject(new TypeError("offline"));
    await expect(mutation).rejects.toBeInstanceOf(ApiClientError);
    expect(retry).toBeUndefined();

    const refresh = controller.refresh();
    fetchMock.nextPending().deferred.reject(new TypeError("offline"));
    await refresh;
    expect(delays.at(-1)).toBe(1000);
    controller.close();
    expect(retry).toBeUndefined();
  });

  test("4xx и некорректный DTO не запускают таймер, потеря доступа останавливает SSE и GET", async () => {
    for (const status of [200, 400, 401, 403, 404, 429]) {
      let scheduled = false;
      const { controller, fetchMock, eventSources } = setup({
        scheduleRetry() {
          scheduled = true;
          return () => {};
        },
      });
      controller.start();
      const request = controller.refresh();
      fetchMock.nextPending().deferred.resolve(jsonResponse(status, {}));
      await request;
      expect(scheduled).toBe(false);
      const unavailable = [401, 403, 404].includes(status);
      expect(controller.getSnapshot().unavailable).toBe(unavailable);
      expect(eventSources.created[0]!.closed).toBe(unavailable);
      if (unavailable) {
        await controller.refresh();
        expect(stateCalls(fetchMock)).toHaveLength(1);
      }
      controller.close();
    }
  });

  test("CLOSED проверяет доступ и восстанавливает поток с ограниченной частотой", async () => {
    const delays: number[] = [];
    let reconnect: (() => void) | undefined;
    const { controller, fetchMock, eventSources } = setup({
      scheduleRetry(callback, delay) {
        delays.push(delay);
        reconnect = callback;
        return () => {
          reconnect = undefined;
        };
      },
    });
    controller.start();
    for (const [i, delay] of [1000, 2000, 4000, 8000, 15000, 15000].entries()) {
      const source = eventSources.created[i]!;
      source.readyState = 2;
      source.emitError();
      fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(i + 2)));
      await flush();
      expect(eventSources.created).toHaveLength(i + 1);
      expect(delays.at(-1)).toBe(delay);
      reconnect!();
      expect(source.closed).toBe(true);
    }
    const source = eventSources.created.at(-1)!;
    source.emitOpen();
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(8)));
    await flush();
    source.readyState = 2;
    source.emitError();
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(9)));
    await flush();
    expect(delays.at(-1)).toBe(1000);
    controller.close();
    expect(reconnect).toBeUndefined();
  });

  test("CLOSED при потере доступа останавливает синхронизацию", async () => {
    const { controller, fetchMock, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;
    source.readyState = 2;
    source.emitError();
    fetchMock.nextPending().deferred.resolve(jsonResponse(401, {}));
    await flush();
    expect(controller.getSnapshot().unavailable).toBe(true);
    expect(source.closed).toBe(true);
    expect(eventSources.created).toHaveLength(1);
  });

  test("close во время выполнения refresh отменяет запрос и отбрасывает поздний ответ", async () => {
    const { controller, fetchMock, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;
    source.emitOpen();
    const pending = fetchMock.nextPending();

    const listenerCalls = { count: 0 };
    const unsubscribe = controller.subscribe(() => {
      listenerCalls.count += 1;
    });

    controller.close();
    expect(pending.call.init?.signal?.aborted).toBe(true);
    expect(source.closed).toBe(true);

    const callsAfterClose = listenerCalls.count;
    pending.deferred.resolve(jsonResponse(200, makeGameState(9)));
    source.emitOpen();
    await flush();

    expect(controller.getSnapshot().game.game.revision).toBe(1);
    expect(listenerCalls.count).toBe(callsAfterClose);
    expect(stateCalls(fetchMock)).toHaveLength(1);
    unsubscribe();
  });

  test("после close повторный start открывает новый EventSource и заново запрашивает state", () => {
    const { controller, fetchMock, eventSources } = setup();
    controller.start();
    const first = eventSources.created[0]!;
    first.emitOpen();
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(2)));
    controller.close();

    controller.start();
    const second = eventSources.created[1]!;
    expect(second.closed).toBe(false);
    second.emitOpen();
    expect(stateCalls(fetchMock)).toHaveLength(2);
  });

  test("mutation ставит pending, сразу применяет возвращённый DTO и снимает pending", async () => {
    const { controller, fetchMock, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;
    source.emitOpen();
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(2)));
    await flush();

    const mutation = controller.mutate("POST", "/guessed");
    expect(controller.getSnapshot().mutationPending).toBe(true);

    const call = fetchMock.calls[fetchMock.calls.length - 1]!;
    expect(call.input).toBe("/api/v1/games/k7q2/guessed");
    expect(call.init?.method).toBe("POST");

    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(3)));
    await mutation;

    const snapshot = controller.getSnapshot();
    expect(snapshot.mutationPending).toBe(false);
    expect(snapshot.errorMessage).toBeNull();
    expect(snapshot.game.game.revision).toBe(3);
  });

  test("вторая mutation во время pending отклоняется и запрос не отправляется", async () => {
    const { controller, fetchMock, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;
    source.emitOpen();
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(2)));
    await flush();

    const first = controller.mutate("POST", "/guessed");
    const mutationCalls = fetchMock.calls.length;

    await expect(controller.mutate("POST", "/guessed")).rejects.toThrow(MUTATION_PENDING_MESSAGE);
    expect(fetchMock.calls).toHaveLength(mutationCalls);

    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(3)));
    await first;
    expect(controller.getSnapshot().mutationPending).toBe(false);
  });

  test("сбой mutation сохраняет ApiClientError, снимает pending и сохраняет последнее состояние", async () => {
    const { controller, fetchMock, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;
    source.emitOpen();
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(2)));
    await flush();

    const mutation = controller.mutate("POST", "/guessed");
    fetchMock
      .nextPending()
      .deferred.resolve(
        jsonResponse(409, {
          error: { code: "INVALID_GAME_STATE", message: "Сейчас нельзя отметить угадывание" },
        }),
      );

    const error = await mutation.then(
      () => null,
      (cause: unknown) => cause,
    );
    expect(error).toBeInstanceOf(ApiClientError);
    expect((error as ApiClientError).code).toBe("INVALID_GAME_STATE");

    const snapshot = controller.getSnapshot();
    expect(snapshot.mutationPending).toBe(false);
    expect(snapshot.errorMessage).toBe("Сейчас нельзя отметить угадывание");
    expect(snapshot.game.game.revision).toBe(2);
  });

  test("устаревший успех mutation снимает pending и не перезаписывает более новое состояние", async () => {
    const { controller, fetchMock, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;
    source.emitOpen();
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(5)));
    await flush();

    const mutation = controller.mutate("POST", "/guessed");
    source.emitGameChanged(JSON.stringify({ revision: 6 }));
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(6)));
    await flush();

    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(5)));
    await mutation;
    await flush();

    const snapshot = controller.getSnapshot();
    expect(snapshot.mutationPending).toBe(false);
    expect(snapshot.errorMessage).toBeNull();
    expect(snapshot.game.game.revision).toBe(6);
  });

  test("close во время mutation отменяет запрос, снимает pending и отбрасывает поздний ответ", async () => {
    const { controller, fetchMock, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;
    source.emitOpen();
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(2)));
    await flush();

    const mutation = controller.mutate("POST", "/guessed");
    const pending = fetchMock.nextPending();
    expect(controller.getSnapshot().mutationPending).toBe(true);

    controller.close();
    expect(pending.call.init?.signal?.aborted).toBe(true);
    expect(controller.getSnapshot().mutationPending).toBe(false);
    expect(controller.getSnapshot().errorMessage).toBe(MUTATION_CANCELLED_MESSAGE);

    pending.deferred.resolve(jsonResponse(200, makeGameState(8)));
    await mutation;
    await flush();
    expect(controller.getSnapshot().game.game.revision).toBe(2);
  });

  test("getSnapshot возвращает один и тот же объект, пока состояние не изменилось", async () => {
    const { controller, fetchMock, eventSources } = setup();
    const first = controller.getSnapshot();
    expect(controller.getSnapshot()).toBe(first);

    controller.start();
    const source = eventSources.created[0]!;
    source.emitOpen();
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(2)));
    await flush();

    expect(controller.getSnapshot()).not.toBe(first);
  });

  test("подписчики уведомляются об изменениях, отписка и close прекращают уведомления", async () => {
    const { controller, fetchMock, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;

    let calls = 0;
    const unsubscribe = controller.subscribe(() => {
      calls += 1;
    });

    source.emitOpen();
    expect(calls).toBe(1);
    fetchMock.nextPending().deferred.resolve(jsonResponse(200, makeGameState(2)));
    await flush();
    expect(calls).toBe(2);

    unsubscribe();
    source.emitError();
    expect(calls).toBe(2);

    const second = controller.subscribe(() => {
      calls += 1;
    });
    controller.close();
    source.emitOpen();
    await flush();
    expect(calls).toBe(2);
    second();
  });

  test("close снимает слушатели EventSource", () => {
    const { controller, eventSources } = setup();
    controller.start();
    const source = eventSources.created[0]!;
    expect(source.listenerCount("game.changed")).toBe(1);

    controller.close();

    expect(source.listenerCount("game.changed")).toBe(0);
    expect(source.onopen).toBeNull();
    expect(source.onerror).toBeNull();
  });
});

test("зависший GET после сна прерывается по таймауту, повтор получает новую ревизию", async () => {
  let calls = 0;
  const controller = new GameSyncController({
    code: "K7Q2DF",
    initialState: makeGameState(1),
    refreshTimeoutMs: 10,
    fetcher: async (_, init) => {
      if (++calls > 1) return jsonResponse(200, makeGameState(2));
      return new Promise((_, reject) =>
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Timeout", "AbortError"))),
      );
    },
  });
  try {
    await controller.refresh();
    expect(controller.getSnapshot().refreshError).toBe(REFRESH_FAILED_MESSAGE);
    await controller.refresh();
    expect(controller.getSnapshot().game.game.revision).toBe(2);
    expect(controller.getSnapshot().refreshError).toBeNull();
  } finally {
    controller.close();
  }
});
