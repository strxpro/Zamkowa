import { headers } from "next/headers";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { adminBoard } from "@/lib/orders";
import { SITE_URL } from "@/lib/site";
import { Page } from "../ui";
import { DriversManager, type DriverCard } from "./manager";

export const metadata = { title: "Kierowcy" };

/** Links must open on the driver's phone: use the configured site address, else the address this panel was opened at. */
async function origin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return SITE_URL;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return host ? `${h.get("x-forwarded-proto") ?? "http"}://${host}` : SITE_URL;
}

export default async function DriversAdmin() {
  const [drivers, board, base] = await Promise.all([db.list("drivers"), adminBoard(), origin()]);
  const cards: DriverCard[] = await Promise.all(
    [...drivers]
      .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, "pl"))
      .map(async (d) => {
        const link = `${base}/driver/${d.token}`;
        return { id: d.id, name: d.name, phone: d.phone, vehicle: d.vehicle, active: d.active, link, qr: await QRCode.toDataURL(link, { margin: 1, width: 560, errorCorrectionLevel: "M" }) };
      }),
  );
  return (
    <Page title="Kierowcy" subtitle="Każdy kierowca ma swój link do aplikacji w telefonie. Bez haseł i instalowania." back={{ href: "/admin/orders", label: "Zamówienia" }}>
      <DriversManager drivers={cards} initial={board} />
    </Page>
  );
}
