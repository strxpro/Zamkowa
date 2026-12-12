import { NextResponse, type NextRequest } from "next/server";
import { isLocale, localeFromCountry, pickLocale } from "@/lib/i18n";

/** Paths that are not localized: the panel and the app-like pages opened from links, QR codes and NFC tags. */
const APP = new Set(["admin", "track", "driver", "screen", "t", "r"]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const first = pathname.split("/")[1];

  // Admin: cheap presence check here, the real signature check happens on the server.
  if (first === "admin") {
    if (pathname !== "/admin/login" && !request.cookies.get("zk_admin")) return NextResponse.redirect(new URL("/admin/login", request.url));
    return NextResponse.next();
  }
  if (APP.has(first) || isLocale(first)) return NextResponse.next();

  // 1) a language picked by hand earlier, 2) the device's language, 3) the country from the hosting edge, 4) Polish
  const saved = request.cookies.get("zk_lang")?.value;
  const country = request.headers.get("x-vercel-ip-country") ?? request.headers.get("cf-ipcountry");
  const locale = isLocale(saved) ? saved : (pickLocale(request.headers.get("accept-language"), null) ?? localeFromCountry(country) ?? "pl");
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api|_next|media|uploads|favicon|icon|apple-icon|opengraph-image|robots.txt|sitemap.xml|.*\\..*).*)"],
};
