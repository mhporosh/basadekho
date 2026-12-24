/** Photos are made small in the browser before upload, whatever the camera produced. */

const MAX_BYTES = 100 * 1024;
const MAX_SIDE = 800; // px; far more than any place a profile photo is shown

const toJpeg = (c: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("image encoding failed"))), "image/jpeg", quality));

/**
 * Cuts the square (left, top, side: pixels of the original) out of `img` as a JPEG of at most 100 KB,
 * at the best quality that fits. A small original is not enlarged, so it may come out well under that.
 */
export async function squareJpeg(img: HTMLImageElement, left: number, top: number, side: number): Promise<File> {
  for (let out = Math.min(MAX_SIDE, Math.round(side)); ; out = Math.round(out * 0.8)) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = out;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#fff"; // JPEG has no transparency
    g.fillRect(0, 0, out, out);
    g.imageSmoothingQuality = "high";
    g.drawImage(img, left, top, side, side, 0, 0, out, out);

    let best = await toJpeg(canvas, 0.6);
    if (best.size > MAX_BYTES && out > 200) continue; // too detailed for this size: go smaller
    for (let low = 0.6, high = 0.95, i = 0; i < 5; i++) {
      const q = (low + high) / 2;
      const b = await toJpeg(canvas, q);
      if (b.size <= MAX_BYTES) [best, low] = [b, q];
      else high = q;
    }
    return new File([best], "photo.jpg", { type: "image/jpeg" });
  }
}
