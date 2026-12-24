import { useMutation } from "@tanstack/react-query";
import { FlagIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { api, errorText } from "../lib/api";
import { Alert, Button, Field, Modal, Textarea, useToast } from "./ui";

/** ভুয়া পোস্ট, খারাপ আচরণ বা মিথ্যা review এর অভিযোগ। */
export function ReportButton({ target, small }: { target: { listing?: number; review?: number; reported_user?: number }; small?: boolean }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const m = useMutation({
    mutationFn: () => api("/reports/", { body: { ...target, reason } }),
    onSuccess: () => {
      toast(t("report.sent"));
      setOpen(false);
      setReason("");
    },
  });
  return (
    <>
      <button onClick={() => setOpen(true)} className={`text-wood-soft hover:text-bad hover:underline ${small ? "text-xs" : "text-sm"}`}>
        <FlagIcon className="ico" /> {t("report.button")}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("report.title")}>
        <div className="space-y-4">
          {m.error && <Alert>{errorText(m.error)}</Alert>}
          <Field label={t("report.reason")}>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("report.reason_ph")} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>{t("common.cancel")}</Button>
            <Button onClick={() => m.mutate()} loading={m.isPending} disabled={!reason.trim()}>{t("report.submit")}</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
