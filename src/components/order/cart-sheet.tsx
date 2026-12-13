"use client";
/**
 * The basket, one tap away on every public page: a bottom sheet on a phone, a dialog on a wide
 * screen. Mounted once in the site layout; the dock, the header and the ordering page's own bar
 * open it with useCartUi().show().
 *
 * BasketContent is what the sheet holds, top to bottom: the lines (picture, name, size, price,
 * − / +, note), "clear", the sums, the suggestions. The ordering page shows the same thing in its
 * column on wide screens. With an empty basket: a sign, one sentence, a way to the menu.
 */
import { MotionConfig } from "motion/react";
import Link from "next/link";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";
import { Mark } from "@/components/ui/mark";
import { Sheet } from "@/components/ui/sheet";
import { CartLines, Sums, Totals } from "./basket";
import { useCart } from "./cart";
import { useCartUi } from "./cart-ui";
import { Suggestions } from "./suggestions";

export function BasketContent({ column = false }: { /** the ordering page's column: the menu is right beside it, so no button leads there */ column?: boolean }) {
  const { d, href } = useI18n();
  const b = d.order.basket;
  const cart = useCart();
  const ui = useCartUi();
  const { view, pending, local } = ui;

  // the saved basket has not been read yet: neither "empty" nor lines can be claimed
  if (!cart.ready)
    return (
      <div aria-hidden className="flex flex-col gap-3 py-3.5">
        <span className="skeleton h-14 w-full" />
        <span className="skeleton h-14 w-full" />
      </div>
    );

  if (!cart.lines.length)
    return (
      <div className="grid place-items-center px-2 py-7 text-center">
        <div className="w-24">
          <Mark mood="idle" />
        </div>
        <p className="lead mt-4 max-w-[26ch] text-balance">{b.emptyText}</p>
        {!column &&
          (local ? (
            <button
              type="button"
              onClick={() => {
                ui.hide();
                local.toMenu();
              }}
              className="btn mt-5"
            >
              {d.common.cta.menu}
            </button>
          ) : (
            <Link href={href("/menu")} onClick={ui.hide} className="btn mt-5">
              {d.common.cta.menu}
            </Link>
          ))}
      </div>
    );

  if (ui.failed)
    return (
      <div className="grid place-items-center px-2 py-7 text-center" role="alert">
        <div className="w-24">
          <Mark mood="oops" />
        </div>
        <p className="lead mt-4 max-w-[26ch] text-balance">{b.loadFail}</p>
        <button type="button" onClick={ui.retry} className="btn btn-soft mt-5">
          <Icon name="refresh" size={18} /> {d.common.cta.tryAgain}
        </button>
      </div>
    );

  return (
    <MotionConfig reducedMotion="user">
      <CartLines view={view} pending={pending} />
      <button type="button" onClick={cart.clear} className="-ml-1 mt-1.5 inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 font-semibold text-muted transition-colors hover:text-fg">
        <Icon name="trash" size={16} /> {b.clear}
      </button>
      <div className="mt-3 border-t border-line pt-4">{local ? <Totals quote={local.quote} type={local.type} located={local.located} /> : <Sums view={view} busy={pending.length > 0} />}</div>
      {!local?.locked && <Suggestions items={view.suggestions} className="mt-7" />}
    </MotionConfig>
  );
}

export function CartSheet() {
  const { d, money, href } = useI18n();
  const b = d.order.basket;
  const ui = useCartUi();
  const { view, pending, local } = ui;
  const payable = !ui.failed && (view.lines.length > 0 || pending.length > 0);
  const words = (amount: number | null) => (
    <>
      {b.toCheckout}
      <span aria-hidden className="opacity-60">
        ·
      </span>
      {amount === null ? <span className="skeleton h-5 w-14" /> : <span className="tnum">{money(amount)}</span>}
    </>
  );

  return (
    <Sheet
      open={ui.open}
      onClose={ui.hide}
      title={b.title}
      footer={
        !payable ? undefined : local ? (
          <button
            type="button"
            onClick={() => {
              ui.hide();
              local.toCheckout();
            }}
            className="btn btn-lg btn-block"
          >
            {words(local.quote.total)}
          </button>
        ) : (
          // the dishes and their packaging: the same number the ordering page starts its bill with
          <Link href={`${href("/zamow")}#kasa`} onClick={ui.hide} className="btn btn-lg btn-block">
            {words(pending.length ? null : view.subtotal + view.packagingFee)}
          </Link>
        )
      }
    >
      <BasketContent />
    </Sheet>
  );
}
