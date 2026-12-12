import type { ReactNode } from "react";

/**
 * The floating bar that holds a step's main action, always within thumb reach.
 * `above` floats over it (a short answer to a tap that must be seen wherever the page is scrolled).
 */
export function Bar({ children, above }: { children: ReactNode; above?: ReactNode }) {
  return (
    <div className="sticky bottom-[calc(var(--dock-h)+env(safe-area-inset-bottom,0px)+0.75rem)] z-20 mt-7">
      {above}
      <div className="glass rounded-[2rem] p-2">{children}</div>
    </div>
  );
}
