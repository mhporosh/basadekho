import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { api, errorText } from "../lib/api";
import { date, dateTime, monthLabel, taka } from "../lib/format";
import type { Bill } from "../lib/types";
import { Alert, Badge, Button, Card, ChoiceSelect, Field, Input, Modal, useToast } from "./ui";

/** Bills grouped by month. Tenants report payments; landlords confirm them. */
export function BillList({ bills, showTenancy }: { bills: Bill[]; showTenancy?: boolean }) {
  const { t } = useTranslation();
  const months = [...new Set(bills.map((b) => b.month))];
  return (
    <div className="space-y-6">
      {months.map((m) => {
        const list = bills.filter((b) => b.month === m);
        const total = list.reduce((s, b) => s + Number(b.amount), 0);
        const paid = list.reduce((s, b) => s + Number(b.paid_amount), 0);
        return (
          <section key={m}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-lg font-bold">{monthLabel(m)}</h3>
              <p className="text-sm text-wood-soft">
                {t("bills.total")} {taka(total)} · {t("bills.paid")} {taka(paid)} ·{" "}
                <b className={total - paid > 0 ? "text-bad" : "text-ok"}>{t("bills.due")} {taka(total - paid)}</b>
              </p>
            </div>
            <Card className="divide-y divide-sand">
              {list.map((b) => <BillRow key={b.id} b={b} showTenancy={showTenancy} />)}
            </Card>
          </section>
        );
      })}
    </div>
  );
}

function BillRow({ b, showTenancy }: { b: Bill; showTenancy?: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const [paying, setPaying] = useState(false);
  const decide = useMutation({
    mutationFn: ({ id, a }: { id: number; a: "confirm" | "reject" }) => api(`/payments/${id}/${a}/`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries(),
    onError: (e) => toast(errorText(e), "bad"),
  });
  const overdue = b.status !== "paid" && b.due_date < new Date().toISOString().slice(0, 10);
  const pendingOwn = b.payments.some((p) => p.status === "pending");

  return (
    <div className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="min-w-40 flex-1">
          <p className="font-semibold">
            {t(`choices.bill_type.${b.bill_type}`)}
            {b.label && <span className="font-normal text-wood-soft"> · {b.label}</span>}
          </p>
          <p className={`text-xs ${overdue ? "text-bad" : "text-wood-soft"}`}>
            {showTenancy && `${b.flat_label} · ${b.tenant_name} · `}
            {t("bills.due_date")}: {date(b.due_date)}
            {b.meter_photo && (
              <>
                {" · "}
                <a href={b.meter_photo} target="_blank" rel="noreferrer" className="text-door hover:underline">{t("bills.meter_photo")}</a>
              </>
            )}
          </p>
        </div>
        <div className="text-right">
          <p className="font-bold">{taka(b.amount)}</p>
          {Number(b.paid_amount) > 0 && b.status !== "paid" && <p className="text-xs text-wood-soft">{t("bills.paid")} {taka(b.paid_amount)}</p>}
        </div>
        <Badge status={b.status} group="bill_status" />
        {!b.am_landlord && b.status !== "paid" && (
          <Button size="sm" onClick={() => setPaying(true)}>{t("bills.i_paid")}</Button>
        )}
      </div>
      {b.payments.length > 0 && (
        <ul className="mt-2 space-y-1 border-l-2 border-sand pl-3 text-sm">
          {b.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                {taka(p.amount)} · {t(`choices.payment_method.${p.method}`)}
                {p.transaction_id && <span className="text-wood-soft"> ({p.transaction_id})</span>} · {dateTime(p.paid_at)}
              </span>
              <Badge status={p.status} group="payment_status" />
              {b.am_landlord && p.status === "pending" && (
                <span className="flex gap-2">
                  <Button size="sm" onClick={() => decide.mutate({ id: p.id, a: "confirm" })} disabled={decide.isPending}><CheckIcon className="ico" /> {t("bills.got_it")}</Button>
                  <Button size="sm" variant="danger" onClick={() => decide.mutate({ id: p.id, a: "reject" })} disabled={decide.isPending}>{t("bills.not_got")}</Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {!b.am_landlord && pendingOwn && <p className="mt-1 text-xs text-warn">{t("bills.waiting_confirm")}</p>}
      {paying && <PayModal b={b} onClose={() => setPaying(false)} />}
    </div>
  );
}

function PayModal({ b, onClose }: { b: Bill; onClose(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const remaining = Number(b.amount) - Number(b.paid_amount);
  const [f, setF] = useState({ amount: String(remaining), method: "bkash", transaction_id: "" });
  const m = useMutation({
    mutationFn: () => api(`/bills/${b.id}/pay/`, { body: f }),
    onSuccess: () => {
      qc.invalidateQueries();
      toast(t("bills.reported"));
      onClose();
    },
  });
  return (
    <Modal open onClose={onClose} title={`${t(`choices.bill_type.${b.bill_type}`)}: ${t("bills.i_paid")}`}>
      <div className="space-y-4">
        <Alert kind="info">{t("bills.confirm_note")}</Alert>
        {m.error && <Alert>{errorText(m.error)}</Alert>}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("bills.amount")}>
            <Input type="number" min={1} max={remaining} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </Field>
          <Field label={t("bills.method")}>
            <ChoiceSelect group="payment_method" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} />
          </Field>
        </div>
        {f.method !== "cash" && (
          <Field label={t("bills.transaction_id")}>
            <Input value={f.transaction_id} onChange={(e) => setF({ ...f, transaction_id: e.target.value })} />
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
          <Button onClick={() => m.mutate()} loading={m.isPending}>{t("bills.report")}</Button>
        </div>
      </div>
    </Modal>
  );
}
