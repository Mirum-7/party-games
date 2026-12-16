"use client";

import { useRef, useState } from "react";
import { Download, Share2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ResultItem } from "@/shared/contracts/game";

type ShareRow = Pick<ResultItem, "name" | "place" | "score">;

function drawRanking(canvas: HTMLCanvasElement, rows: ShareRow[]) {
  canvas.width = 960;
  canvas.height = 274 + rows.length * 96;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.fillStyle = "#6539e8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#ffce59";
  ctx.font = "800 34px system-ui";
  ctx.fillText("Words Game", 64, 75);
  ctx.fillStyle = "#fff";
  ctx.font = "800 64px system-ui";
  ctx.fillText("Итоги игры", 60, 157);
  ctx.font = "600 30px system-ui";
  ctx.fillText("Место", 64, 220);
  ctx.fillText("Игрок", 198, 220);
  ctx.fillText("Очки", 818, 220);
  rows.forEach(({ place, name, score }, index) => {
    const y = 244 + index * 96;
    ctx.fillStyle = place === 1 ? "#ffce59" : "#fff";
    ctx.beginPath();
    ctx.roundRect(44, y, 872, 86, 24);
    ctx.fill();
    ctx.fillStyle = "#27184a";
    ctx.font = "700 36px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(String(place ?? "—"), 110, y + 56);
    ctx.fillText(String(score), 858, y + 56);
    ctx.textAlign = "left";
    ctx.fillText(name, 198, y + 56, 588);
  });
}

export function ShareResults({ results }: { results: ResultItem[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [sharing, setSharing] = useState(false);

  function openPreview() {
    const canvas = preview.current;
    if (!canvas) return;
    dialog.current?.showModal();
    setError("");
    setFile(null);
    const failed = () => setError("Не удалось создать изображение. Попробуйте ещё раз.");
    try {
      drawRanking(
        canvas,
        results.map(({ name, place, score }) => ({ name, place, score })),
      );
      canvas.toBlob((blob) => {
        if (!blob) return failed();
        setFile(new File([blob], "words-game.png", { type: "image/png" }));
      }, "image/png");
    } catch {
      failed();
    }
  }

  async function share() {
    if (!file) return;
    setSharing(true);
    try {
      await navigator.share({ files: [file] });
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === "AbortError")) {
        setError("Не удалось поделиться. Скачайте изображение и отправьте его вручную.");
      }
    } finally {
      setSharing(false);
    }
  }

  function download() {
    if (!file) return;
    const link = document.createElement("a");
    const url = URL.createObjectURL(file);
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11 bg-card"
        aria-label="Поделиться результатами"
        onClick={openPreview}
      >
        <Share2 aria-hidden className="size-5" />
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="share-title"
        className="m-auto w-[min(92vw,26rem)] rounded-3xl bg-card p-4 text-foreground backdrop:bg-black/50"
      >
        <div className="grid gap-3">
          <div className="flex items-center justify-between">
            <h2 id="share-title">Поделиться результатами</h2>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="min-w-11"
              aria-label="Закрыть"
              onClick={() => dialog.current?.close()}
            >
              <X aria-hidden />
            </Button>
          </div>
          <canvas
            ref={preview}
            aria-label="Предпросмотр результатов"
            className="mx-auto max-h-[52dvh] max-w-full rounded-xl"
          />
          {error && <p role="alert">{error}</p>}
          {file && navigator.canShare?.({ files: [file] }) && (
            <Button type="button" disabled={sharing} onClick={share}>
              <Share2 aria-hidden /> Поделиться
            </Button>
          )}
          <Button type="button" variant="outline" disabled={!file || sharing} onClick={download}>
            <Download aria-hidden /> Скачать PNG
          </Button>
        </div>
      </dialog>
    </>
  );
}
