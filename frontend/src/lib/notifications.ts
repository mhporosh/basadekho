import type { TFunction } from "i18next";

import type { Notification } from "./types";
import { taka } from "./format";

export function notificationText(n: Notification, t: TFunction): string {
  const d = n.data;
  return t(`notif.${n.kind}`, {
    ...d,
    bill_type: d.bill_type ? t(`choices.bill_type.${d.bill_type}`) : "",
    doc_kind: d.doc_kind ? t(`choices.doc_kind.${d.doc_kind}`) : "",
    amount: d.amount ? taka(d.amount) : "",
    total: d.total ? taka(d.total) : "",
  });
}

export function notificationLink(n: Notification): string {
  const d = n.data;
  const tenancy = d.tenancy_id ? `/tenancies/${d.tenancy_id}` : null;
  switch (n.kind) {
    case "request_received":
    case "request_rejected":
    case "request_withdrawn":
      return "/requests";
    case "request_accepted":
      return tenancy ?? "/tenancies";
    case "form_submitted":
    case "form_approved":
    case "form_resubmit":
      return `${tenancy}?tab=form`;
    case "document_submitted":
    case "document_approved":
    case "document_resubmit":
      return `${tenancy}?tab=documents`;
    case "bill_created":
    case "bill_due":
    case "payment_submitted":
    case "payment_confirmed":
    case "payment_not_received":
      return tenancy ? `${tenancy}?tab=bills` : "/bills";
    case "review_received":
    case "review_reply":
      return `${tenancy}?tab=review`;
    case "new_message":
      return "/chat";
    default:
      return tenancy ?? "/";
  }
}
