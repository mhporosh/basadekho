/** Codes the API uses; labels live in i18n under choices.<group>.<code>. */
export const CHOICES = {
  tenant_type: ["any", "family", "bachelor_male", "bachelor_female"],
  listing_status: ["draft", "active", "paused", "rented"],
  gas_type: ["line", "cylinder", "none"],
  request_status: ["pending", "accepted", "rejected", "withdrawn"],
  tenancy_status: ["docs_pending", "ongoing", "notice_given", "ended"],
  leave_reason: ["rent_increase", "utility", "behaviour", "security", "relocation", "other"],
  review_status: ["pending", "approved", "resubmit"],
  doc_kind: ["nid_front", "nid_back", "photo", "signed_form", "agreement"],
  member_kind: ["family", "domestic_help", "driver"],
  marital_status: ["single", "married", "widowed", "divorced"],
  bill_type: ["rent", "gas", "water", "electricity", "waste", "lift", "guard", "other"],
  bill_status: ["unpaid", "partial", "paid"],
  payment_method: ["cash", "bkash", "nagad", "bank"],
  payment_status: ["pending", "confirmed", "not_received"],
} as const;

export type ChoiceGroup = keyof typeof CHOICES;

/** Badge colour for a status code. */
export function tone(status: string): "ok" | "warn" | "bad" | "muted" | "info" {
  if (["active", "accepted", "approved", "ongoing", "paid", "confirmed"].includes(status)) return "ok";
  if (["pending", "docs_pending", "partial", "notice_given", "draft"].includes(status)) return "warn";
  if (["rejected", "resubmit", "unpaid", "not_received"].includes(status)) return "bad";
  if (["rented"].includes(status)) return "info";
  return "muted";
}
