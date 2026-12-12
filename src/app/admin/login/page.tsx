import { redirect } from "next/navigation";
import { isAdmin, usingDemoPassword } from "@/lib/auth";
import { LoginForm } from "./form";

export const metadata = { title: "Logowanie" };

export default async function LoginPage() {
  if (await isAdmin()) redirect("/admin");
  return (
    <main data-theme="wine" className="grid min-h-dvh place-items-center bg-bg p-5 text-fg">
      <LoginForm demo={usingDemoPassword()} />
    </main>
  );
}
