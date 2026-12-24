import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, HeartIcon, LockIcon, MapPinIcon, MessageCircleIcon, PhoneIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";

import { LogoMark } from "../components/Logo";
import { ReportButton } from "../components/ReportButton";
import { Alert, Badge, Button, Card, Feature, Field, Input, Loading, Modal, Stars, Textarea, useToast } from "../components/ui";
import { api, errorText } from "../lib/api";
import { useAuth } from "../lib/auth";
import { areaText, date, num, taka, today } from "../lib/format";
import type { Conversation, ListingDetail } from "../lib/types";

export function ListingDetailPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { user: me } = useAuth(); // null for logged-out visitors
  const here = useLocation();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const [img, setImg] = useState(0);
  const [asking, setAsking] = useState(false);

  const { data: l, isLoading, error } = useQuery({
    queryKey: ["listing", id],
    queryFn: () => api<ListingDetail>(`/listings/${id}/`),
  });

  const save = useMutation({
    mutationFn: () => api<{ is_saved: boolean }>(`/listings/${id}/save/`, { method: l?.is_saved ? "DELETE" : "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["listing", id] }).then(() => qc.invalidateQueries({ queryKey: ["listings"] })),
  });

  const chat = useMutation({
    mutationFn: () => api<Conversation>("/conversations/", { body: { listing: Number(id) } }),
    onSuccess: (c) => nav(`/chat/${c.id}`),
    onError: (e) => toast(errorText(e), "bad"),
  });

  if (isLoading) return <Loading />;
  if (error || !l) return <Alert>{t("listing.not_found")}</Alert>;

  const images = l.images;
  const current = images[img];
  const canAct = !l.is_owner && !!me?.is_tenant;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <div className="min-w-0">
        {/* Gallery: each photo carries its caption (বেডরুম, রান্নাঘর...). */}
        <div className="overflow-hidden rounded-2xl border border-sand bg-sand-light">
          <div className="relative aspect-[16/10]">
            {current ? (
              <img src={current.image} alt={current.caption} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center opacity-40">
                <LogoMark className="h-24 w-24" />
              </div>
            )}
            {current?.caption && (
              <span className="absolute bottom-3 left-3 rounded-lg bg-wood/80 px-3 py-1 text-sm text-cream">{current.caption}</span>
            )}
          </div>
          {images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto p-2">
              {images.map((im, i) => (
                <button
                  key={im.id}
                  onClick={() => setImg(i)}
                  className={`relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 ${i === img ? "border-door" : "border-transparent opacity-75"}`}
                >
                  <img src={im.image} alt={im.caption} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold leading-snug md:text-3xl">{l.title}</h1>
            <p className="mt-1 text-wood-soft">
              <MapPinIcon className="ico" /> {l.building.address}, {areaText(l.building.area_path, 4)}
            </p>
          </div>
          {l.status !== "active" && <Badge status={l.status} group="listing_status" />}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            [t("listing.rent"), taka(l.rent)],
            [t("listing.advance"), taka(l.advance)],
            [t("listing.available_from"), date(l.available_from)],
            [t("listing.for"), t(`choices.tenant_type.${l.tenant_type}`)],
          ].map(([k, v]) => (
            <Card key={k} className="p-3">
              <p className="text-xs text-wood-soft">{k}</p>
              <p className="font-semibold">{v}</p>
            </Card>
          ))}
        </div>

        <h2 className="mb-3 mt-8 text-lg font-bold">{t("listing.flat_details")}</h2>
        <Card className="grid grid-cols-2 gap-x-6 gap-y-2 p-4 md:grid-cols-3">
          <span>{t("flat.floor")}: <b>{num(l.flat.floor)}</b></span>
          {l.flat.size_sqft && <span>{t("flat.size")}: <b>{num(l.flat.size_sqft)} {t("listing.sqft")}</b></span>}
          <span>{t("flat.bedrooms")}: <b>{num(l.flat.bedrooms)}</b></span>
          <span>{t("flat.bathrooms")}: <b>{num(l.flat.bathrooms)}</b></span>
          <span>{t("flat.balconies")}: <b>{num(l.flat.balconies)}</b></span>
          <span>{t("flat.gas_type")}: <b>{t(`choices.gas_type.${l.flat.gas_type}`)}</b></span>
          <Feature on={l.flat.has_drawing} label={t("flat.has_drawing")} />
          <Feature on={l.flat.has_dining} label={t("flat.has_dining")} />
        </Card>

        <h2 className="mb-3 mt-6 text-lg font-bold">{t("listing.building_facilities")}</h2>
        <Card className="flex flex-wrap gap-x-6 gap-y-2 p-4">
          <Feature on={l.building.has_lift} label={t("building.has_lift")} />
          <Feature on={l.building.has_guard} label={t("building.has_guard")} />
          <Feature on={l.building.has_generator} label={t("building.has_generator")} />
          <Feature on={l.building.has_parking} label={t("building.has_parking")} />
          <span>{t("building.total_floors")}: <b>{num(l.building.total_floors)}</b></span>
        </Card>

        {l.description && (
          <>
            <h2 className="mb-3 mt-6 text-lg font-bold">{t("listing.description")}</h2>
            <p className="whitespace-pre-line leading-relaxed">{l.description}</p>
          </>
        )}

        {/* আগের ভাড়াটিয়ার review: rating, মন্তব্য ও বাসা ছাড়ার কারণ */}
        <div className="mb-3 mt-10 flex items-center gap-3">
          <h2 className="text-lg font-bold">{t("listing.reviews")}</h2>
          {l.review_count > 0 && (
            <span className="flex items-center gap-1 text-wood-soft">
              <Stars value={l.avg_rating ?? 0} size="sm" /> {num((l.avg_rating ?? 0).toFixed(1))} ({num(l.review_count)})
            </span>
          )}
        </div>
        {l.reviews.length === 0 ? (
          <p className="text-wood-soft">{t("listing.no_reviews")}</p>
        ) : (
          <div className="space-y-3">
            {l.reviews.map((r) => (
              <Card key={r.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{r.author_name}</span>
                  <Stars value={r.rating} size="sm" />
                </div>
                <p className="text-xs text-wood-soft">
                  {t("listing.stayed", { from: date(r.stayed_from), to: r.stayed_to ? date(r.stayed_to) : t("listing.now") })}
                </p>
                {r.leave_reason && (
                  <p className="mt-2 text-sm">
                    <span className="text-wood-soft">{t("listing.left_because")}</span>{" "}
                    <span className="rounded-full bg-sand px-2 py-0.5 font-medium">{t(`choices.leave_reason.${r.leave_reason}`)}</span>
                  </p>
                )}
                {r.comment && <p className="mt-2">{r.comment}</p>}
                {r.reply && (
                  <div className="mt-3 rounded-lg border-l-4 border-door bg-sand-light/60 px-3 py-2 text-sm">
                    <b>{t("listing.landlord_reply")}</b> {r.reply}
                  </div>
                )}
                {me && (
                  <div className="mt-2 text-right">
                    <ReportButton target={{ review: r.id }} small />
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <Card className="p-5">
          <p className="text-3xl font-bold text-wood">
            {taka(l.rent)}
            <span className="text-base font-normal text-wood-soft">/{t("listing.month")}</span>
          </p>
          <p className="text-wood-soft">{t("listing.advance")}: {taka(l.advance)}</p>

          {l.is_owner ? (
            <div className="mt-5 space-y-2">
              <Alert kind="info">{t("listing.yours")}</Alert>
              <Link to={`/landlord/listings/${l.id}/edit`} className="block">
                <Button className="w-full">{t("common.edit")}</Button>
              </Link>
              <Link to={`/requests?listing=${l.id}`} className="block">
                <Button variant="secondary" className="w-full">{t("listing.see_requests")}</Button>
              </Link>
            </div>
          ) : !me ? (
            <div className="mt-5 space-y-2">
              <p className="text-sm text-wood-soft">{t("listing.login_to_act")}</p>
              <Link to="/login" state={{ from: here.pathname }} className="block">
                <Button className="w-full">{t("auth.login")}</Button>
              </Link>
              <Link to="/register" state={{ from: here.pathname }} className="block">
                <Button variant="secondary" className="w-full">{t("auth.register")}</Button>
              </Link>
            </div>
          ) : (
            <div className="mt-5 space-y-2">
              {l.my_request && (
                <Alert kind={l.my_request.status === "accepted" ? "ok" : "info"}>
                  {t("listing.my_request")} <Badge status={l.my_request.status} group="request_status" />
                </Alert>
              )}
              {canAct && l.status === "active" && l.my_request?.status !== "pending" && (
                <Button className="w-full" onClick={() => setAsking(true)}>
                  {t("listing.send_request")}
                </Button>
              )}
              {(l.status === "active" || l.conversation_id) && (
                <Button
                  variant="secondary"
                  className="w-full"
                  loading={chat.isPending}
                  onClick={() => (l.conversation_id ? nav(`/chat/${l.conversation_id}`) : chat.mutate())}
                >
                  <MessageCircleIcon className="ico" /> {t("listing.chat")}
                </Button>
              )}
              <Button variant="ghost" className="w-full" onClick={() => save.mutate()} loading={save.isPending}>
                <HeartIcon className={`ico ${l.is_saved ? "text-door" : ""}`} fill={l.is_saved ? "currentColor" : "none"} />
                {t(l.is_saved ? "listing.saved" : "listing.save")}
              </Button>
            </div>
          )}
        </Card>

        {/* বাড়িওয়ালার নাম, ফোন ও ছবি: only for logged-in users (the API sends none otherwise). */}
        <Card className="p-5">
          <p className="mb-3 text-sm font-medium text-wood-soft">{t("roles.landlord")}</p>
          {l.landlord ? (
            <>
              <div className="flex items-center gap-3">
                {l.landlord.photo ? (
                  <img src={l.landlord.photo} alt="" className="h-12 w-12 rounded-full object-cover" />
                ) : (
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-door text-lg font-bold text-white">{l.landlord.full_name.slice(0, 1)}</span>
                )}
                <div>
                  <p className="font-semibold">{l.landlord.full_name}</p>
                  {l.landlord.phone_verified && <p className="text-xs text-ok"><CheckIcon className="ico" /> {t("profile.verified")}</p>}
                </div>
              </div>
              {!l.is_owner && (
                <a href={`tel:${l.landlord.phone}`} className="mt-4 block">
                  <Button variant="secondary" className="w-full"><PhoneIcon className="ico" /> {l.landlord.phone}</Button>
                </a>
              )}
            </>
          ) : (
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-sand"><LockIcon className="h-5 w-5" /></span>
              <p className="text-sm">
                {t("listing.landlord_locked")}{" "}
                <Link to="/login" state={{ from: here.pathname }} className="font-semibold text-door hover:underline">
                  {t("auth.login")}
                </Link>
              </p>
            </div>
          )}
        </Card>
        {me && l.landlord && !l.is_owner && (
          <div className="text-center">
            <ReportButton target={{ listing: l.id, reported_user: l.landlord.id }} />
          </div>
        )}
      </aside>

      <RequestModal listing={l} open={asking} onClose={() => setAsking(false)} />
    </div>
  );
}

function RequestModal({ listing, open, onClose }: { listing: ListingDetail; open: boolean; onClose(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const [message, setMessage] = useState("");
  const [moveIn, setMoveIn] = useState(listing.available_from > today() ? listing.available_from : "");
  const m = useMutation({
    mutationFn: () => api("/rent-requests/", { body: { listing: listing.id, message, move_in_date: moveIn || null } }),
    onSuccess: () => {
      toast(t("listing.request_sent"));
      qc.invalidateQueries({ queryKey: ["listing", String(listing.id)] });
      qc.invalidateQueries({ queryKey: ["requests"] });
      onClose();
    },
  });
  return (
    <Modal open={open} onClose={onClose} title={t("listing.send_request")}>
      <p className="mb-4 text-wood-soft">{t("listing.request_help")}</p>
      <div className="space-y-4">
        {m.error && <Alert>{errorText(m.error)}</Alert>}
        <Field label={t("request.move_in_date")}>
          <Input type="date" min={today()} value={moveIn} onChange={(e) => setMoveIn(e.target.value)} />
        </Field>
        <Field label={t("request.message")}>
          <Textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder={t("request.message_ph")} maxLength={1000} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
          <Button onClick={() => m.mutate()} loading={m.isPending}>{t("listing.send_request")}</Button>
        </div>
      </div>
    </Modal>
  );
}
