"use client";
import { useEffect, useRef, useState } from "react";
import { Copy, QrCode, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Cards } from "@/components/illustrations/cards";
import { BottomSheet } from "@/features/room/components/preferences";

export const INVITE_COPIED_RESET_MS = 2000;
export function inviteLink(origin: string, code: string) {
  return new URL("/game/" + encodeURIComponent(code), origin).href;
}

function Code({ code }: { code: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    import("qrcode")
      .then((qr) => {
        if (active && ref.current)
          return qr.toCanvas(ref.current, inviteLink(location.origin, code), { width: 512, margin: 4 });
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [code]);
  return (
    <div className="grid gap-3 justify-items-center text-center">
      {failed ? (
        <p role="alert">QR-код недоступен. Введите код вручную.</p>
      ) : (
        <canvas
          aria-label="QR-код приглашения"
          ref={ref}
          className="w-full! h-auto! max-w-72 rounded-xl"
        />
      )}
      <strong className="text-2xl tracking-widest">{code}</strong>
      <p>Наведите камеру телефона на код, чтобы войти в лобби.</p>
    </div>
  );
}
export function InviteCard({ code }: { code: string }) {
  const [notice, setNotice] = useState("");
  const [fallback, setFallback] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), INVITE_COPIED_RESET_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  async function copy(value: string) {
    setFallback("");
    setNotice("");
    try {
      await navigator.clipboard.writeText(value);
      setNotice(value === code ? "Код скопирован" : "Ссылка скопирована");
    } catch {
      setFallback(value);
    }
  }
  async function share() {
    const url = inviteLink(location.origin, code);
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Words Game",
          text: "Присоединяйся к игре Words Game! Код комнаты: " + code,
          url,
        });
        return;
      } catch (e) {
        if (e instanceof Error && e.name === "AbortError") return;
      }
    }
    await copy(url);
  }
  return (
    <section className="ticket invitation" aria-label="Приглашение">
      <div className="art">
        <Cards />
      </div>
      <p className="text-sm font-bold">Код комнаты</p>
      <p className="mb-3 text-[clamp(26px,8vw,33px)] font-extrabold tracking-[.09em]">{code}</p>
      <div className="flex items-center gap-2">
        <Button variant="secondary" className="flex-1 min-w-0 wrap-anywhere" onClick={() => copy(code)}>
          <Copy />
          <span aria-live="polite">{notice || "Скопировать код"}</span>
        </Button>
        <BottomSheet
          title="Вступить в лобби"
          trigger={
            <Button variant="secondary" className="size-11" aria-label="QR-код">
              <QrCode className="size-5" />
            </Button>
          }
        >
          <Code code={code} />
        </BottomSheet>
        <Button
          variant="secondary"
          className="size-11"
          aria-label="Поделиться приглашением"
          onClick={share}
        >
          <Share2 />
        </Button>
      </div>
      {fallback && (
        <div role="alert" className="relative mt-2 text-sm">
          Не удалось скопировать приглашение. Скопируйте вручную.
          <input
            className="block w-full p-2"
            aria-label="Приглашение"
            readOnly
            value={fallback}
            onFocus={(e) => e.target.select()}
          />
        </div>
      )}
    </section>
  );
}
