import { useMutation } from "@tanstack/react-query";
import { ZoomInIcon, ZoomOutIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";

import { errorText } from "../lib/api";
import { squareJpeg } from "../lib/image";
import { Alert, Button, Loading, Modal } from "./ui";

const MAX_ZOOM = 4;
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

/** Where the photo sits: x, y = its centre's distance from the frame's centre, in frame widths. Zoom 1 just fills the frame. */
type View = { x: number; y: number; zoom: number };

/** Move and zoom a photo inside a round frame, then confirm. `onConfirm` gets a small square JPEG. */
export function PhotoCropper({ file, onConfirm, onClose }: { file: File; onConfirm(photo: File): Promise<unknown>; onClose(): void }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState("");
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [broken, setBroken] = useState(false);
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 });
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => {
    const u = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => setImg(im);
    im.onerror = () => setBroken(true); // not a photo, or a kind this browser can't read (HEIC)
    im.src = u;
    setUrl(u);
    return () => {
      im.onload = im.onerror = null;
      URL.revokeObjectURL(u);
    };
  }, [file]);

  const short = img ? Math.min(img.naturalWidth, img.naturalHeight) : 1;
  const w = img ? img.naturalWidth / short : 1; // photo size at zoom 1, in frame widths
  const h = img ? img.naturalHeight / short : 1;

  /** Pan by dx, dy (frame widths) and zoom by a factor; the photo always covers the frame. */
  const change = (dx: number, dy: number, factor = 1) =>
    setView((v) => {
      const zoom = clamp(v.zoom * factor, 1, MAX_ZOOM);
      const k = zoom / v.zoom; // keeps the point in the middle of the frame in place
      const [mx, my] = [(w * zoom - 1) / 2, (h * zoom - 1) / 2];
      return { zoom, x: clamp(v.x * k + dx, -mx, mx), y: clamp(v.y * k + dy, -my, my) };
    });
  const latest = useRef(change);
  latest.current = change;

  // React's own wheel handler can't stop the page from scrolling.
  useEffect(() => {
    if (!frame) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      latest.current(0, 0, Math.exp(-e.deltaY * 0.0015));
    };
    frame.addEventListener("wheel", wheel, { passive: false });
    return () => frame.removeEventListener("wheel", wheel);
  }, [frame]);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const all = fingers.current;
    const was = all.get(e.pointerId);
    if (!was) return;
    const now = { x: e.clientX, y: e.clientY };
    const other = [...all].find(([id]) => id !== e.pointerId)?.[1];
    const gap = (p: typeof now) => Math.hypot(p.x - other!.x, p.y - other!.y);
    const size = e.currentTarget.clientWidth * all.size; // two fingers: each one moves the photo half as much
    change((now.x - was.x) / size, (now.y - was.y) / size, other ? gap(now) / Math.max(gap(was), 1) : 1);
    all.set(e.pointerId, now);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => fingers.current.delete(e.pointerId);
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] }[e.key];
    if (!step) return;
    e.preventDefault();
    change(step[0], step[1]);
  };

  const send = useMutation({
    mutationFn: async () => {
      const side = short / view.zoom;
      const left = img!.naturalWidth / 2 - view.x * side - side / 2;
      const top = img!.naturalHeight / 2 - view.y * side - side / 2;
      await onConfirm(await squareJpeg(img!, left, top, side));
    },
    onSuccess: onClose,
  });

  return (
    <Modal open onClose={onClose} title={t("profile.crop_title")}>
      {broken ? (
        <Alert>{t("profile.bad_photo")}</Alert>
      ) : !img ? (
        <Loading />
      ) : (
        <div className="space-y-5">
          <div
            ref={setFrame}
            tabIndex={0}
            role="group"
            aria-label={t("profile.crop_hint")}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onKeyDown={keys}
            className="relative mx-auto aspect-square w-full max-w-72 cursor-grab touch-none select-none overflow-hidden rounded-2xl bg-wood active:cursor-grabbing"
          >
            <img
              src={url}
              alt=""
              draggable={false}
              className="pointer-events-none absolute max-w-none -translate-x-1/2 -translate-y-1/2"
              style={{ width: `${w * view.zoom * 100}%`, height: `${h * view.zoom * 100}%`, left: `${50 + view.x * 100}%`, top: `${50 + view.y * 100}%` }}
            />
            {/* The ring's huge shadow darkens everything outside the circle. */}
            <span className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/90 shadow-[0_0_0_999px_rgb(72_41_29/0.55)]" />
          </div>
          <p className="text-center text-sm text-wood-soft">{t("profile.crop_hint")}</p>
          <label className="mx-auto flex max-w-72 items-center gap-3 text-wood-soft">
            <ZoomOutIcon className="h-5 w-5 shrink-0" />
            <input
              type="range"
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              value={view.zoom}
              onChange={(e) => change(0, 0, Number(e.target.value) / view.zoom)}
              aria-label="Zoom"
              className="w-full accent-door"
            />
            <ZoomInIcon className="h-5 w-5 shrink-0" />
          </label>
          {send.error && <Alert>{errorText(send.error)}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={send.isPending}>{t("common.cancel")}</Button>
            <Button onClick={() => send.mutate()} loading={send.isPending}>{t("common.confirm")}</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
