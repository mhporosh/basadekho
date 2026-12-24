import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { BillList } from "../../components/BillList";
import { Alert, Button, Card, ChoiceSelect, Empty, Field, Input, Loading, Modal, useToast } from "../../components/ui";
import { api, errorText } from "../../lib/api";
import { CHOICES } from "../../lib/choices";
import { monthLabel, taka, thisMonth } from "../../lib/format";
import type { Bill, Paginated, RecurringCharge, Tenancy } from "../../lib/types";

export function BillsTab({ x }: { x: Tenancy }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const bills = useQuery({
    queryKey: ["bills", "tenancy", x.id],
    queryFn: () => api<Paginated<Bill>>("/bills/", { query: { tenancy: x.id, page_size: 100 } }),
  });
  const generate = useMutation({
    mutationFn: () => api<{ created: number }>("/bills/generate/", { body: { tenancy: x.id, month: thisMonth() } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["bills"] });
      toast(r.created ? t("bills.generated", { n: r.created }) : t("bills.nothing_new"));
    },
    onError: (e) => toast(errorText(e), "bad"),
  });
  const active = x.status !== "ended";

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="min-w-0">
        {x.am_landlord && active && (
          <div className="mb-4 flex flex-wrap gap-2">
            <Button onClick={() => generate.mutate()} loading={generate.isPending}>{t("bills.generate_month", { month: monthLabel(thisMonth()) })}</Button>
            <Button variant="secondary" onClick={() => setAdding(true)}><PlusIcon className="ico" /> {t("bills.add_one")}</Button>
          </div>
        )}
        {bills.isLoading ? <Loading /> : bills.data?.results.length ? <BillList bills={bills.data.results} /> : <Empty title={t("bills.none")}>{t("bills.none_sub")}</Empty>}
      </div>
      <Charges x={x} />
      {adding && <AddBill x={x} onClose={() => setAdding(false)} />}
    </div>
  );
}

/** প্রতি মাসের নির্দিষ্ট বিল: from these the monthly bills are made on the 1st. */
function Charges({ x }: { x: Tenancy }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["charges", x.id], queryFn: () => api<RecurringCharge[]>("/recurring-charges/", { query: { tenancy: x.id } }) });
  const [type, setType] = useState("");
  const [amount, setAmount] = useState("");
  const done = () => qc.invalidateQueries({ queryKey: ["charges", x.id] });
  const add = useMutation({
    mutationFn: () => api("/recurring-charges/", { body: { tenancy: x.id, bill_type: type, amount } }),
    onSuccess: () => {
      done();
      setType("");
      setAmount("");
    },
    onError: (e) => toast(errorText(e), "bad"),
  });
  const update = useMutation({
    mutationFn: (c: { id: number; amount: string }) => api(`/recurring-charges/${c.id}/`, { method: "PATCH", body: { amount: c.amount } }),
    onSuccess: done,
    onError: (e) => toast(errorText(e), "bad"),
  });
  const remove = useMutation({ mutationFn: (id: number) => api(`/recurring-charges/${id}/`, { method: "DELETE" }), onSuccess: done });
  const editable = x.am_landlord && x.status !== "ended";
  const used = new Set(q.data?.map((c) => c.bill_type));
  const total = q.data?.reduce((s, c) => s + Number(c.amount), 0) ?? 0;

  return (
    <Card className="self-start p-5">
      <h3 className="font-bold">{t("bills.recurring")}</h3>
      <p className="mb-3 text-sm text-wood-soft">{t("bills.recurring_hint")}</p>
      <ul className="divide-y divide-sand">
        {q.data?.map((c) => (
          <li key={c.id} className="flex items-center gap-2 py-2">
            <span className="flex-1">{t(`choices.bill_type.${c.bill_type}`)}</span>
            {editable ? (
              <>
                <span className="w-28 shrink-0">
                  <Input type="number" min={1} defaultValue={Number(c.amount)} className="py-1 text-right" onBlur={(e) => Number(e.target.value) !== Number(c.amount) && update.mutate({ id: c.id, amount: e.target.value })} />
                </span>
                <button className="text-bad" onClick={() => remove.mutate(c.id)} aria-label={t("common.delete")}><XIcon className="ico" /></button>
              </>
            ) : (
              <b>{taka(c.amount)}</b>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 flex justify-between border-t border-sand pt-2 font-bold">
        <span>{t("bills.monthly_total")}</span>
        <span>{taka(total)}</span>
      </p>
      {editable && (
        <div className="mt-4 flex gap-2">
          <ChoiceSelect group="bill_type" only={CHOICES.bill_type.filter((b) => !used.has(b))} empty={t("bills.type")} value={type} onChange={(e) => setType(e.target.value)} />
          <span className="w-24 shrink-0">
            <Input type="number" min={1} placeholder="৳" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </span>
          <Button size="sm" onClick={() => add.mutate()} disabled={!type || !amount} loading={add.isPending}><PlusIcon className="ico" /></Button>
        </div>
      )}
    </Card>
  );
}

function AddBill({ x, onClose }: { x: Tenancy; onClose(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [f, setF] = useState({ bill_type: "electricity", month: thisMonth(), amount: "", label: "", due_date: "" });
  const [photo, setPhoto] = useState<File | null>(null);
  const m = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.append("tenancy", String(x.id));
      fd.append("bill_type", f.bill_type);
      fd.append("month", `${f.month}-01`);
      fd.append("amount", f.amount);
      fd.append("label", f.label);
      if (f.due_date) fd.append("due_date", f.due_date);
      if (photo) fd.append("meter_photo", photo);
      return api("/bills/", { form: fd });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["bills"] });
      onClose();
    },
  });
  return (
    <Modal open onClose={onClose} title={t("bills.add_one")}>
      <div className="space-y-4">
        {m.error && <Alert>{errorText(m.error)}</Alert>}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("bills.type")}>
            <ChoiceSelect group="bill_type" value={f.bill_type} onChange={(e) => setF({ ...f, bill_type: e.target.value })} />
          </Field>
          <Field label={t("bills.month")}>
            <Input type="month" value={f.month} onChange={(e) => setF({ ...f, month: e.target.value })} />
          </Field>
          <Field label={t("bills.amount")}>
            <Input type="number" min={1} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </Field>
          <Field label={t("bills.due_date")} hint={t("bills.due_hint")}>
            <Input type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} />
          </Field>
        </div>
        <Field label={t("bills.label")}>
          <Input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder={t("bills.label_ph")} />
        </Field>
        <Field label={t("bills.meter_photo")}>
          <input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
          <Button onClick={() => m.mutate()} loading={m.isPending} disabled={!f.amount}>{t("common.save")}</Button>
        </div>
      </div>
    </Modal>
  );
}
