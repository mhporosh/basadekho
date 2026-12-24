import { HeartIcon, MapPinIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { areaText, date, num, taka } from "../lib/format";
import type { Listing } from "../lib/types";
import { LogoMark } from "./Logo";
import { Badge, Stars } from "./ui";

export function ListingCard({ listing: l, showStatus }: { listing: Listing; showStatus?: boolean }) {
  const { t } = useTranslation();
  return (
    <Link
      to={`/listings/${l.id}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-sand bg-white/80 transition hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="relative aspect-[4/3] bg-sand-light">
        {l.cover ? (
          <img src={l.cover} alt={l.title} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center opacity-40">
            <LogoMark className="h-16 w-16" />
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-lg bg-wood/85 px-2.5 py-1 text-sm font-bold text-cream">
          {taka(l.rent)}
          <span className="font-normal text-cream/80">/{t("listing.month")}</span>
        </span>
        {showStatus && (
          <span className="absolute right-3 top-3 flex rounded-full bg-white">
            <Badge status={l.status} group="listing_status" />
          </span>
        )}
        {l.is_saved && !showStatus && <HeartIcon className="absolute right-3 top-3 h-6 w-6 text-door drop-shadow" fill="currentColor" />}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <h3 className="line-clamp-2 font-semibold leading-snug group-hover:text-door">{l.title}</h3>
        <p className="text-sm text-wood-soft"><MapPinIcon className="ico" /> {areaText(l.building.area_path, 3)}</p>
        <p className="text-sm">
          {t("listing.beds", { n: num(l.flat.bedrooms) })} · {t("listing.baths", { n: num(l.flat.bathrooms) })}
          {l.flat.size_sqft ? ` · ${num(l.flat.size_sqft)} ${t("listing.sqft")}` : ""}
        </p>
        <div className="mt-auto flex items-center justify-between pt-2 text-sm">
          <span className="rounded-full bg-sand-light px-2 py-0.5">{t(`choices.tenant_type.${l.tenant_type}`)}</span>
          {l.review_count > 0 ? (
            <span className="flex items-center gap-1">
              <Stars value={l.avg_rating ?? 0} size="sm" /> ({num(l.review_count)})
            </span>
          ) : (
            <span className="text-wood-soft">{t("listing.from", { date: date(l.available_from) })}</span>
          )}
        </div>
      </div>
    </Link>
  );
}
