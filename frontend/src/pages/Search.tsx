import { useInfiniteQuery } from "@tanstack/react-query";
import { MinusIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import { AreaPicker } from "../components/AreaPicker";
import { ListingCard } from "../components/ListingCard";
import { Button, Check, ChoiceSelect, Empty, Field, Input, Loading, Select } from "../components/ui";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { num } from "../lib/format";
import type { Listing, Paginated } from "../lib/types";

const FILTER_KEYS = ["area", "q", "min_rent", "max_rent", "bedrooms", "tenant_type", "available_by", "gas_type", "has_lift", "has_generator", "has_parking", "has_guard", "ordering"];

export function SearchPage() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const [params, setParams] = useSearchParams();
  const [more, setMore] = useState(false);
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? ""]));

  const set = (k: string, v: string | number | null | boolean) => {
    const next = new URLSearchParams(params);
    if (v === null || v === "" || v === false) next.delete(k);
    else next.set(k, String(v));
    setParams(next, { replace: true });
  };

  const q = useInfiniteQuery({
    queryKey: ["listings", "search", filters],
    queryFn: ({ pageParam }) => api<Paginated<Listing>>("/listings/", { query: { ...filters, page: pageParam } }),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.next ? all.length + 1 : undefined),
  });
  const items = q.data?.pages.flatMap((p) => p.results) ?? [];
  const count = q.data?.pages[0]?.count ?? 0;

  return (
    <div>
      <section className="mb-6 overflow-hidden rounded-2xl bg-sand-light px-6 py-8 md:px-10">
        <h1 className="text-2xl font-bold md:text-3xl">{t("search.hero")}</h1>
        <p className="mt-1 text-wood-soft">{t("search.hero_sub")}</p>
        {!user && !loading && (
          <p className="mt-2 text-sm">
            {t("search.landlord_cta")}{" "}
            <Link to="/register" className="font-semibold text-door hover:underline">{t("search.landlord_cta_link")}</Link>
          </p>
        )}
        <div className="mt-5 space-y-3">
          <div className="flex flex-col gap-2 md:flex-row">
            <Input
              className="md:flex-1"
              placeholder={t("search.q_placeholder")}
              defaultValue={filters.q}
              onKeyDown={(e) => e.key === "Enter" && set("q", (e.target as HTMLInputElement).value)}
              onBlur={(e) => set("q", e.target.value)}
            />
            <ChoiceSelect group="tenant_type" empty={t("search.any_tenant")} value={filters.tenant_type} onChange={(e) => set("tenant_type", e.target.value)} className="md:w-48" />
            <Select value={filters.bedrooms} onChange={(e) => set("bedrooms", e.target.value)} className="md:w-40">
              <option value="" className="hint">{t("search.bedrooms")}</option>
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {t("search.beds_plus", { n: num(n) })}
                </option>
              ))}
            </Select>
          </div>
          <AreaPicker value={filters.area ? Number(filters.area) : null} onChange={(id) => set("area", id)} />
          <button onClick={() => setMore((m) => !m)} className="text-sm font-medium text-door hover:underline">
            {more ? <MinusIcon className="ico" /> : <PlusIcon className="ico" />} {more ? t("search.less_filters") : t("search.more_filters")}
          </button>
          {more && (
            <div className="grid gap-3 rounded-xl bg-white/60 p-4 md:grid-cols-4">
              <Field label={t("search.min_rent")}>
                <Input type="number" min={0} step={500} defaultValue={filters.min_rent} onBlur={(e) => set("min_rent", e.target.value)} />
              </Field>
              <Field label={t("search.max_rent")}>
                <Input type="number" min={0} step={500} defaultValue={filters.max_rent} onBlur={(e) => set("max_rent", e.target.value)} />
              </Field>
              <Field label={t("search.available_by")}>
                <Input type="date" value={filters.available_by} onChange={(e) => set("available_by", e.target.value)} />
              </Field>
              <Field label={t("flat.gas_type")}>
                <ChoiceSelect group="gas_type" empty={t("common.any")} value={filters.gas_type} onChange={(e) => set("gas_type", e.target.value)} />
              </Field>
              <div className="flex flex-wrap gap-x-6 gap-y-2 md:col-span-4">
                {(["has_lift", "has_generator", "has_parking", "has_guard"] as const).map((k) => (
                  <Check key={k} label={t(`building.${k}`)} checked={filters[k] === "true"} onChange={(e) => set(k, e.target.checked)} />
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="shrink-0 text-wood-soft">{q.isSuccess && t("search.count", { n: num(count) })}</p>
        <Select value={filters.ordering} onChange={(e) => set("ordering", e.target.value)} className="w-auto">
          <option value="">{t("search.sort_new")}</option>
          <option value="rent">{t("search.sort_cheap")}</option>
          <option value="-rent">{t("search.sort_costly")}</option>
          <option value="available_from">{t("search.sort_soon")}</option>
        </Select>
      </div>

      {q.isLoading ? (
        <Loading />
      ) : items.length === 0 ? (
        <Empty title={t("search.none")}>{t("search.none_sub")}</Empty>
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((l) => (
              <ListingCard key={l.id} listing={l} />
            ))}
          </div>
          {q.hasNextPage && (
            <div className="mt-8 text-center">
              <Button variant="secondary" onClick={() => q.fetchNextPage()} loading={q.isFetchingNextPage}>
                {t("common.load_more")}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function SavedPage() {
  const { t } = useTranslation();
  const q = useInfiniteQuery({
    queryKey: ["listings", "saved"],
    queryFn: ({ pageParam }) => api<Paginated<Listing>>("/listings/saved/", { query: { page: pageParam } }),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.next ? all.length + 1 : undefined),
  });
  const items = q.data?.pages.flatMap((p) => p.results) ?? [];
  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">{t("nav.saved")}</h1>
      {q.isLoading ? (
        <Loading />
      ) : items.length === 0 ? (
        <Empty title={t("saved.none")}>{t("saved.none_sub")}</Empty>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((l) => (
            <ListingCard key={l.id} listing={l} showStatus={l.status !== "active"} />
          ))}
        </div>
      )}
    </div>
  );
}
