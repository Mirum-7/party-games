"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";

type InstallPrompt = Event & { prompt(): Promise<unknown> };
type InstallState = InstallPrompt | "ios" | "installed" | null;

// Настройки могут открыться уже после единственного beforeinstallprompt.
let state: InstallState = null;
const listeners = new Set<() => void>();

function update(next: InstallState) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function PwaSetup() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => {
        // Без Service Worker игра продолжит работать в сети.
      });
    }
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      ("standalone" in navigator && navigator.standalone);
    if (standalone) {
      update("installed");
      return;
    }
    if (
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
    ) {
      update("ios");
    }
    const capture = (event: Event) => {
      event.preventDefault();
      update(event as InstallPrompt);
    };
    const installed = () => update("installed");
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  return null;
}

export function InstallApp() {
  const prompt = useSyncExternalStore(
    subscribe,
    () => state,
    () => null,
  );
  if (!prompt || prompt === "installed") return null;
  if (prompt === "ios") {
    return (
      <p className="text-sm text-muted-foreground">
        Чтобы установить игру, откройте её в Safari, нажмите «Поделиться» и выберите «На экран Домой».
      </p>
    );
  }
  return (
    <Button
      type="button"
      className="min-h-11 w-full"
      variant="outline"
      onClick={() => {
        update(null);
        void prompt.prompt().catch(() => {
          // Браузер повторно предложит установку, когда она станет доступна.
        });
      }}
    >
      <Download aria-hidden /> Установить приложение
    </Button>
  );
}
