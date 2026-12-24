import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { Alert, Badge, Button, Card, Empty, Loading, Modal, PageTitle, Stars, Tabs, useToast } from "../components/ui";
import { api, errorText } from "../lib/api";
import { useMe } from "../lib/auth";
import { ago, date, taka } from "../lib/format";
import type { Paginated, RentRequest, Review, Tenancy } from "../lib/types";

export function RequestsPage() {
  const { t } = useTranslation();
  const me = useMe();
  const [params] = useSearchParams();
  const [role, setRole] = useState<"landlord" | "tenant">(me.is_landlord ? "landlord" : "tenant");
  const listing = params.get("listing") ?? undefined;
  const q = useQuery({
    queryKey: ["requests", role, listing],
    queryFn: () => api<Paginated<RentRequest>>("/rent-requests/", { query: { role, listing } }),
  });

  return (
    <div>
      <PageTitle title={t("nav.requests")} sub={role === "landlord" ? t("requests.sub_landlord") : t("requests.sub_tenant")} />
      {me.is_landlord && me.is_tenant && (
        <Tabs<"landlord" | "tenant">
          value={role}
          onChange={setRole}
          tabs={[
            { id: "landlord", label: t("requests.received") },
            { id: "tenant", label: t("requests.sent") },
          ]}
        />
      )}
      {q.isLoading ? (
        <Loading />
      ) : q.data?.results.length === 0 ? (
        <Empty title={t("requests.none")} />
      ) : (
        <div className="space-y-3">
          {q.data?.results.map((r) => <RequestRow key={r.id} r={r} />)}
        </div>
      )}
    </div>
  );
}

function RequestRow({ r }: { r: RentRequest }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const [reviews, setReviews] = useState(false);
  const person = r.am_landlord ? r.tenant : r.landlord;
  const act = useMutation({
    mutationFn: (a: "accept" | "reject" | "withdraw") => api<Tenancy | RentRequest>(`/rent-requests/${r.id}/${a}/`, { method: "POST" }),
    onSuccess: (res, a) => {
      qc.invalidateQueries();
      if (a === "accept") {
        toast(t("requests.accepted_toast"));
        nav(`/tenancies/${res.id}`);
      }
    },
    onError: (e) => toast(errorText(e), "bad"),
  });

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to={`/listings/${r.listing}`} className="font-semibold hover:text-door">{r.listing_title}</Link>
          <p className="text-sm text-wood-soft">
            {taka(r.listing_rent)} · {ago(r.created_at)}
          </p>
        </div>
        <Badge status={r.status} group="request_status" />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-sand font-bold">{person.full_name.slice(0, 1)}</span>
        <div>
          <p className="font-medium">
            {person.full_name} {person.phone_verified && <CheckIcon className="ico text-ok" />}
          </p>
          <a href={`tel:${person.phone}`} className="text-sm text-door hover:underline">{person.phone}</a>
        </div>
      </div>
      {r.move_in_date && <p className="mt-2 text-sm">{t("request.move_in_date")}: <b>{date(r.move_in_date)}</b></p>}
      {r.message && <p className="mt-2 rounded-lg bg-sand-light/60 px-3 py-2">{r.message}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {r.am_landlord && r.status === "pending" && (
          <>
            <Button size="sm" onClick={() => confirm(t("requests.confirm_accept")) && act.mutate("accept")} loading={act.isPending}>
              <CheckIcon className="ico" /> {t("requests.accept")}
            </Button>
            <Button size="sm" variant="danger" onClick={() => act.mutate("reject")} disabled={act.isPending}>
              {t("requests.reject")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setReviews(true)}>{t("requests.tenant_reviews")}</Button>
          </>
        )}
        {!r.am_landlord && r.status === "pending" && (
          <Button size="sm" variant="danger" onClick={() => act.mutate("withdraw")} loading={act.isPending}>
            {t("requests.withdraw")}
          </Button>
        )}
        {r.tenancy_id && (
          <Link to={`/tenancies/${r.tenancy_id}`}>
            <Button size="sm" variant="secondary">{t("requests.open_tenancy")}</Button>
          </Link>
        )}
      </div>
      {reviews && <TenantReviews requestId={r.id} name={r.tenant.full_name} onClose={() => setReviews(false)} />}
    </Card>
  );
}

/** ভাড়াটিয়া সম্পর্কে আগের বাড়িওয়ালাদের review: only the landlord who got the request sees it. */
function TenantReviews({ requestId, name, onClose }: { requestId: number; name: string; onClose(): void }) {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ["tenant-reviews", requestId], queryFn: () => api<Review[]>(`/rent-requests/${requestId}/tenant-reviews/`) });
  return (
    <Modal open onClose={onClose} title={t("requests.reviews_about", { name })}>
      <Alert kind="info">{t("requests.reviews_private")}</Alert>
      <div className="mt-4 space-y-3">
        {q.isLoading && <Loading />}
        {q.data?.length === 0 && <p className="text-wood-soft">{t("requests.no_tenant_reviews")}</p>}
        {q.data?.map((r) => (
          <Card key={r.id} className="p-3">
            <div className="flex justify-between">
              <span className="font-medium">{r.author.full_name}</span>
              <Stars value={r.rating} size="sm" />
            </div>
            <p className="text-xs text-wood-soft">{r.flat_label}</p>
            {r.comment && <p className="mt-1">{r.comment}</p>}
            {r.reply && <p className="mt-2 border-l-4 border-door pl-2 text-sm">{r.reply}</p>}
          </Card>
        ))}
      </div>
    </Modal>
  );
}
