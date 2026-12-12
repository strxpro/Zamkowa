import { Page } from "../ui";

/** Skeleton of the settings list: seven rows shaped like the real cards. */
export default function SettingsLoading() {
  return (
    <Page title="Ustawienia" subtitle={<span className="skeleton inline-block h-5 w-64 max-w-full align-middle" />}>
      <div className="lg:grid lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        <div className="hidden flex-col gap-2 lg:flex">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="skeleton h-9 !rounded-2xl" />
          ))}
        </div>
        <div className="flex flex-col gap-3 lg:gap-4">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex min-h-[4.5rem] items-center gap-3 rounded-[1.75rem] bg-card p-4 shadow-[0_1px_0_var(--line)] sm:px-6">
              <div className="skeleton size-11 shrink-0 !rounded-2xl" />
              <div className="min-w-0 flex-1">
                <div className="skeleton h-6 w-44 max-w-full" />
                <div className="skeleton mt-2 h-4 w-3/4" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </Page>
  );
}
