import { Dashboard } from "./dashboard";
import { loadDashboard, pickableDishes } from "./dashboard-data";

export const metadata = { title: "Pulpit" };

/** /admin — Pulpit. The first paint comes from the server; the client keeps it fresh (GET /api/admin/dashboard). */
export default async function DashboardPage() {
  const [initial, pickable] = await Promise.all([loadDashboard({ full: true }), pickableDishes()]);
  return <Dashboard initial={initial} dishes={pickable.dishes} categories={pickable.categories} />;
}
