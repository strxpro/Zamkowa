import { Page } from "../ui";

/** Skeleton shown while the menu loads: the same shapes as the real list, no spinner. */
export default function MenuLoading() {
  return (
    <Page title="Menu" subtitle={<span className="skeleton inline-block h-5 w-56 align-middle" />}>
      <div>
        <div className="skeleton h-12 w-full !rounded-full" />
        <div className="mt-2 flex gap-2 overflow-hidden">
          {[88, 72, 104, 84, 96].map((w, i) => (
            <div key={i} className="skeleton h-11 shrink-0 !rounded-full" style={{ width: w }} />
          ))}
        </div>
      </div>
      {[0, 1].map((card) => (
        <div key={card} className="rounded-[1.75rem] bg-card p-4 shadow-[0_1px_0_var(--line)] sm:p-6">
          <div className="skeleton h-7 w-36" />
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex items-center gap-3 border-b border-line py-3 last:border-0">
              <div className="skeleton size-14 shrink-0 !rounded-2xl" />
              <div className="min-w-0 flex-1">
                <div className="skeleton h-5 w-2/3" />
                <div className="skeleton mt-2 h-4 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      ))}
    </Page>
  );
}
