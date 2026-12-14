import { appLocale } from "@/lib/app-locale";
import { db } from "@/lib/db";
import { getDict } from "@/lib/dict";
import { LostLink } from "./lost-link";

/** A wrong or expired secret link: see LostLink. */
export default async function AppNotFound() {
  const [locale, settings] = await Promise.all([appLocale(), db.settings()]);
  return <LostLink d={getDict(locale, settings.texts)} locale={locale} phone={settings.contact.phone} />;
}
