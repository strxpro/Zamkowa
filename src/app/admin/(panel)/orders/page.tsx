import Link from "next/link";
import { adminBoard } from "@/lib/orders";
import { Icon } from "@/components/ui/icon";
import { Callout, Page } from "../ui";
import { OrdersBoard } from "./board";

export const metadata = { title: "Zamówienia" };

export default async function OrdersAdmin() {
  const board = await adminBoard();
  return (
    <Page
      title="Zamówienia"
      subtitle="Nowe wpadają same. Jedno dotknięcie i gość widzi zmianę na swojej stronie śledzenia."
      actions={
        <Link href="/admin/drivers" className="btn btn-soft btn-sm">
          <Icon name="scooter" size={16} /> Kierowcy
        </Link>
      }
    >
      {board.onlinePayments === "demo" && (
        <Callout tone="info" icon="card">
          Płatności online działają w <b>trybie demo</b> — gość przechodzi przez próbny ekran karty i nic nie jest pobierane. Prawdziwe płatności włączy klucz <code>STRIPE_SECRET_KEY</code>.
        </Callout>
      )}
      <OrdersBoard initial={board} />
    </Page>
  );
}
