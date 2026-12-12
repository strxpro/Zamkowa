import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { Shell } from "./shell";

export const dynamic = "force-dynamic";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  if (!(await isAdmin())) redirect("/admin/login");
  return <Shell>{children}</Shell>;
}
