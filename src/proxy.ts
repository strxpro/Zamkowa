import { NextResponse, type NextRequest } from "next/server";
import { isLocale, localeFromCountry, pickLocale } from "@/lib/i18n";

/** Paths that are not localized: the panel and the app-like pages opened from links, QR codes and NFC tags. */
const APP = new Set(["admin", "track", "pay", "driver", "screen", "t", "r"]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const first = pathname.split("/")[1];

  // Admin: cheap presence check here, the real signature check happens on the server.
  if (first === "admin") {
    if (pathname !== "/admin/login" && !request.cookies.get("zk_admin")) return NextResponse.redirect(new URL("/admin/login", request.url));
    return NextResponse.next();
  }
  if (APP.has(first)) return NextResponse.next();
  if (isLocale(first)) {
    // the first page of a visit plays the intro (see components/site/preloader.tsx). A session cookie
    // remembers that this browser has seen it; the layout is told through a request header, because
    // a cookie set here already counts as present for the page being rendered.
    if (request.cookies.get("zk_in")) return NextResponse.next();
    const headers = new Headers(request.headers);
    headers.set("x-zk-intro", "1");
    const res = NextResponse.next({ request: { headers } });
    res.cookies.set("zk_in", "1", { path: "/", sameSite: "lax" });
    return res;
  }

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
