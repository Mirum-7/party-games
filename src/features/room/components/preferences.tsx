"use client";
import { useEffect, useState } from "react";
import { Dialog } from "radix-ui";
import { Settings2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InstallApp } from "@/features/room/components/install";

export function BottomSheet({
  title,
  trigger,
  children,
  open,
  onOpenChange,
}: {
  title: string;
  trigger: React.ReactElement;
  children: React.ReactNode;
  open?: boolean;
  onOpenChange?: (value: boolean) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-30 bg-black/45" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed z-40 bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl bg-card p-5 pb-[max(24px,env(safe-area-inset-bottom))] grid gap-4 animate-in slide-in-from-bottom-3 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:rounded-3xl"
        >
          <div className="flex items-center justify-between">
            <Dialog.Title className="text-xl font-extrabold">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" className="size-11" aria-label="Закрыть">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

type Preferences = { theme: "system" | "light" | "dark"; vibrate: boolean };
function read() {
  const defaults: Preferences = { theme: "system", vibrate: false };
  try {
    const v = JSON.parse(localStorage.getItem("wg.preferences") ?? "null");
    if (v?.theme === "light" || v?.theme === "dark") defaults.theme = v.theme;
    defaults.vibrate = v?.vibrate === true;
  } catch {}
  return defaults;
}
export function haptic() {
  if (read().vibrate && typeof navigator.vibrate === "function") navigator.vibrate(35);
}
function apply(p: Preferences) {
  const dark =
    p.theme === "dark" || (p.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", dark ? "#201e2e" : "#6539e8");
}
export function ThemeObserver() {
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const sync = () => apply(read());
    sync();
    media.addEventListener("change", sync);
    window.addEventListener("storage", sync);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return null;
}
export function PreferencesSheet({ children }: { children?: React.ReactNode }) {
  const [p, set] = useState<Preferences>({ theme: "system", vibrate: false });
  const [canVibrate, setVibrate] = useState(false);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      const current = read();
      set(current);
      setVibrate(typeof navigator.vibrate === "function");
    };
    sync();
    media.addEventListener("change", sync);
    window.addEventListener("storage", sync);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  function update(next: Preferences) {
    set(next);
    apply(next);
    try {
      localStorage.setItem("wg.preferences", JSON.stringify(next));
    } catch {}
  }
  return (
    <BottomSheet
      title="Настройки"
      trigger={
        <Button variant="outline" aria-label="Настройки" size="icon" className="size-11 bg-card">
          <Settings2 className="size-5" />
        </Button>
      }
    >
      {children}
      <label className="grid gap-2 font-semibold">
        Тема
        <select
          className="bg-background border rounded-xl min-h-11 px-3"
          value={p.theme}
          onChange={(e) => update({ ...p, theme: e.target.value as Preferences["theme"] })}
        >
          <option value="system">Как на устройстве</option>
          <option value="light">Светлая</option>
          <option value="dark">Тёмная</option>
        </select>
      </label>
      {canVibrate && (
        <label className="flex items-center min-h-11 gap-2">
          <input
            type="checkbox"
            checked={p.vibrate}
            onChange={(e) => update({ ...p, vibrate: e.target.checked })}
          />
          Вибрация при успехе
        </label>
      )}
      <InstallApp />
    </BottomSheet>
  );
}

export function Brand() {
  return (
    <div className="brand">
      <i aria-hidden="true">w</i>Words Game
    </div>
  );
}
