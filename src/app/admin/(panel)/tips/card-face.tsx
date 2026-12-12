import type { CSSProperties } from "react";
import { Icon } from "@/components/ui/icon";
import { Logo } from "@/components/site/logo";
import type { TipCard } from "@/lib/types";

/**
 * Styles of the printed tip card. Everything is in millimetres so the browser prints it at its real
 * size (85 × 55 mm). Colours come from the card's data-theme; the string is static — nothing typed
 * by anyone ends up in it.
 *
 * Print: the sheet (.tc-sheet) is the only thing left on the page — every element that neither holds
 * it nor sits inside it is removed, and its ancestors lose their paddings and transforms.
 */
export const CARD_CSS = `
.tc-card { position: relative; width: 85mm; height: 55mm; flex: none; }
.tc-bleed { position: absolute; inset: -2mm; background: var(--bg); }
.tc-face { position: absolute; inset: 0; padding: 5mm; display: flex; gap: 4mm; color: var(--fg); overflow: hidden; }
.tc-left { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; }
.tc-logo { width: 23mm; height: auto; display: block; }
.tc-eyebrow { font-size: 2.1mm; line-height: 1.2; letter-spacing: 0.16em; text-transform: uppercase; font-weight: 700; color: var(--muted); }
.tc-name { font-size: var(--tc-name, 11mm); line-height: 0.95; margin-top: 1.2mm; letter-spacing: -0.01em; }
.tc-thanks { font-size: 3mm; line-height: 1.2; font-weight: 600; margin-top: 1.8mm; }
.tc-right { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.6mm; }
.tc-qr { width: 31mm; height: 31mm; padding: 2.8mm; border-radius: 2.4mm; background: var(--c-paper); color: var(--c-ink); }
.tc-qr svg { display: block; width: 100%; height: 100%; }
.tc-hint { display: flex; align-items: center; gap: 1mm; font-size: 2mm; line-height: 1; font-weight: 600; white-space: nowrap; color: var(--muted); }
.tc-hint svg { width: 2.8mm; height: 2.8mm; flex: none; }
.tc-mark { position: absolute; width: 0; height: 0; }
.tc-mark i { position: absolute; display: block; background: var(--c-ink); }
.tc-mark i:first-child { width: 2.5mm; height: 0.2mm; top: -0.1mm; }
.tc-mark i:last-child { width: 0.2mm; height: 2.5mm; left: -0.1mm; }
.tc-tl { left: 0; top: 0; } .tc-tl i:first-child { right: 2.5mm; } .tc-tl i:last-child { bottom: 2.5mm; }
.tc-tr { right: 0; top: 0; } .tc-tr i:first-child { left: 2.5mm; } .tc-tr i:last-child { bottom: 2.5mm; }
.tc-bl { left: 0; bottom: 0; } .tc-bl i:first-child { right: 2.5mm; } .tc-bl i:last-child { top: 2.5mm; }
.tc-br { right: 0; bottom: 0; } .tc-br i:first-child { left: 2.5mm; } .tc-br i:last-child { top: 2.5mm; }
.tc-solo .tc-bleed { inset: 0; border-radius: 3mm; }
.tc-solo .tc-face { border-radius: 3mm; }
.tc-solo .tc-mark { display: none; }
.tc-sheet { width: 210mm; height: 296mm; background: white; display: grid; grid-template-columns: repeat(2, 85mm); grid-template-rows: repeat(4, 55mm); gap: 10mm; place-content: center; }
.tc-sheet, .tc-sheet * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@page { size: A4 portrait; margin: 0; }
@media print {
  html, body { margin: 0 !important; padding: 0 !important; background: white !important; }
  body *:not(:has(.tc-sheet)):not(.tc-sheet):not(.tc-sheet *) { display: none !important; }
  body *:has(.tc-sheet) { display: block !important; position: static !important; margin: 0 !important; padding: 0 !important; border: 0 !important; width: auto !important; max-width: none !important; height: auto !important; min-height: 0 !important; opacity: 1 !important; transform: none !important; overflow: visible !important; background: none !important; box-shadow: none !important; }
}
`;

/** Type size (mm) that keeps the longest word of the name inside the 40 mm left column. */
function nameSize(name: string): number {
  const longest = Math.max(...name.split(/\s+/).map((w) => w.length));
  return longest <= 4 ? 13 : longest <= 6 ? 10.5 : longest <= 8 ? 8.4 : longest <= 10 ? 6.8 : longest <= 13 ? 5.4 : 4.4;
}

const CORNERS = ["tc-tl", "tc-tr", "tc-bl", "tc-br"];

/**
 * Front of a tip card, 85 × 55 mm, in the card's colours: logo, who the tip is for, the thank-you
 * line and the QR code on a light plate. With 2 mm of bleed and crop marks for cutting.
 */
export function CardFace({ design, name, eyebrow, qr }: { design: TipCard["design"]; name: string; eyebrow: string; qr: { size: number; d: string } }) {
  return (
    <div className="tc-card" data-theme={design}>
      <div className="tc-bleed" />
      {CORNERS.map((c) => (
        <span key={c} className={`tc-mark ${c}`} aria-hidden="true">
          <i />
          <i />
        </span>
      ))}
      <div className="tc-face">
        <div className="tc-left">
          <Logo tone={design === "cream" ? "brand" : "mono"} className="tc-logo" />
          <div>
            <p className="tc-eyebrow">{eyebrow}</p>
            <p className="display tc-name" style={{ "--tc-name": `${nameSize(name)}mm` } as CSSProperties}>
              {name}
            </p>
            <p className="tc-thanks">Dziękujemy za napiwek</p>
          </div>
        </div>
        <div className="tc-right">
          <div className="tc-qr">
            <svg viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges" role="img" aria-label="Kod QR do strony napiwku">
              <path d={qr.d} fill="currentColor" />
            </svg>
          </div>
          <p className="tc-hint">
            <Icon name="nfc" /> Zeskanuj · Scan · Scansiona
          </p>
        </div>
      </div>
    </div>
  );
}
