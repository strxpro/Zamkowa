import { Logo } from "./logo";

/**
 * The intro: the logo is lettered on bare plaster and a course of seven bricks is laid under it.
 * Then the plaster rolls up into the lintel of the header and the logo, shrinking, flies onto the
 * lintel's plate: it lands exactly where the header's own logo is (same box, same centre), so the
 * page simply goes on with it. It shows only while <html> carries `data-intro`: the layout sets it
 * for the first page of a visit (proxy.ts tells it which one that is) and SmoothScroll clears it
 * when the intro is over. It is one CSS timeline (globals.css `.preloader`), so it never waits for
 * scripts.
 */
export function Preloader() {
  return (
    <>
      <div aria-hidden className="preloader">
        <div className="preloader-course">
          {Array.from({ length: 7 }, (_, i) => (
            <i key={i} style={{ "--i": i } as React.CSSProperties} />
          ))}
        </div>
      </div>
      <div aria-hidden className="preloader-logo">
        <Logo tone="brand" className="h-full w-auto" />
      </div>
    </>
  );
}
