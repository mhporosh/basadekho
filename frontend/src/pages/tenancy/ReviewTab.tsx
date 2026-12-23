import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ReportButton } from "../../components/ReportButton";
import { Alert, Button, Card, Field, Loading, Stars, Textarea, useToast } from "../../components/ui";
import { api, errorText } from "../../lib/api";
import { date } from "../../lib/format";
import type { Paginated, Review, Tenancy } from "../../lib/types";

export function ReviewTab({ x }: { x: Tenancy }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["reviews", x.id], queryFn: () => api<Paginated<Review>>("/reviews/", { query: { tenancy: x.id } }) });
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const write = useMutation({
    mutationFn: () => api("/reviews/", { body: { tenancy: x.id, rating, comment } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reviews", x.id] });
      qc.invalidateQueries({ queryKey: ["tenancy", String(x.id)] });
      toast(t("reviews.thanks"));
    },
  });
  if (q.isLoading) return <Loading />;
  const reviews = q.data?.results ?? [];
  const mine = reviews.find((r) => r.id === x.my_review_id);
  const canWrite = !mine && (x.status === "notice_given" || x.status === "ended");

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div>
        <h3 className="mb-3 text-lg font-bold">{x.am_landlord ? t("reviews.write_tenant") : t("reviews.write_home")}</h3>
        {canWrite ? (
          <Card className="space-y-4 p-5">
            <p className="text-sm text-wood-soft">{x.am_landlord ? t("reviews.tenant_private") : t("reviews.home_public")}</p>
            {write.error && <Alert>{errorText(write.error)}</Alert>}
            <Field label={t("reviews.rating")}>
              <Stars value={rating} onChange={setRating} size="lg" />
            </Field>
            <Field label={t("reviews.comment")}>
              <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder={x.am_landlord ? t("reviews.comment_ph_tenant") : t("reviews.comment_ph_home")} />
            </Field>
            {!x.am_landlord && !x.leave_reason && <Alert kind="warn">{t("reviews.add_reason")}</Alert>}
            <Button onClick={() => write.mutate()} disabled={!rating} loading={write.isPending}>{t("reviews.submit")}</Button>
          </Card>
        ) : mine ? (
          <ReviewCard r={mine} />
        ) : (
          <Alert kind="info">{t("reviews.after_leaving")}</Alert>
        )}
      </div>
      <div>
        <h3 className="mb-3 text-lg font-bold">{t("reviews.about_you")}</h3>
        {reviews.filter((r) => r.id !== x.my_review_id).map((r) => <ReviewCard key={r.id} r={r} />)}
        {reviews.filter((r) => r.id !== x.my_review_id).length === 0 && <p className="text-wood-soft">{t("reviews.none_yet")}</p>}
      </div>
    </div>
  );
}

function ReviewCard({ r }: { r: Review }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [reply, setReply] = useState("");
  const m = useMutation({
    mutationFn: () => api(`/reviews/${r.id}/reply/`, { body: { reply } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["reviews"] }),
  });
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <span className="font-semibold">{r.author.full_name}</span>
        <Stars value={r.rating} size="sm" />
      </div>
      <p className="text-xs text-wood-soft">
        {t(`reviews.target_${r.target}`)} · {date(r.created_at)} {r.is_hidden && `· ${t("reviews.hidden")}`}
      </p>
      {r.comment && <p className="mt-2">{r.comment}</p>}
      {r.reply ? (
        <p className="mt-3 border-l-4 border-door bg-sand-light/50 px-3 py-2 text-sm"><b>{t("reviews.reply")}:</b> {r.reply}</p>
      ) : (
        r.can_reply && (
          <div className="mt-3 space-y-2">
            {m.error && <Alert>{errorText(m.error)}</Alert>}
            <Textarea rows={2} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t("reviews.reply_ph")} />
            <div className="flex items-center justify-between">
              <ReportButton target={{ review: r.id }} small />
              <Button size="sm" onClick={() => m.mutate()} disabled={!reply.trim()} loading={m.isPending}>{t("reviews.send_reply")}</Button>
            </div>
          </div>
        )
      )}
    </Card>
  );
}
