import { Logo } from "./logo";

/**
 * The intro: the logo is lettered on bare plaster, a course of seven bricks is laid under it, and
 * the whole wall lifts off the page, battlements last. It shows only while <html> carries
 * `data-intro`: the layout sets it for the first page of a visit (proxy.ts tells it which one
 * that is) and SmoothScroll clears it when the intro is over. It is one CSS timeline
 * (globals.css `.preloader`), so it never waits for scripts.
 */
export function Preloader() {
  return (
    <div aria-hidden className="preloader">
      <div className="preloader-mark">
        <Logo tone="brand" className="h-[4.6rem] w-auto lg:h-[5.6rem]" />
        <div className="preloader-course">
          {Array.from({ length: 7 }, (_, i) => (
            <i key={i} style={{ "--i": i } as React.CSSProperties} />
          ))}
        </div>
      </div>
    </div>
  );
}
