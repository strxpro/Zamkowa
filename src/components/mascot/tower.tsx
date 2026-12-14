"use client";
import { useId } from "react";

/**
 * Baszta, the mascot: a small brick tower of the restaurant's castle. This file is only the
 * drawing. Everything it can do is chosen by five inputs, the way a Rive state machine would be
 * driven, so a `.riv` file made in the Rive editor can take its place later without touching the
 * behaviour in mascot.tsx / footer-pet.tsx:
 *   mood    the face: eyes, brows, mouth, cheeks (and stars or a "z" for dizzy / sleepy)
 *   pose    where the arms are
 *   look    where the pupils look
 *   facing  "back" hides the face and shows the arrow slit (it turns its back when offended)
 *   walk    the feet step and the body bobs
 * The parts move with CSS (mascot.css): transform and opacity only, loops off for reduced motion
 * and for weak devices (html[data-lite]). Colours come from the site's palette there, never from here.
 */
export type Mood = "idle" | "talk" | "happy" | "hurt" | "dizzy" | "offended" | "sleepy";
export type Pose = "rest" | "wave" | "point-l" | "point-r" | "up" | "cross" | "sign" | "sign-wave";
export type Look = "ahead" | "left" | "right" | "up";

export function Tower({ mood = "idle", pose = "rest", look = "ahead", facing = "front", walk = false, className = "" }: { mood?: Mood; pose?: Pose; look?: Look; facing?: "front" | "back"; walk?: boolean; className?: string }) {
  const id = useId().replace(/:/g, "");
  const bricks = `tw-b-${id}`;
  const body = `tw-c-${id}`;
  return (
    <svg viewBox="0 0 120 168" className={`tw ${className}`} data-mood={mood} data-pose={pose} data-look={look} data-facing={facing} data-walk={walk ? "" : undefined} aria-hidden focusable="false">
      <defs>
        {/* courses of brick, half a brick offset every other course */}
        <pattern id={bricks} patternUnits="userSpaceOnUse" width="24" height="12">
          <path className="tw-mortar" d="M0 .5H24M0 6.5H24M6 .5V6.5M18 6.5V12.5" />
        </pattern>
        <clipPath id={body}>
          <rect x="26" y="52" width="68" height="102" rx="9" />
        </clipPath>
      </defs>

      {/* the light comes from the upper left: the shadow lies down and to the right */}
      <ellipse className="tw-shadow" cx="68" cy="161" rx="42" ry="5.5" />

      <g className="tw-bob">
        <g className="tw-feet">
          <rect className="tw-foot tw-foot-l" x="37" y="148" width="19" height="12" rx="6" />
          <rect className="tw-foot tw-foot-r" x="64" y="148" width="19" height="12" rx="6" />
        </g>

        {/* the tower */}
        <rect className="tw-brick" x="26" y="52" width="68" height="102" rx="9" />
        <rect x="26" y="52" width="68" height="102" rx="9" fill={`url(#${bricks})`} />
        <g clipPath={`url(#${body})`}>
          <rect className="tw-lit" x="26" y="52" width="7" height="102" />
          <rect className="tw-shade" x="80" y="52" width="14" height="102" />
          <rect className="tw-shade" x="26" y="56" width="68" height="4" />
        </g>

        {/* merlons with plaster caps, on a plaster corbel band */}
        <g className="tw-crown">
          {[20, 50, 80].map((x) => (
            <g key={x}>
              <rect className="tw-brick" x={x} y="25" width="20" height="22" rx="3" />
              <rect x={x} y="25" width="20" height="22" rx="3" fill={`url(#${bricks})`} />
              <rect className="tw-shade" x={x + 14} y="25" width="6" height="22" />
              <rect className="tw-plaster" x={x - 1.5} y="21" width="23" height="6" rx="3" />
            </g>
          ))}
          <rect className="tw-plaster" x="19" y="44" width="82" height="11" rx="3.5" />
          <rect className="tw-shade" x="19" y="51.5" width="82" height="3.5" rx="1.5" />
        </g>

        {/* the door; the back has an arrow slit instead of a face */}
        <g className="tw-front">
          <path className="tw-dark" d="M51 154V138a9 9 0 0 1 18 0v16Z" />
          <path className="tw-door" d="M53 154V138.5a7 7 0 0 1 14 0V154Z" />
          <path className="tw-plank" d="M60 132v22" />
          <circle className="tw-dark" cx="63.6" cy="145" r="1.3" />
        </g>
        <g className="tw-back">
          <rect className="tw-dark" x="57" y="78" width="6" height="30" rx="3" />
          <rect className="tw-dark" x="52" y="89" width="16" height="5" rx="2.5" />
        </g>

        {/* the face */}
        <g className="tw-face">
          <ellipse className="tw-cheek" cx="37" cy="104" rx="6" ry="3.6" />
          <ellipse className="tw-cheek" cx="83" cy="104" rx="6" ry="3.6" />

          {[48, 72].map((cx, i) => (
            <g key={cx} className={`tw-eye tw-eye-${i ? "r" : "l"}`} transform={`translate(${cx} 87)`}>
              {/* open: white, pupil, a glint up and left; the lid comes down for "offended" */}
              <g className="tw-open">
                <ellipse className="tw-white" rx="10.5" ry="12" />
                <g className="tw-pupil">
                  <circle className="tw-ink" r="5.4" />
                  <circle className="tw-glint" cx="-1.9" cy="-2.1" r="1.7" />
                </g>
                <path className="tw-lid" d="M-10.4-1.5A10.5 12 0 0 1 10.4-1.5Z" />
                <path className="tw-lid tw-stroke tw-thin" d="M-10.4-1.5H10.4" />
              </g>
              <path className="tw-happy tw-stroke" d="M-7 3q7-10 14 0" />
              <path className="tw-shut tw-stroke" d="M-7.5-1q7.5 7 15 0" />
              <path className="tw-squeeze tw-stroke" d={i ? "M5-5-5 0l10 5" : "M-5-5 5 0-5 5"} />
              <path className="tw-spiral tw-stroke tw-thin" d="M0 0a2 2 0 0 1 3 2.6a4.5 4.5 0 0 1-7 .4a6.5 6.5 0 0 1 1.4-8.4a8 8 0 0 1 10.6 2.2" />
            </g>
          ))}

          <g className="tw-brows">
            <path className="tw-brow tw-brow-l tw-stroke" d="M38 70.5q10-4.5 19 0" />
            <path className="tw-brow tw-brow-r tw-stroke" d="M63 70.5q9-4.5 19 0" />
          </g>

          <g className="tw-mouths" transform="translate(60 112)">
            <path className="tw-m tw-m-smile tw-stroke" d="M-7-1q7 7 14 0" />
            <path className="tw-m tw-m-talk tw-dark" d="M-7.5-3h15v2a7.5 7.5 0 0 1-15 0Z" />
            <path className="tw-m tw-m-grin tw-dark" d="M-10-4h20v1a10 10 0 0 1-20 0Z" />
            <path className="tw-m tw-m-grin tw-tongue" d="M-5 3.2a5 3.2 0 0 1 10 0a6 6 0 0 1-10 0Z" />
            <path className="tw-m tw-m-ouch tw-stroke" d="M-9 1l3-3 3 3 3-3 3 3 3-3 3 3" />
            <ellipse className="tw-m tw-m-o tw-dark" rx="3.6" ry="4.4" />
            <path className="tw-m tw-m-flat tw-stroke" d="M-7 1.5q7-4.5 14 0" />
          </g>

          {/* dizzy: three stars circle the crown; sleepy: a "z" floats up */}
          <g className="tw-stars" transform="translate(60 18)">
            <g className="tw-orbit">
              <circle className="tw-pivot" r="38" />
              {[0, 120, 240].map((a) => (
                <path key={a} className="tw-star" transform={`rotate(${a}) translate(30 0) rotate(${-a})`} d="M0-6l1.8 3.9 4.2.5-3.1 2.9.8 4.2L0 3.4l-3.7 2.1.8-4.2-3.1-2.9 4.2-.5Z" />
              ))}
            </g>
          </g>
          <path className="tw-z tw-stroke tw-thin" d="M96 30h8l-8 9h8" />
        </g>

        {/* the arms, drawn over the body; each turns around its shoulder (the clear circle centres the box there) */}
        <g transform="translate(30 104)">
          <g className="tw-arm tw-arm-l">
            <circle className="tw-pivot" r="40" />
            <path className="tw-limb" d="M0 0v29" />
            <circle className="tw-hand" cy="31" r="5.8" />
          </g>
        </g>
        <g transform="translate(90 104)">
          <g className="tw-arm tw-arm-r">
            <circle className="tw-pivot" r="40" />
            <path className="tw-limb" d="M0 0v29" />
            <circle className="tw-hand" cy="31" r="5.8" />
          </g>
        </g>
      </g>
    </svg>
  );
}

/** a five-point star of the hit burst, drawn (no emoji) */
export function Star({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="-7 -7 14 14" className={className} aria-hidden focusable="false">
      <path d="M0-6l1.8 3.9 4.2.5-3.1 2.9.8 4.2L0 3.4l-3.7 2.1.8-4.2-3.1-2.9 4.2-.5Z" />
    </svg>
  );
}
