import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { Badge, Card, Empty, Loading, PageTitle } from "../components/ui";
import { api } from "../lib/api";
import { date, taka } from "../lib/format";
import type { Paginated, Tenancy } from "../lib/types";

export function TenanciesPage() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ["tenancies"], queryFn: () => api<Paginated<Tenancy>>("/tenancies/") });
  return (
    <div>
      <PageTitle title={t("nav.tenancies")} sub={t("tenancy.list_sub")} />
      {q.isLoading ? (
        <Loading />
      ) : q.data?.results.length === 0 ? (
        <Empty title={t("tenancy.none")}>{t("tenancy.none_sub")}</Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {q.data?.results.map((x) => (
            <Link key={x.id} to={`/tenancies/${x.id}`}>
              <Card className="p-4 transition hover:shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      {x.building_name} - {x.flat_no}
                    </p>
                    <p className="text-sm text-wood-soft">{x.address}</p>
                  </div>
                  <Badge status={x.status} group="tenancy_status" />
                </div>
                <p className="mt-3 text-sm">
                  {x.am_landlord ? t("roles.tenant") : t("roles.landlord")}: <b>{x.am_landlord ? x.tenant.full_name : x.landlord.full_name}</b>
                </p>
                <p className="text-sm text-wood-soft">
                  {taka(x.monthly_rent)}/{t("listing.month")} · {date(x.start_date)}
                  {x.end_date ? ` → ${date(x.end_date)}` : ""}
                </p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
