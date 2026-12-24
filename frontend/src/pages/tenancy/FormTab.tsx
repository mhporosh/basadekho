import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, LockIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { Alert, Badge, Button, Card, ChoiceSelect, Field, Input, Loading, Textarea, useToast } from "../../components/ui";
import { api, errorText, fieldErrors } from "../../lib/api";
import { date, num } from "../../lib/format";
import type { Member, Tenancy, TenantForm } from "../../lib/types";

const EMPTY: TenantForm = {
  father_name: "", birth_date: null, marital_status: "", permanent_address: "", occupation: "", workplace_address: "",
  religion: "", education: "", nid: "", passport: "", emergency_name: "", emergency_relation: "", emergency_phone: "",
  previous_landlord: "", previous_landlord_phone: "", previous_address: "", previous_leave_reason: "", members: [],
};

const TEXT_FIELDS: { k: keyof TenantForm; long?: boolean }[] = [
  { k: "father_name" }, { k: "birth_date" }, { k: "marital_status" }, { k: "religion" }, { k: "education" },
  { k: "occupation" }, { k: "nid" }, { k: "passport" }, { k: "permanent_address", long: true }, { k: "workplace_address", long: true },
];
const EMERGENCY: (keyof TenantForm)[] = ["emergency_name", "emergency_relation", "emergency_phone"];
const PREVIOUS: { k: keyof TenantForm; long?: boolean }[] = [
  { k: "previous_landlord" }, { k: "previous_landlord_phone" }, { k: "previous_address", long: true }, { k: "previous_leave_reason" },
];

/** থানার ভাড়াটিয়া তথ্য ফরম. The tenant fills it in; the landlord checks it and approves with a ✓. */
export function FormTab({ x }: { x: Tenancy }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["tenant-form", x.id], queryFn: () => api<TenantForm | null>(`/tenancies/${x.id}/form/`) });
  const [f, setF] = useState<TenantForm>(EMPTY);
  useEffect(() => {
    if (q.data) setF({ ...EMPTY, ...q.data });
  }, [q.data]);

  const save = useMutation({
    mutationFn: () => api<TenantForm>(`/tenancies/${x.id}/form/`, { method: "PUT", body: { ...f, birth_date: f.birth_date || null } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenant-form", x.id] });
      qc.invalidateQueries({ queryKey: ["tenancy", String(x.id)] });
      toast(t("form.submitted"));
    },
  });
  const review = useMutation({
    mutationFn: (a: "approve" | "resubmit") => api(`/tenancies/${x.id}/form/${a}/`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries();
      toast(t("common.saved"));
    },
    onError: (e) => toast(errorText(e), "bad"),
  });

  if (q.isLoading) return <Loading />;
  const form = q.data;
  const locked = x.am_landlord || form?.status === "approved" || x.status === "ended";
  const errs = fieldErrors(save.error);

  const input = (k: keyof TenantForm, long?: boolean) => {
    const v = (f[k] as string) ?? "";
    if (locked) {
      let shown = v;
      if (k === "marital_status" && v) shown = t(`choices.marital_status.${v}`);
      if (k === "birth_date" && v) shown = date(v);
      return (
        <div key={k} className={long ? "md:col-span-2" : ""}>
          <p className="text-xs text-wood-soft">{t(`form.${k}`)}</p>
          <p className="min-h-6 font-medium">{shown || "-"}</p>
        </div>
      );
    }
    return (
      <Field key={k} label={t(`form.${k}`)} error={errs[k]} className={long ? "md:col-span-2" : ""}>
        {k === "marital_status" ? (
          <ChoiceSelect group="marital_status" empty={t("common.choose")} value={v} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
        ) : long ? (
          <Textarea rows={2} value={v} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
        ) : (
          <Input type={k === "birth_date" ? "date" : "text"} value={v} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
        )}
      </Field>
    );
  };

  const setMember = (i: number, m: Partial<Member>) => setF({ ...f, members: f.members.map((x, j) => (j === i ? { ...x, ...m } : x)) });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-wood-soft">{t("form.status")}:</span>
        {form?.status ? <Badge status={form.status} group="review_status" /> : <span>{t("tenancy.not_submitted")}</span>}
        {x.am_landlord && form && form.status !== "approved" && (
          <span className="ml-auto flex gap-2">
            <Button size="sm" variant="danger" onClick={() => review.mutate("resubmit")} disabled={review.isPending}>{t("review_status.send_back")}</Button>
            <Button size="sm" onClick={() => review.mutate("approve")} loading={review.isPending}><CheckIcon className="ico" /> {t("review_status.approve")}</Button>
          </span>
        )}
      </div>
      {x.am_landlord && !form && <Alert kind="info">{t("form.waiting")}</Alert>}
      {!x.am_landlord && form?.status === "resubmit" && <Alert kind="warn">{t("form.resubmit_note")}</Alert>}
      {!x.am_landlord && !form && <Alert kind="info">{t("form.intro")}</Alert>}
      {(form || !x.am_landlord) && (
        <>
          {save.error && <Alert>{errorText(save.error)}</Alert>}
          <Card className="p-5">
            <h3 className="mb-4 font-bold">{t("form.personal")}</h3>
            <div className="grid gap-4 md:grid-cols-2">{TEXT_FIELDS.map(({ k, long }) => input(k, long))}</div>
            {!locked && <p className="mt-3 text-xs text-wood-soft"><LockIcon className="ico" /> {t("form.nid_private")}</p>}
          </Card>
          <Card className="p-5">
            <h3 className="mb-4 font-bold">{t("form.members")}</h3>
            {f.members.length === 0 && <p className="mb-3 text-wood-soft">{t("form.no_members")}</p>}
            <div className="space-y-3">
              {f.members.map((m, i) =>
                locked ? (
                  <div key={i} className="flex flex-wrap gap-x-6 gap-y-1 rounded-lg bg-sand-light/50 px-3 py-2 text-sm">
                    <b>{m.name}</b>
                    <span>{t(`choices.member_kind.${m.kind}`)}</span>
                    {m.age !== null && <span>{t("form.age")}: {num(m.age)}</span>}
                    {m.relation && <span>{m.relation}</span>}
                    {m.occupation && <span>{m.occupation}</span>}
                    {m.phone && <span>{m.phone}</span>}
                  </div>
                ) : (
                  <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border border-sand p-3 md:grid-cols-7">
                    <ChoiceSelect group="member_kind" value={m.kind} onChange={(e) => setMember(i, { kind: e.target.value })} className="md:col-span-1" />
                    <Input placeholder={t("form.name")} value={m.name} onChange={(e) => setMember(i, { name: e.target.value })} className="md:col-span-2" />
                    <Input placeholder={t("form.age")} type="number" min={0} value={m.age ?? ""} onChange={(e) => setMember(i, { age: e.target.value ? Number(e.target.value) : null })} />
                    <Input placeholder={t("form.relation")} value={m.relation} onChange={(e) => setMember(i, { relation: e.target.value })} />
                    <Input placeholder={t("form.phone")} value={m.phone} onChange={(e) => setMember(i, { phone: e.target.value })} />
                    <button className="text-bad hover:underline" onClick={() => setF({ ...f, members: f.members.filter((_, j) => j !== i) })}>{t("common.delete")}</button>
                  </div>
                ),
              )}
            </div>
            {!locked && (
              <Button size="sm" variant="secondary" className="mt-3" onClick={() => setF({ ...f, members: [...f.members, { kind: "family", name: "", age: null, relation: "", occupation: "", phone: "" }] })}>
                + {t("form.add_member")}
              </Button>
            )}
          </Card>
          <Card className="p-5">
            <h3 className="mb-4 font-bold">{t("form.emergency")}</h3>
            <div className="grid gap-4 md:grid-cols-3">{EMERGENCY.map((k) => input(k))}</div>
          </Card>
          <Card className="p-5">
            <h3 className="mb-4 font-bold">{t("form.previous")}</h3>
            <div className="grid gap-4 md:grid-cols-2">{PREVIOUS.map(({ k, long }) => input(k, long))}</div>
          </Card>
          {!locked && (
            <div className="text-right">
              <Button onClick={() => save.mutate()} loading={save.isPending}>{form ? t("form.resubmit") : t("form.submit")}</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
