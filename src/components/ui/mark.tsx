import { Icon, type IconName } from "./icon";

export type Mood = "idle" | "happy" | "shy" | "oops" | "wave" | "sleep" | "dizzy";

const ICON: Record<Mood, IconName> = { idle: "utensils", happy: "check", shy: "search", oops: "alert", wave: "heart", sleep: "clock", dizzy: "refresh" };

/**
 * The quiet sign for a state of the screen (empty, done, closed, went wrong): one icon in a ring.
 * `happy` is the only filled one, so a success reads at a glance. It takes the width of its box
 * up to 4.5rem; pass a size class to change that.
 */
export function Mark({ mood = "idle", className = "" }: { mood?: Mood; className?: string }) {
  const done = mood === "happy";
  return (
    <span aria-hidden data-mood={mood} className={`mark mx-auto grid aspect-square w-full max-w-[4.5rem] place-items-center rounded-full ${done ? "bg-accent text-on-accent" : "border border-line text-accent"} ${className}`}>
      <Icon name={ICON[mood]} size={30} strokeWidth={done ? 2.2 : 1.6} className="h-[42%] w-[42%]" />
    </span>
  );
}
