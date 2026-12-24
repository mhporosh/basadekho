import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, FileTextIcon, LockIcon, PaperclipIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Alert, Badge, Button, Card, Input, Loading, Modal, useToast } from "../../components/ui";
import { api, blobUrl, errorText } from "../../lib/api";
import { CHOICES } from "../../lib/choices";
import { date } from "../../lib/format";
import type { Tenancy, TenantDocument } from "../../lib/types";

/** NID, ছবি, স্বাক্ষরিত ফরম ও চুক্তিপত্র: upload a soft copy or mark a hard copy; the landlord approves with ✓. */
export function DocumentsTab({ x }: { x: Tenancy }) {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ["documents", x.id], queryFn: () => api<TenantDocument[]>(`/tenancies/${x.id}/documents/`) });
  if (q.isLoading) return <Loading />;
  const byKind = new Map(q.data?.map((d) => [d.kind, d]));
  return (
    <div className="space-y-3">
      <Alert kind="info"><LockIcon className="ico" /> {t("docs.private")}</Alert>
      {CHOICES.doc_kind.map((kind) => (
        <DocRow key={kind} kind={kind} doc={byKind.get(kind)} x={x} />
      ))}
    </div>
  );
}

function DocRow({ kind, doc, x }: { kind: string; doc?: TenantDocument; x: Tenancy }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const done = () => {
    qc.invalidateQueries({ queryKey: ["documents", x.id] });
    qc.invalidateQueries({ queryKey: ["tenancy", String(x.id)] });
  };

  const upload = useMutation({
    mutationFn: (v: File | "hard") => {
      const fd = new FormData();
      fd.append("kind", kind);
      if (v === "hard") fd.append("is_hard_copy", "true");
      else fd.append("file", v);
      return api(`/tenancies/${x.id}/documents/`, { form: fd });
    },
    onSuccess: () => {
      done();
      toast(t("docs.sent"));
    },
    onError: (e) => toast(errorText(e), "bad"),
  });
  const review = useMutation({
    mutationFn: (a: "approve" | "resubmit") => api(`/tenant-documents/${doc!.id}/${a}/`, { body: { note } }),
    onSuccess: () => {
      done();
      setAsking(false);
    },
  });
  const open = async () => {
    try {
      setPreview(await blobUrl(`/tenant-documents/${doc!.id}/file/`));
    } catch (e) {
      toast(errorText(e), "bad");
    }
  };

  const canUpload = !x.am_landlord && x.status !== "ended" && doc?.status !== "approved";
  return (
    <Card className="flex flex-wrap items-center gap-4 p-4">
      <div className="min-w-48 flex-1">
        <p className="font-semibold">{t(`choices.doc_kind.${kind}`)}</p>
        {doc ? (
          <p className="text-sm text-wood-soft">
            {doc.is_hard_copy ? <FileTextIcon className="ico" /> : <PaperclipIcon className="ico" />} {t(doc.is_hard_copy ? "docs.hard_copy" : "docs.soft_copy")} · {date(doc.created_at)}
          </p>
        ) : (
          <p className="text-sm text-wood-soft">{t("tenancy.not_submitted")}</p>
        )}
        {doc?.note && <p className="mt-1 text-sm text-bad">{doc.note}</p>}
      </div>
      {doc && <Badge status={doc.status} group="review_status" />}
      <div className="flex flex-wrap gap-2">
        {doc?.has_file && <Button size="sm" variant="ghost" onClick={open}>{t("docs.view")}</Button>}
        {x.am_landlord && doc && doc.status !== "approved" && (
          <>
            <Button size="sm" variant="danger" onClick={() => setAsking(true)}>{t("review_status.send_back")}</Button>
            <Button size="sm" onClick={() => review.mutate("approve")} loading={review.isPending}><CheckIcon className="ico" /> {t("review_status.approve")}</Button>
          </>
        )}
        {canUpload && (
          <>
            <label className="inline-flex cursor-pointer items-center rounded-lg bg-door px-3 py-1.5 text-sm font-medium text-white hover:bg-door-dark">
              {upload.isPending ? "…" : doc ? t("docs.replace") : t("docs.upload")}
              <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => e.target.files?.[0] && upload.mutate(e.target.files[0])} />
            </label>
            {!doc?.is_hard_copy && (
              <Button size="sm" variant="secondary" onClick={() => upload.mutate("hard")}>{t("docs.gave_hard_copy")}</Button>
            )}
          </>
        )}
      </div>
      <Modal open={asking} onClose={() => setAsking(false)} title={t("review_status.send_back")}>
        <div className="space-y-3">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("docs.note_ph")} />
          <div className="flex justify-end">
            <Button variant="danger" onClick={() => review.mutate("resubmit")} loading={review.isPending}>{t("common.confirm")}</Button>
          </div>
        </div>
      </Modal>
      <Modal open={!!preview} onClose={() => { if (preview) URL.revokeObjectURL(preview); setPreview(null); }} title={t(`choices.doc_kind.${kind}`)} wide>
        {preview && <iframe src={preview} className="h-[70vh] w-full rounded-lg bg-white" title={kind} />}
      </Modal>
    </Card>
  );
}
