import type { MetadataRoute } from "next";
import { abs } from "@/lib/site";

/** Private pages (panel, links with a secret in the URL, API) stay out of search engines. */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api", "/track", "/driver", "/r/", "/t/", "/screen", "/uploads"] }], sitemap: abs("/sitemap.xml") };
}
