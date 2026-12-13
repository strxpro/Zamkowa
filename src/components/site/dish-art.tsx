"use client";
/**
 * Vector illustrations of dishes, drawn from the menu data itself: a pizza gets exactly the
 * toppings on its ingredient list (scattered by a random generator seeded with the item id, so a
 * dish always looks the same). Used wherever there is no photo — and as the fallback when a photo
 * fails to load (DishThumb).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { getImageProps } from "next/image";
import { partSrc, pizzaStack } from "@/lib/parts";
import { isCutout, render } from "@/lib/photos";
import type { DishArt as Art, MenuItem } from "@/lib/types";

type Rng = () => number;
function rng(seed: string): Rng {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r1 = (n: number) => Math.round(n * 10) / 10;

/* ───────────────────────── pizza toppings ───────────────────────── */

type Draw = (rand: Rng) => ReactNode;
/** how many pieces, how far from the centre they may sit, and one piece drawn around (0,0) */
const toppings: Record<string, { n: number; reach?: number; draw: Draw }> = {
  mushroom: {
    n: 8,
    draw: () => (
      <g>
        <path d="M-9 1c0-7 4-11 9-11s9 4 9 11c-3 2-5 2-6 1v6c0 2-6 2-6 0V2c-1 1-3 1-6-1z" fill="#eadfcb" stroke="#b9a385" strokeWidth="1.2" />
        <path d="M-5-3c2-3 8-3 10 0" fill="none" stroke="#cbb89a" strokeWidth="1.2" strokeLinecap="round" />
      </g>
    ),
  },
  porcini: {
    n: 6,
    draw: () => (
      <g>
        <path d="M-10 1c0-8 5-12 10-12s10 4 10 12c-3 2-6 2-7 1v6c0 2-6 2-6 0V2c-1 1-4 1-7-1z" fill="#b98a5c" stroke="#7e5a38" strokeWidth="1.2" />
        <path d="M-3 2v6M3 2v6" stroke="#e9d9bd" strokeWidth="1.4" strokeLinecap="round" />
      </g>
    ),
  },
  ham: { n: 8, draw: (rand) => <path d={`M-9-6l${r1(14 + rand() * 4)} ${r1(-2 + rand() * 3)} ${r1(3 + rand() * 2)} 11-16 ${r1(3 + rand() * 2)}z`} fill="#ee9aa3" stroke="#d9727f" strokeWidth="1" strokeLinejoin="round" /> },
  parma: { n: 5, draw: () => <path d="M-16-4c5-6 9 5 15 0s9-5 15 1c-4 6-9-2-14 3s-11 3-16-4z" fill="#d97f86" stroke="#f4c9c4" strokeWidth="1.3" strokeLinejoin="round" /> },
  pineapple: {
    n: 8,
    draw: () => (
      <g>
        <path d="M-8 5a9 9 0 0 1 16 0l-3 4h-10z" fill="#f7d44c" stroke="#d9a520" strokeWidth="1" strokeLinejoin="round" />
        <path d="M-3 4l1 4M2 3l0 5" stroke="#e3b530" strokeWidth="1" strokeLinecap="round" />
      </g>
    ),
  },
  chicken: { n: 8, draw: (rand) => <path d={`M-8-2c2-6 9-7 13-3s4 9-1 11-14 0-12-8z`} fill="#e6bd8d" stroke="#c4945f" strokeWidth="1" transform={`scale(${r1(0.8 + rand() * 0.4)})`} /> },
  onion: { n: 9, draw: (rand) => <ellipse rx={r1(8 + rand() * 3)} ry={r1(6 + rand() * 2)} fill="none" stroke="#c9a2d4" strokeWidth="2.2" /> },
  shrimp: {
    n: 6,
    draw: () => (
      <g fill="none" strokeLinecap="round">
        <path d="M7-6A9 9 0 1 0 8 6" stroke="#f59b78" strokeWidth="6" />
        <path d="M7-6A9 9 0 1 0 8 6" stroke="#fbc4a8" strokeWidth="2" strokeDasharray="1 5" />
      </g>
    ),
  },
  tuna: { n: 8, draw: (rand) => <path d={`M-8 0c2-5 6-6 10-4s7 2 6 6-7 4-10 3-7-2-6-5z`} fill="#bd9a85" stroke="#9a7763" strokeWidth="1" transform={`scale(${r1(0.7 + rand() * 0.5)})`} /> },
  tomato: {
    n: 6,
    draw: () => (
      <g>
        <circle r="10" fill="#e4553b" stroke="#bf3a26" strokeWidth="1.2" />
        <circle r="5.5" fill="#f08a6f" />
        <path d="M0-5.5v11M-5.5 0h11" stroke="#e4553b" strokeWidth="1.4" />
      </g>
    ),
  },
  cherry: {
    n: 8,
    draw: () => (
      <g>
        <circle r="6.5" fill="#e23f2f" stroke="#b5271b" strokeWidth="1" />
        <circle cx="-2" cy="-2" r="1.6" fill="#f7a394" />
      </g>
    ),
  },
  sundried: { n: 7, draw: () => <path d="M-8-1c3-5 11-5 14-1s-1 7-6 7-10-2-8-6z" fill="#a52e22" stroke="#7c1f17" strokeWidth="1" /> },
  olive: {
    n: 9,
    draw: () => (
      <g>
        <circle r="5.5" fill="#2f2b2c" />
        <circle r="2" fill="#8c2f24" />
      </g>
    ),
  },
  bacon: {
    n: 7,
    draw: () => (
      <g fill="none" strokeLinecap="round">
        <path d="M-13 0c4-5 7 5 12 0s8-4 13 1" stroke="#b9533f" strokeWidth="7" />
        <path d="M-13 0c4-5 7 5 12 0s8-4 13 1" stroke="#f3c7b4" strokeWidth="1.6" />
      </g>
    ),
  },
  salami: {
    n: 8,
    draw: () => (
      <g>
        <circle r="10" fill="#ad3229" stroke="#8a2119" strokeWidth="1.2" />
        <circle cx="-3" cy="-2" r="1.5" fill="#e9a79d" />
        <circle cx="3" cy="3" r="1.3" fill="#e9a79d" />
        <circle cx="3" cy="-4" r="1" fill="#e9a79d" />
        <circle cx="-3" cy="4" r="1" fill="#e9a79d" />
      </g>
    ),
  },
  sausage: {
    n: 8,
    draw: () => (
      <g>
        <circle r="8" fill="#b7644b" stroke="#8f4633" strokeWidth="1.2" />
        <circle r="4.5" fill="#cd8468" />
      </g>
    ),
  },
  broccoli: {
    n: 7,
    draw: () => (
      <g fill="#4e8f3e" stroke="#35702b" strokeWidth="1">
        <circle cx="-5" cy="1" r="5" />
        <circle cx="5" cy="1" r="5" />
        <circle cx="0" cy="-4" r="5.5" />
        <circle cx="0" cy="3" r="4.5" />
      </g>
    ),
  },
  mozzarella: { n: 6, draw: (rand) => <circle r={r1(9 + rand() * 3)} fill="#fdf8ec" stroke="#eadfc4" strokeWidth="1.2" /> },
  burrata: {
    n: 3,
    reach: 40,
    draw: () => (
      <g>
        <circle r="17" fill="#fffaf0" stroke="#eadfc4" strokeWidth="1.4" />
        <path d="M-7-3c3-4 9-4 12 0" fill="none" stroke="#efe5cf" strokeWidth="2" strokeLinecap="round" />
      </g>
    ),
  },
  mascarpone: { n: 6, draw: () => <path d="M-9 2c-2-7 5-11 10-8s9 1 8 7-8 7-12 6-5-2-6-5z" fill="#fffaf0" stroke="#eadfc4" strokeWidth="1.2" /> },
  camembert: {
    n: 6,
    draw: () => (
      <g strokeLinejoin="round">
        <path d="M-10 6L0-9l10 15z" fill="#f4e3ad" stroke="#fffaf0" strokeWidth="2.6" />
      </g>
    ),
  },
  bluecheese: {
    n: 7,
    draw: () => (
      <g>
        <path d="M-8 1c0-6 6-9 10-6s8 3 6 8-7 5-10 4-6-2-6-6z" fill="#f2ecd6" stroke="#d9d0b2" strokeWidth="1" />
        <circle cx="-2" cy="0" r="1.4" fill="#6c93a0" />
        <circle cx="3" cy="2" r="1.1" fill="#6c93a0" />
        <circle cx="2" cy="-3" r="1" fill="#6c93a0" />
      </g>
    ),
  },
  oscypek: {
    n: 6,
    draw: () => (
      <g>
        <ellipse rx="11" ry="6.5" fill="#f3dfae" stroke="#b9853f" strokeWidth="1.8" />
        <path d="M-5-3v6M0-4v8M5-3v6" stroke="#dcc084" strokeWidth="1" />
      </g>
    ),
  },
  pickle: {
    n: 7,
    draw: () => (
      <g>
        <circle r="7.5" fill="#93ad5c" stroke="#5f7d35" strokeWidth="1.3" />
        <circle r="3.5" fill="#b9cc85" />
      </g>
    ),
  },
  rocket: { n: 9, draw: () => <path d="M-13 2c4-1 4-6 8-5s2 4 6 3 4-5 9-3c-3 1-2 5-7 6s-4-2-8-1-4 2-8 0z" fill="#3f8f48" stroke="#2c6d35" strokeWidth="0.8" /> },
  basil: {
    n: 6,
    draw: () => (
      <g>
        <path d="M-11 0c4-8 15-8 22 0-7 8-18 8-22 0z" fill="#3c9447" stroke="#2a6f34" strokeWidth="1" />
        <path d="M-8 0h16" stroke="#2a6f34" strokeWidth="1" strokeLinecap="round" />
      </g>
    ),
  },
  herb: { n: 16, reach: 74, draw: () => <path d="M-3 0l6-2" stroke="#3f8f48" strokeWidth="2" strokeLinecap="round" /> },
  chilli: { n: 8, draw: () => <path d="M-9 3c4 3 12 1 16-6-3 3-11 5-16 6z" fill="#d92b1e" stroke="#a81d13" strokeWidth="1" strokeLinejoin="round" /> },
  corn: { n: 14, draw: () => <rect x="-3" y="-3.5" width="6" height="7" rx="2.2" fill="#f8cc3a" stroke="#dba51a" strokeWidth="0.8" /> },
  pepper: {
    n: 8,
    draw: (rand) => {
      const c = ["#d8382b", "#f0b429", "#5c9a3f"][Math.floor(rand() * 3)];
      return <path d="M-11 3c3-8 16-9 22-2" fill="none" stroke={c} strokeWidth="4.5" strokeLinecap="round" />;
    },
  },
  egg: {
    n: 1,
    reach: 6,
    draw: () => (
      <g>
        <path d="M-22 2c-2-14 12-22 23-18s20 6 18 19-16 16-25 14-15-5-16-15z" fill="#fffdf6" stroke="#eee4cb" strokeWidth="1.4" />
        <circle cx="1" cy="1" r="9.5" fill="#f6b21b" stroke="#e09a0c" strokeWidth="1.2" />
        <circle cx="-2" cy="-2" r="2.5" fill="#fbd56f" />
      </g>
    ),
  },
  pistachio: { n: 14, reach: 74, draw: () => <ellipse rx="3.2" ry="2.3" fill="#9bb05a" stroke="#6d8238" strokeWidth="0.8" /> },
  pear: {
    n: 6,
    draw: () => (
      <g>
        <path d="M0-12c3 0 3 5 5 8s5 6 3 11-13 5-15 0 1-8 3-11 1-8 4-8z" fill="#e9e6a8" stroke="#b9b56a" strokeWidth="1.2" />
        <circle cx="0" cy="3" r="1.3" fill="#8a7a45" />
      </g>
    ),
  },
  cranberry: {
    n: 12,
    draw: () => (
      <g>
        <circle r="3.8" fill="#9e1b32" />
        <circle cx="-1" cy="-1" r="1" fill="#d96a7c" />
      </g>
    ),
  },
};

const bases: Record<NonNullable<Art["base"]>, { sauce: string; cheese: string }> = {
  tomato: { sauce: "#cf3b24", cheese: "#f7d98b" },
  rose: { sauce: "#ea8f73", cheese: "#fae3a6" },
  pesto: { sauce: "#a9bd62", cheese: "#f6e7a8" },
  oil: { sauce: "#ecd79c", cheese: "#f7dc8f" },
  white: { sauce: "#f1dfae", cheese: "#f7dc8f" },
};

function Pizza({ art, seed }: { art: Art; seed: string }) {
  const rand = rng(seed);
  const { sauce, cheese } = bases[art.base ?? "tomato"];
  const list = (art.toppings ?? []).filter((k) => toppings[k]);
  // fewer pieces of each kind when there are many kinds, so the pizza never turns into noise
  const thin = list.length > 5 ? 0.62 : list.length > 3 ? 0.8 : 1;
  const placed: { x: number; y: number }[] = [];
  const spot = (reach: number) => {
    let best = { x: 0, y: 0 };
    let bestD = -1;
    for (let i = 0; i < 9; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * reach;
      const p = { x: Math.cos(a) * d, y: Math.sin(a) * d };
      const near = placed.reduce((m, q) => Math.min(m, Math.hypot(q.x - p.x, q.y - p.y)), 999);
      if (near > bestD) {
        bestD = near;
        best = p;
      }
    }
    placed.push(best);
    return best;
  };
  return (
    <g>
      <circle cx="100" cy="104" r="93" fill="rgb(0 0 0 / 0.16)" />
      <circle cx="100" cy="100" r="94" fill="#dba659" />
      <circle cx="100" cy="100" r="94" fill="none" stroke="#b67a35" strokeWidth="3" />
      {Array.from({ length: 11 }, (_, i) => {
        const a = (i / 11) * Math.PI * 2 + rand();
        return <ellipse key={i} cx={r1(100 + Math.cos(a) * 87)} cy={r1(100 + Math.sin(a) * 87)} rx={r1(5 + rand() * 4)} ry="3" fill="#c48a44" opacity="0.55" transform={`rotate(${r1((a * 180) / Math.PI + 90)} ${r1(100 + Math.cos(a) * 87)} ${r1(100 + Math.sin(a) * 87)})`} />;
      })}
      <circle cx="100" cy="100" r="80" fill={sauce} />
      {Array.from({ length: 9 }, (_, i) => {
        const a = rand() * Math.PI * 2;
        const d = Math.sqrt(rand()) * 52;
        return <circle key={i} cx={r1(100 + Math.cos(a) * d)} cy={r1(100 + Math.sin(a) * d)} r={r1(17 + rand() * 12)} fill={cheese} opacity="0.86" />;
      })}
      <g transform="translate(100 100)">
        {list.flatMap((key) => {
          const t = toppings[key];
          const count = t.n === 1 ? 1 : Math.max(3, Math.round(t.n * thin));
          return Array.from({ length: count }, (_, i) => {
            const p = spot(t.reach ?? 66);
            return (
              <g key={`${key}${i}`} transform={`translate(${r1(p.x)} ${r1(p.y)}) rotate(${Math.round(rand() * 360)})`}>
                {t.draw(rand)}
              </g>
            );
          });
        })}
      </g>
    </g>
  );
}

/* ───────────────────────── everything else ───────────────────────── */

const Plate = ({ children, rim = "#fffaf0" }: { children: ReactNode; rim?: string }) => (
  <g>
    <circle cx="100" cy="105" r="90" fill="rgb(0 0 0 / 0.14)" />
    <circle cx="100" cy="100" r="92" fill={rim} />
    <circle cx="100" cy="100" r="92" fill="none" stroke="rgb(0 0 0 / 0.08)" strokeWidth="2" />
    <circle cx="100" cy="100" r="68" fill="rgb(0 0 0 / 0.045)" />
    {children}
  </g>
);

function Pasta({ seed }: { seed: string }) {
  const rand = rng(seed);
  const cream = rand() > 0.5;
  return (
    <Plate>
      {Array.from({ length: 13 }, (_, i) => {
        const rad = 12 + i * 4.2;
        const a = rand() * 360;
        return <circle key={i} cx={r1(100 + (rand() - 0.5) * 10)} cy={r1(100 + (rand() - 0.5) * 10)} r={r1(rad)} fill="none" stroke={i % 2 ? "#f2cf6b" : "#e9bf52"} strokeWidth="5" strokeDasharray={`${r1(rad * 3.4)} ${r1(rad * 1.2)}`} transform={`rotate(${r1(a)} 100 100)`} strokeLinecap="round" />;
      })}
      <path d="M72 96c6-16 30-22 46-12s16 26 2 34-36 6-44-4-6-12-4-18z" fill={cream ? "#f7ecd0" : "#c8402a"} opacity="0.92" />
      <g transform="translate(108 92) rotate(-24)">{toppings.basil.draw(rand)}</g>
      <g transform="translate(92 104) rotate(40) scale(0.8)">{toppings.basil.draw(rand)}</g>
      {Array.from({ length: 18 }, (_, i) => (
        <circle key={i} cx={r1(70 + rand() * 60)} cy={r1(74 + rand() * 54)} r="1.5" fill="#fff6dc" />
      ))}
    </Plate>
  );
}

function Salad({ seed }: { seed: string }) {
  const rand = rng(seed);
  const at = () => `translate(${r1(58 + rand() * 84)} ${r1(58 + rand() * 84)}) rotate(${Math.round(rand() * 360)})`;
  return (
    <Plate rim="#2e2a2b">
      <circle cx="100" cy="100" r="76" fill="#3a3536" />
      {Array.from({ length: 16 }, (_, i) => (
        <path key={i} d="M-22 2c6-14 18-18 30-10s14 14 8 22-18 8-28 4-12-10-10-16z" fill={["#6fae4a", "#4f9440", "#8cc35a", "#3f7f36"][i % 4]} transform={`${at()} scale(${r1(0.8 + rand() * 0.5)})`} />
      ))}
      {Array.from({ length: 5 }, (_, i) => (
        <g key={i} transform={at()}>
          {toppings.cherry.draw(rand)}
        </g>
      ))}
      {Array.from({ length: 5 }, (_, i) => (
        <g key={i} transform={at()}>
          {toppings.pickle.draw(rand)}
        </g>
      ))}
      {Array.from({ length: 5 }, (_, i) => (
        <rect key={i} x="-5" y="-5" width="10" height="10" rx="2" fill="#fffaf0" stroke="#e6dcc4" transform={at()} />
      ))}
      {Array.from({ length: 4 }, (_, i) => (
        <g key={i} transform={at()}>
          {toppings.onion.draw(rand)}
        </g>
      ))}
    </Plate>
  );
}

const Burger = () => (
  <g>
    <ellipse cx="100" cy="178" rx="74" ry="9" fill="rgb(0 0 0 / 0.16)" />
    <path d="M32 150h136c0 18-12 26-30 26H62c-18 0-30-8-30-26z" fill="#d48a3a" />
    <rect x="28" y="124" width="144" height="24" rx="12" fill="#6e3d24" />
    <path d="M30 122l14 16 14-16 14 16 14-16 14 16 14-16 14 16 14-16 14 16 14-16z" fill="#f6c63c" />
    <rect x="30" y="104" width="140" height="14" rx="7" fill="#de4a33" />
    <path d="M24 104c10-10 16 4 26-2s14-8 24-2 16 6 26 0 16-6 26 0 16 8 26 2 16 0 24 6c-16 8-164 8-178-4z" fill="#62a744" />
    <path d="M30 96c0-40 30-64 70-64s70 24 70 64z" fill="#de9a45" />
    <path d="M44 74c8-22 28-32 50-34" fill="none" stroke="#efb964" strokeWidth="6" strokeLinecap="round" />
    {[
      [70, 56],
      [98, 46],
      [126, 56],
      [84, 74],
      [116, 74],
      [146, 78],
      [56, 80],
    ].map(([x, y]) => (
      <ellipse key={`${x}${y}`} cx={x} cy={y} rx="4" ry="2.4" fill="#fff3d6" transform={`rotate(${(x * 7) % 60} ${x} ${y})`} />
    ))}
  </g>
);

const Pita = () => (
  <g>
    <ellipse cx="100" cy="176" rx="76" ry="9" fill="rgb(0 0 0 / 0.14)" />
    <path d="M30 70c20-8 120-8 140 0-4 60-30 100-70 104-40-4-66-44-70-104z" fill="#e8c48d" stroke="#c99d5e" strokeWidth="3" />
    <path d="M36 66c12-18 26 2 38-10s20-8 30 0 20-10 32 0 20-6 28 10c-30 8-98 8-128 0z" fill="#6fae4a" />
    <circle cx="62" cy="60" r="11" fill="#e4553b" />
    <circle cx="62" cy="60" r="6" fill="#f08a6f" />
    <circle cx="138" cy="58" r="10" fill="#93ad5c" stroke="#5f7d35" strokeWidth="1.5" />
    <path d="M84 50c6-8 22-8 28 0s2 14-8 14-24-4-20-14z" fill="#e6bd8d" stroke="#c4945f" strokeWidth="1.5" />
    <path d="M60 100c14 6 66 6 80 0M68 124c12 5 52 5 64 0" fill="none" stroke="#d3aa6c" strokeWidth="3" strokeLinecap="round" />
  </g>
);

const Fries = ({ nuggets = false }: { nuggets?: boolean }) => (
  <g>
    <ellipse cx="100" cy="180" rx="70" ry="8" fill="rgb(0 0 0 / 0.14)" />
    {[
      [62, -10],
      [76, 4],
      [90, -6],
      [104, 6],
      [118, -8],
      [132, 2],
      [84, 12],
      [112, -14],
      [126, 12],
    ].map(([x, rot], i) => (
      <rect key={x} x={x - 6} y={34 + (i % 3) * 8} width="12" height="96" rx="3" fill={i % 2 ? "#f7cf4f" : "#f2bd37"} stroke="#d99f1c" strokeWidth="1" transform={`rotate(${rot} ${x} 120)`} />
    ))}
    <path d="M48 96h104l-12 80H60z" fill="var(--c-wine)" />
    <path d="M48 96h104l-2 14H50z" fill="rgb(255 255 255 / 0.18)" />
    {nuggets && (
      <g fill="#d99a45" stroke="#b5762a" strokeWidth="2">
        <path d="M18 150c-2-14 14-22 26-16s14 20 4 26-28 4-30-10z" />
        <path d="M150 156c0-14 16-20 26-12s10 20 0 24-26 2-26-12z" />
      </g>
    )}
  </g>
);

const Cold = () => (
  <g>
    <ellipse cx="100" cy="182" rx="46" ry="7" fill="rgb(0 0 0 / 0.14)" />
    <path d="M62 34h76l-9 144H71z" fill="rgb(255 255 255 / 0.5)" stroke="rgb(0 0 0 / 0.16)" strokeWidth="3" strokeLinejoin="round" />
    <path d="M66 62h68l-7 112H73z" fill="#4a2318" />
    <rect x="80" y="72" width="22" height="22" rx="5" fill="rgb(255 255 255 / 0.4)" transform="rotate(-12 91 83)" />
    <rect x="100" y="98" width="20" height="20" rx="5" fill="rgb(255 255 255 / 0.32)" transform="rotate(18 110 108)" />
    <path d="M112 18l-14 150" stroke="var(--c-wine)" strokeWidth="6" strokeLinecap="round" />
    <circle cx="86" cy="130" r="3" fill="rgb(255 255 255 / 0.4)" />
    <circle cx="112" cy="146" r="2" fill="rgb(255 255 255 / 0.4)" />
  </g>
);

const Hot = () => (
  <g>
    <circle cx="100" cy="104" r="88" fill="rgb(0 0 0 / 0.14)" />
    <circle cx="100" cy="100" r="90" fill="#fffaf0" />
    <circle cx="100" cy="100" r="90" fill="none" stroke="rgb(0 0 0 / 0.08)" strokeWidth="2" />
    <path d="M150 78c26-4 34 40 0 44" fill="none" stroke="#f1e8d6" strokeWidth="12" strokeLinecap="round" />
    <circle cx="96" cy="100" r="56" fill="#f1e8d6" />
    <circle cx="96" cy="100" r="48" fill="#7a4a2b" />
    <path d="M96 66c-16 10-24 26-14 40 6 8 14 6 14 14 0-8 8-6 14-14 10-14 2-30-14-40z" fill="#f5e6cf" />
    <path d="M96 76v40M84 90c8 4 16 4 24 0M82 102c9 5 19 5 28 0" fill="none" stroke="#7a4a2b" strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

const Beer = () => (
  <g>
    <ellipse cx="96" cy="182" rx="52" ry="7" fill="rgb(0 0 0 / 0.14)" />
    <path d="M140 78c32 0 32 62 0 62" fill="none" stroke="rgb(255 255 255 / 0.6)" strokeWidth="12" />
    <path d="M52 52h88v118c0 6-4 8-8 8H60c-4 0-8-2-8-8z" fill="#f2a71b" stroke="rgb(0 0 0 / 0.14)" strokeWidth="3" />
    <path d="M70 76v84M96 76v84M122 76v84" stroke="rgb(255 255 255 / 0.3)" strokeWidth="6" strokeLinecap="round" />
    <path d="M46 56c-6-16 10-26 22-20 6-14 30-16 38-4 12-8 34 0 28 18 8 4 6 18-6 18H56c-12 0-16-8-10-12z" fill="#fffaf0" />
  </g>
);

const Wine = ({ spirit = false }: { spirit?: boolean }) =>
  spirit ? (
    <g>
      <ellipse cx="100" cy="176" rx="40" ry="6" fill="rgb(0 0 0 / 0.14)" />
      <path d="M66 60h68l-10 112H76z" fill="rgb(255 255 255 / 0.5)" stroke="rgb(0 0 0 / 0.16)" strokeWidth="3" strokeLinejoin="round" />
      <path d="M71 112h58l-5 56H76z" fill="var(--c-saffron)" opacity="0.85" />
    </g>
  ) : (
    <g>
      <ellipse cx="100" cy="184" rx="40" ry="6" fill="rgb(0 0 0 / 0.14)" />
      <path d="M58 22h84c4 50-10 84-42 84S54 72 58 22z" fill="rgb(255 255 255 / 0.5)" stroke="rgb(0 0 0 / 0.16)" strokeWidth="3" />
      <path d="M60 56h80c-2 30-16 48-40 48S62 86 60 56z" fill="var(--c-wine-deep)" />
      <path d="M100 106v62" stroke="rgb(0 0 0 / 0.2)" strokeWidth="6" />
      <path d="M68 178c8-10 56-10 64 0z" fill="rgb(255 255 255 / 0.55)" stroke="rgb(0 0 0 / 0.16)" strokeWidth="3" strokeLinejoin="round" />
    </g>
  );

const byCategory: Record<string, Art["kind"]> = { pizza: "pizza", makarony: "pasta", burgery: "burger", pitty: "pita", salatki: "salad", dzieci: "kids", zimne: "cold", gorace: "hot", piwo: "beer", wino: "wine", mocne: "spirit" };

type ArtItem = Pick<MenuItem, "id" | "art" | "categoryId">;

export function DishArt({ item, size, className = "" }: { item: ArtItem; size?: number; className?: string }) {
  const art: Art = item.art ?? { kind: byCategory[item.categoryId] ?? "pizza", base: "tomato", toppings: ["basil", "mozzarella"] };
  const body = {
    pizza: <Pizza art={art} seed={item.id} />,
    pasta: <Pasta seed={item.id} />,
    salad: <Salad seed={item.id} />,
    burger: <Burger />,
    pita: <Pita />,
    kids: <Fries nuggets />,
    fries: <Fries />,
    cold: <Cold />,
    hot: <Hot />,
    beer: <Beer />,
    wine: <Wine />,
    spirit: <Wine spirit />,
  }[art.kind];
  return (
    <svg viewBox="0 0 200 200" width={size} height={size} className={className} aria-hidden="true" focusable="false">
      {body}
    </svg>
  );
}

/**
 * A dish picture that never shows a broken image. In order: the real photograph (`view="auto"`),
 * the 3D picture, a pizza stacked from 3D layers (see lib/parts.ts), the vector drawing. Cut-outs (3D renders, cut-out photos) are shown whole; an
 * ordinary photograph is cropped to a round plate, so every dish sits on the page the same way.
 */
export function DishThumb({ item, size, className = "", eager = false, sizes, view = "auto" }: { item: ArtItem & Pick<MenuItem, "image" | "photo">; size?: number; className?: string; eager?: boolean; /** CSS width hint for the browser, e.g. "112px" for a thumbnail (default: about a third of the screen) */ sizes?: string; /** "render" skips the photograph */ view?: "auto" | "render" }) {
  const src = (view === "auto" && item.photo) || item.image;
  const [failed, setFailed] = useState<string | null>(null);
  const ref = useRef<HTMLImageElement>(null);
  // an image that failed before React attached its handlers never fires onError again
  useEffect(() => {
    const img = ref.current;
    if (img && src && img.complete && img.naturalWidth === 0) setFailed(src);
  }, [src]);
  const box = size ? { width: size, height: size } : undefined;
  if (!src || failed === src) {
    // no picture of its own: a pizza is stacked from the 3D layers of its sauce and toppings
    const stack = pizzaStack(item.art);
    return stack ? <PizzaStack files={stack} size={size} className={className} sizes={sizes} eager={eager} /> : <DishArt item={item} size={size} className={className} />;
  }
  // our own files go through the image optimizer (a 900 px render is not sent to an 80 px thumbnail);
  // anything else (an absolute URL from external storage) is used as it is
  const local = src.startsWith("/media/") || src.startsWith("/uploads/");
  const opt = local ? getImageProps({ src: render(src), alt: "", width: 900, height: 900, sizes: sizes ?? (size ? `${size}px` : "(max-width: 768px) 60vw, 480px") }).props : null;
  const plate = !isCutout(src);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={ref} src={opt?.src ?? src} srcSet={opt?.srcSet} sizes={opt?.sizes} alt="" width={size} height={size} loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} onError={() => setFailed(src)} style={{ ...box, objectFit: plate ? "cover" : "contain", borderRadius: plate ? "50%" : undefined }} className={className} />
  );
}

/**
 * A pizza put together in the browser: the plain base and one transparent picture per topping, all
 * rendered from the same camera, lying exactly on top of each other. `files` come from pizzaStack().
 */
export function PizzaStack({ files, size, className = "", sizes, eager = false }: { files: string[]; size?: number; className?: string; sizes?: string; eager?: boolean }) {
  const hint = sizes ?? (size ? `${size}px` : "(max-width: 768px) 60vw, 480px");
  return (
    <span aria-hidden className={`relative block aspect-square ${className}`} style={size ? { width: size, height: size } : undefined}>
      {files.map((file) => {
        const { props } = getImageProps({ src: partSrc(file), alt: "", width: 900, height: 900, sizes: hint });
        // eslint-disable-next-line @next/next/no-img-element
        return <img key={file} src={props.src} srcSet={props.srcSet} sizes={props.sizes} alt="" loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} className="absolute inset-0 h-full w-full object-contain" />;
      })}
    </span>
  );
}
