import type { IconName } from "@/components/ui/icon";

export type BadgeKey = "orders" | "reservations" | "reviews" | "mails";
export type NavItem = { href: string; label: string; icon: IconName; /** shown in the phone's bottom bar */ tab?: boolean; badge?: BadgeKey };

/** Every section of the panel. Phone: the `tab` items sit in the bottom bar, the rest under "Więcej". */
export const nav: NavItem[] = [
  { href: "/admin", label: "Pulpit", icon: "home", tab: true },
  { href: "/admin/orders", label: "Zamówienia", icon: "bag", tab: true, badge: "orders" },
  { href: "/admin/reservations", label: "Rezerwacje", icon: "calendar", tab: true, badge: "reservations" },
  { href: "/admin/menu", label: "Menu", icon: "utensils", tab: true },
  { href: "/admin/floor", label: "Sala", icon: "table" },
  { href: "/admin/reviews", label: "Opinie", icon: "star", badge: "reviews" },
  { href: "/admin/tips", label: "Napiwki", icon: "wallet" },
  { href: "/admin/mail", label: "Poczta", icon: "mail", badge: "mails" },
  { href: "/admin/drivers", label: "Kierowcy", icon: "scooter" },
  { href: "/admin/integrations", label: "Integracje", icon: "plug" },
  { href: "/admin/settings", label: "Ustawienia", icon: "settings" },
  { href: "/admin/connect", label: "Połączenia", icon: "sparkle" },
];
