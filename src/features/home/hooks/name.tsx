"use client";
import { useEffect, useState } from "react";
const key = "wg.playerName";
export function usePlayerName() {
  const [name, setName] = useState("");
  const [remember, setRemember] = useState(false);
  useEffect(() => {
    function restore() {
      try {
        const saved = localStorage.getItem(key);
        if (saved) {
          setName(saved);
          setRemember(true);
        }
      } catch {}
    }
    restore();
  }, []);
  function toggle(on: boolean) {
    setRemember(on);
    if (!on)
      try {
        localStorage.removeItem(key);
      } catch {}
  }
  function persist() {
    if (remember)
      try {
        localStorage.setItem(key, name.trim());
      } catch {}
  }
  const consent = (
    <label className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
      <input
        type="checkbox"
        className="size-5 accent-primary"
        checked={remember}
        onChange={(e) => toggle(e.target.checked)}
      />
      Запомнить моё имя
    </label>
  );
  return { name, setName, consent, persist };
}
export function confirmSwitch(current?: string, next?: string) {
  return (
    !current ||
    current === next ||
    window.confirm(
      "Вход заменит текущую сессию. Вы потеряете доступ к комнате " + current + ". Продолжить?",
    )
  );
}
