import { useQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { BillList } from "../components/BillList";
import { Badge, Button, Card, Empty, Loading, PageTitle, Tabs } from "../components/ui";
import { api } from "../lib/api";
import { useMe } from "../lib/auth";
import { monthLabel, num, shiftMonth, taka, thisMonth } from "../lib/format";
import type { Bill, BillSummary, Paginated } from "../lib/types";

export function BillsPage() {
  const { t } = useTranslation();
  const me = useMe();
  const [tab, setTab] = useState<"landlord" | "tenant">(me.is_landlord ? "landlord" : "tenant");
  return (
    <div>
      <PageTitle title={t("nav.bills")} />
      {me.is_landlord && me.is_tenant && (
        <Tabs<"landlord" | "tenant"> value={tab} onChange={setTab} tabs={[{ id: "landlord", label: t("bills.as_landlord") }, { id: "tenant", label: t("bills.as_tenant") }]} />
      )}
      {tab === "landlord" ? <LandlordSummary /> : <TenantBills />}
    </div>
  );
}

/** বাড়িওয়ালার মাসিক হিসাব: কে দিয়েছেন ও কার বাকি। */
function LandlordSummary() {
  const { t } = useTranslation();
  const [month, setMonth] = useState(thisMonth());
  const q = useQuery({ queryKey: ["bills", "summary", month], queryFn: () => api<BillSummary>("/bills/summary/", { query: { month } }) });
  const s = q.data;
  return (
    <div>
      <div className="mb-5 flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="previous"><ChevronLeftIcon className="ico" /></Button>
        <span className="min-w-36 text-center text-lg font-bold">{monthLabel(month)}</span>
        <Button variant="secondary" size="sm" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="next"><ChevronRightIcon className="ico" /></Button>
      </div>
      {q.isLoading || !s ? (
        <Loading />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label={t("bills.total")} value={taka(s.totals.billed)} />
            <Stat label={t("bills.collected")} value={taka(s.totals.paid)} tone="ok" />
            <Stat label={t("bills.due")} value={taka(s.totals.due)} tone={Number(s.totals.due) > 0 ? "bad" : undefined} />
            <Stat label={t("bills.to_confirm")} value={num(s.totals.pending_confirmation)} tone={s.totals.pending_confirmation ? "warn" : undefined} />
          </div>
          {s.rows.length === 0 ? (
            <Empty title={t("bills.none_month")}>{t("bills.none_month_sub")}</Empty>
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left">
                <thead className="border-b border-sand bg-sand-light/50 text-sm">
                  <tr>
                    <th className="px-4 py-2">{t("roles.tenant")}</th>
                    <th className="px-4 py-2">{t("bills.items")}</th>
                    <th className="px-4 py-2 text-right">{t("bills.total")}</th>
                    <th className="px-4 py-2 text-right">{t("bills.paid")}</th>
                    <th className="px-4 py-2 text-right">{t("bills.due")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand">
                  {s.rows.map((r) => (
                    <tr key={r.tenancy} className="align-top">
                      <td className="px-4 py-3">
                        <Link to={`/tenancies/${r.tenancy}?tab=bills`} className="font-semibold hover:text-door">{r.tenant_name}</Link>
                        <p className="text-xs text-wood-soft">{r.flat}</p>
                        {r.pending_confirmation > 0 && <p className="text-xs font-medium text-warn">{t("bills.n_to_confirm", { n: num(r.pending_confirmation) })}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {r.bills.map((b) => (
                            <Badge key={b.id} status={b.status}>
                              {t(`choices.bill_type.${b.bill_type}`)}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">{taka(r.billed)}</td>
                      <td className="px-4 py-3 text-right text-ok">{taka(r.paid)}</td>
                      <td className={`px-4 py-3 text-right font-bold ${Number(r.due) > 0 ? "text-bad" : "text-ok"}`}>{taka(r.due)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "ok" | "bad" | "warn" }) {
  const c = tone === "ok" ? "text-ok" : tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : "";
  return (
    <Card className="p-4">
      <p className="text-sm text-wood-soft">{label}</p>
      <p className={`text-xl font-bold ${c}`}>{value}</p>
    </Card>
  );
}

function TenantBills() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ["bills", "tenant"], queryFn: () => api<Paginated<Bill>>("/bills/", { query: { role: "tenant", page_size: 100 } }) });
  if (q.isLoading) return <Loading />;
  if (!q.data?.results.length) return <Empty title={t("bills.none")}>{t("bills.none_tenant")}</Empty>;
  return <BillList bills={q.data.results} showTenancy />;
}
