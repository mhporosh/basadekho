import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router-dom";

import { Alert, Badge, Button, Card, ChoiceSelect, Field, Input, Loading, Modal, Tabs, useToast } from "../components/ui";
import { api, errorText } from "../lib/api";
import { date, taka, today } from "../lib/format";
import type { Tenancy } from "../lib/types";
import { BillsTab } from "./tenancy/BillsTab";
import { DocumentsTab } from "./tenancy/DocumentsTab";
import { FormTab } from "./tenancy/FormTab";
import { ReviewTab } from "./tenancy/ReviewTab";

type Tab = "overview" | "form" | "documents" | "bills" | "review";

export function TenancyDetailPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) ?? "overview";
  const q = useQuery({ queryKey: ["tenancy", id], queryFn: () => api<Tenancy>(`/tenancies/${id}/`) });
  if (q.isLoading) return <Loading />;
  if (!q.data) return <Alert>{t("tenancy.not_found")}</Alert>;
  const x = q.data;
  const other = x.am_landlord ? x.tenant : x.landlord;

  return (
    <div>
      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-wood-soft">{t("nav.tenancies")}</p>
            <h1 className="text-2xl font-bold">
              {x.building_name} - {x.flat_no}
            </h1>
            <p className="text-wood-soft">{x.address}</p>
          </div>
          <Badge status={x.status} group="tenancy_status" />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4 text-sm md:grid-cols-5">
          <Info k={x.am_landlord ? t("roles.tenant") : t("roles.landlord")} v={<>{other.full_name} · <a className="text-door" href={`tel:${other.phone}`}>{other.phone}</a></>} />
          <Info k={t("tenancy.monthly_rent")} v={taka(x.monthly_rent)} />
          <Info k={t("tenancy.advance_paid")} v={taka(x.advance_paid)} />
          <Info k={t("tenancy.start_date")} v={date(x.start_date)} />
          <Info k={t("tenancy.end_date")} v={x.end_date ? date(x.end_date) : "-"} />
        </div>
      </Card>
      <Tabs<Tab>
        value={tab}
        onChange={(v) => setParams({ tab: v }, { replace: true })}
        tabs={[
          { id: "overview", label: t("tenancy.tab_overview") },
          { id: "form", label: t("tenancy.tab_form") },
          { id: "documents", label: t("tenancy.tab_documents") },
          { id: "bills", label: t("tenancy.tab_bills") },
          { id: "review", label: t("tenancy.tab_review") },
        ]}
      />
      {tab === "overview" && <Overview x={x} />}
      {tab === "form" && <FormTab x={x} />}
      {tab === "documents" && <DocumentsTab x={x} />}
      {tab === "bills" && <BillsTab x={x} />}
      {tab === "review" && <ReviewTab x={x} />}
    </div>
  );
}

function Info({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-wood-soft">{k}</p>
      <p className="font-medium">{v}</p>
    </div>
  );
}

function Step({ done, label, children }: { done: boolean; label: string; children?: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold ${done ? "bg-ok text-white" : "border-2 border-sand bg-white"}`}>
        {done && <CheckIcon className="h-4 w-4" strokeWidth={3} />}
      </span>
      <div>
        <p className="font-medium">{label}</p>
        {children && <div className="text-sm text-wood-soft">{children}</div>}
      </div>
    </li>
  );
}

function Overview({ x }: { x: Tenancy }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const [modal, setModal] = useState<"notice" | "end" | null>(null);
  const [endDate, setEndDate] = useState(x.end_date ?? today());
  const [reason, setReason] = useState(x.leave_reason ?? "");
  const nidOk = x.documents_summary.nid_front === "approved";
  const act = useMutation({
    mutationFn: (a: "start" | "notice" | "end") =>
      api(`/tenancies/${x.id}/${a}/`, { body: a === "start" ? {} : { end_date: endDate, leave_reason: x.am_landlord ? "" : reason } }),
    onSuccess: () => {
      qc.invalidateQueries();
      setModal(null);
      toast(t("common.saved"));
    },
    onError: (e) => toast(errorText(e), "bad"),
  });
  const running = x.status === "docs_pending" || x.status === "ongoing";

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_320px]">
      <Card className="p-5">
        <h2 className="mb-4 text-lg font-bold">{t("tenancy.steps")}</h2>
        <ol className="space-y-4">
          <Step done label={t("tenancy.step_accepted")} />
          <Step done={x.form_status === "approved"} label={t("tenancy.step_form")}>
            {x.form_status ? <Badge status={x.form_status} group="review_status" /> : t("tenancy.not_submitted")}
          </Step>
          <Step done={nidOk} label={t("tenancy.step_nid")}>
            {x.documents_summary.nid_front ? <Badge status={x.documents_summary.nid_front} group="review_status" /> : t("tenancy.not_submitted")}
          </Step>
          <Step done={x.status !== "docs_pending"} label={t("tenancy.step_running")} />
          <Step done={x.status === "ended"} label={t("tenancy.step_end")}>
            {x.leave_reason && t(`choices.leave_reason.${x.leave_reason}`)}
          </Step>
        </ol>
        {x.status === "docs_pending" && <Alert kind="info">{x.am_landlord ? t("tenancy.hint_landlord") : t("tenancy.hint_tenant")}</Alert>}
      </Card>
      <Card className="space-y-2 self-start p-5">
        <h2 className="mb-2 font-bold">{t("tenancy.actions")}</h2>
        {x.am_landlord && x.status === "docs_pending" && (
          <Button className="w-full" variant="secondary" onClick={() => act.mutate("start")} loading={act.isPending}>
            {t("tenancy.start_now")}
          </Button>
        )}
        {running && (
          <Button className="w-full" variant="secondary" onClick={() => setModal("notice")}>
            {t("tenancy.give_notice")}
          </Button>
        )}
        {x.status !== "ended" && (
          <Button className="w-full" variant="danger" onClick={() => setModal("end")}>
            {t("tenancy.end")}
          </Button>
        )}
        {x.status === "ended" && <p className="text-wood-soft">{t("tenancy.ended_note")}</p>}
      </Card>
      <Modal open={!!modal} onClose={() => setModal(null)} title={modal === "notice" ? t("tenancy.give_notice") : t("tenancy.end")}>
        <div className="space-y-4">
          <p className="text-wood-soft">{modal === "notice" ? t("tenancy.notice_help") : t("tenancy.end_help")}</p>
          <Field label={modal === "notice" ? t("tenancy.leaving_on") : t("tenancy.end_date")}>
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
          {!x.am_landlord && (
            <Field label={t("tenancy.leave_reason")} hint={t("tenancy.leave_reason_hint")}>
              <ChoiceSelect group="leave_reason" empty={t("common.choose")} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setModal(null)}>{t("common.cancel")}</Button>
            <Button variant={modal === "end" ? "danger" : "primary"} onClick={() => act.mutate(modal!)} loading={act.isPending}>
              {t("common.confirm")}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
