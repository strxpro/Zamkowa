import { notFound } from "next/navigation";

/** Any unknown address under a language prefix lands on the site's own 404 (with header and footer). */
export default function Rest() {
  notFound();
}
