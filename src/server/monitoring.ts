import "server-only";

function counters() {
  return {
    commands: 0, commandTotalMs: 0, commandMaxMs: 0,
    api4xx: 0, api5xx: 0,
    sseOpened: 0, sseClosed: 0,
    dbChecks: 0, dbFailures: 0,
  };
}

// Только числовые агрегаты. События не содержат URL, идентификаторов или тел запросов.
export class Metrics {
  private values = counters();
  private active = 0;

  command(ms: number) {
    this.values.commands++;
    this.values.commandTotalMs += ms;
    this.values.commandMaxMs = Math.max(this.values.commandMaxMs, ms);
  }

  apiError(status: number) {
    if (status >= 500) this.values.api5xx++;
    else if (status >= 400) this.values.api4xx++;
  }

  sseOpen() {
    this.active++;
    this.values.sseOpened++;
  }

  sseClose() {
    this.active--;
    this.values.sseClosed++;
  }

  database(ready: boolean) {
    this.values.dbChecks++;
    if (!ready) this.values.dbFailures++;
  }

  flush() {
    const row = { event: "metrics", ...this.values, sseActive: this.active };
    this.values = counters();
    return JSON.stringify(row);
  }
}

// Разные бандлы Route Handlers используют один счётчик на процесс.
const runtime = globalThis as typeof globalThis & { wordsGameMetrics?: Metrics };

export function metrics(): Metrics {
  if (!runtime.wordsGameMetrics) {
    const instance = new Metrics();
    runtime.wordsGameMetrics = instance;
    setInterval(() => console.log(instance.flush()), 60_000).unref();
  }
  return runtime.wordsGameMetrics;
}
