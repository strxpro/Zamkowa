"use client";
import Link from "next/link";
import { useI18n } from "@/components/i18n";
import { Mark } from "@/components/ui/mark";
import { Icon } from "@/components/ui/icon";

export default function NotFound() {
  const { d, href } = useI18n();
  return (
    <section data-theme="cream" className="section page-top grid min-h-[92svh] place-items-center overflow-hidden">
      <div className="wrap-narrow flex flex-col items-center text-center">
        <p className="display tnum text-[clamp(7rem,38vw,20rem)] leading-[0.8] text-accent" aria-hidden>
          4
          {/* the zero: a ring as tall as the figures. `overflow-hidden` puts its baseline on its bottom edge. */}
          <span className="mx-[0.03em] inline-block w-[0.68em] overflow-hidden align-baseline">
            <Mark mood="oops" className="!max-w-none !border-[0.05em] !border-accent" />
          </span>
          4
        </p>
        <h1 className="display t-2 mt-8">{d.common.lost.title}</h1>
        <p className="lead mt-4 max-w-[30ch] text-balance text-muted">{d.common.lost.lead}</p>
        <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <Link href={href("/")} className="btn btn-lg">
            {d.common.lost.home}
          </Link>
          <Link href={href("/menu")} className="btn btn-lg btn-ghost">
            {d.common.cta.menu}
            <Icon name="arrow" size={20} />
          </Link>
        </div>
      </div>
    </section>
  );
}
