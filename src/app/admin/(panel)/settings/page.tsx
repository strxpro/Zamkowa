import { usingDemoPassword } from "@/lib/auth";
import { db, usingSupabase } from "@/lib/db";
import { aiKeyed } from "../translate";
import { demoCounts } from "./demo-ops";
import { SettingsView } from "./view";

export const metadata = { title: "Ustawienia" };

/** /admin/settings — contact, hours, delivery, payments, site texts, demo data, account. */
export default async function SettingsPage() {
  const [settings, counts] = await Promise.all([db.settings(), demoCounts()]);
  return (
    <SettingsView
      settings={settings}
      counts={counts}
      stripe={Boolean(process.env.STRIPE_SECRET_KEY)}
      keyed={aiKeyed()}
      demoPassword={usingDemoPassword()}
      storage={usingSupabase ? "supabase" : "file"}
    />
  );
}
