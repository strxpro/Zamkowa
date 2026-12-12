import "server-only";
import QRCode from "qrcode";

/**
 * A QR code as one SVG path: `size` modules per side, `d` draws every dark run as a rectangle.
 * Level M survives a scuffed card; no margin here — the light plate around it is the quiet zone.
 */
export function qrPath(text: string): { size: number; d: string } {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = modules.size;
  let d = "";
  for (let y = 0; y < n; y++) {
    let run = 0;
    for (let x = 0; x <= n; x++) {
      if (x < n && modules.data[y * n + x]) run++;
      else if (run) {
        d += `M${x - run} ${y}h${run}v1h-${run}z`;
        run = 0;
      }
    }
  }
  return { size: n, d };
}
