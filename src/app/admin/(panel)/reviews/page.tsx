import { db } from "@/lib/db";
import { reviewStats } from "@/lib/reviews";
import { Page, Stat } from "../ui";
import { AutoRefresh } from "../ui-client";
import { ReviewsBoard } from "./board";
import { ReviewRules } from "./rules";

export const metadata = { title: "Opinie" };

export default async function ReviewsAdmin() {
  const [reviews, settings] = await Promise.all([db.list("reviews"), db.settings()]);
  const pending = reviews.filter((r) => r.status === "pending").length;
  const published = reviews.filter((r) => r.status === "published");
  const stats = reviewStats(published);
  const { publishMinStars, googleMinStars } = settings.reviews;

  return (
    <Page title="Opinie" subtitle={`Oceny od ${publishMinStars}★ trafiają na stronę od razu. Niższe i te ze zdjęciem czekają tutaj na Twoją decyzję.`}>
      <AutoRefresh every={20000} />
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <Stat label="Do decyzji" value={pending} icon="bell" theme={pending ? "wine" : undefined} />
        <Stat label="Na stronie" value={published.length} icon="eye" />
        <Stat label="Średnia" value={stats.count ? stats.average.toLocaleString("pl-PL", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "—"} hint={stats.count ? undefined : "bez przykładów"} icon="star" />
      </div>
      <ReviewsBoard reviews={reviews} />
      <ReviewRules
        publishMinStars={publishMinStars}
        googleMinStars={googleMinStars}
        googleReviewUrl={settings.contact.googleReviewUrl}
        googleRating={settings.contact.googleRating ?? null}
        googleCount={settings.contact.googleCount ?? null}
      />
    </Page>
  );
}
