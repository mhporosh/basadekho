import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HouseIcon, PlusIcon, UserIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { AreaPicker } from "../../components/AreaPicker";
import { Alert, Badge, Button, Card, Check, ChoiceSelect, Empty, Field, Input, Loading, Modal, PageTitle, useToast } from "../../components/ui";
import { api, errorText, fieldErrors } from "../../lib/api";
import { areaText, num } from "../../lib/format";
import type { Building, Flat } from "../../lib/types";

export function PropertiesPage() {
  const { t } = useTranslation();
  const buildings = useQuery({ queryKey: ["buildings"], queryFn: () => api<Building[]>("/buildings/") });
  const flats = useQuery({ queryKey: ["flats"], queryFn: () => api<Flat[]>("/flats/") });
  const [editBuilding, setEditBuilding] = useState<Building | "new" | null>(null);
  const [editFlat, setEditFlat] = useState<{ flat?: Flat; building: Building } | null>(null);

  if (buildings.isLoading || flats.isLoading) return <Loading />;

  return (
    <div>
      <PageTitle
        title={t("nav.properties")}
        sub={t("properties.sub")}
        action={<Button onClick={() => setEditBuilding("new")}><PlusIcon className="ico" /> {t("properties.add_building")}</Button>}
      />
      {buildings.data?.length === 0 && (
        <Empty title={t("properties.none")}>
          <p>{t("properties.none_sub")}</p>
          <Button className="mt-4" onClick={() => setEditBuilding("new")}><PlusIcon className="ico" /> {t("properties.add_building")}</Button>
        </Empty>
      )}
      <div className="space-y-6">
        {buildings.data?.map((b) => (
          <Card key={b.id} className="overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-sand bg-sand-light/50 px-5 py-4">
              <div>
                <h2 className="text-lg font-bold"><HouseIcon className="ico text-door" /> {b.name}</h2>
                <p className="text-sm text-wood-soft">
                  {b.address}, {areaText(b.area_path, 3)} · {t("building.floors_n", { n: num(b.total_floors) })}
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setEditBuilding(b)}>{t("common.edit")}</Button>
                <Button size="sm" onClick={() => setEditFlat({ building: b })}><PlusIcon className="ico" /> {t("properties.add_flat")}</Button>
              </div>
            </div>
            <div className="divide-y divide-sand">
              {flats.data?.filter((f) => f.building === b.id).map((f) => (
                <div key={f.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
                  <div className="min-w-40">
                    <p className="font-semibold">{t("flat.flat_no")} {f.flat_no}</p>
                    <p className="text-sm text-wood-soft">
                      {t("flat.floor_n", { n: num(f.floor) })} · {t("listing.beds", { n: num(f.bedrooms) })}
                      {f.size_sqft ? ` · ${num(f.size_sqft)} ${t("listing.sqft")}` : ""}
                    </p>
                  </div>
                  <div className="flex-1 text-sm">
                    {f.current_tenancy ? (
                      <Link to={`/tenancies/${f.current_tenancy.id}`} className="hover:underline">
                        <UserIcon className="ico" /> {f.current_tenancy.tenant_name} <Badge status={f.current_tenancy.status} group="tenancy_status" />
                      </Link>
                    ) : (
                      <span className="text-wood-soft">{t("properties.vacant")}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {f.open_listing ? (
                      <Link to={`/listings/${f.open_listing.id}`}>
                        <Button size="sm" variant="ghost">
                          {t("properties.post")} <Badge status={f.open_listing.status} group="listing_status" />
                        </Button>
                      </Link>
                    ) : (!f.current_tenancy || f.current_tenancy.status === "notice_given") && (
                      <Link to={`/landlord/listings/new?flat=${f.id}`}>
                        <Button size="sm" variant="secondary"><PlusIcon className="ico" /> {t("properties.post_tolet")}</Button>
                      </Link>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setEditFlat({ flat: f, building: b })}>{t("common.edit")}</Button>
                  </div>
                </div>
              ))}
              {flats.data?.filter((f) => f.building === b.id).length === 0 && (
                <p className="px-5 py-4 text-wood-soft">{t("properties.no_flats")}</p>
              )}
            </div>
          </Card>
        ))}
      </div>
      {editBuilding && <BuildingModal building={editBuilding === "new" ? undefined : editBuilding} onClose={() => setEditBuilding(null)} />}
      {editFlat && <FlatModal {...editFlat} onClose={() => setEditFlat(null)} />}
    </div>
  );
}

function BuildingModal({ building, onClose }: { building?: Building; onClose(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({
    name: building?.name ?? "",
    address: building?.address ?? "",
    area: building?.area ?? (null as number | null),
    total_floors: building?.total_floors ?? 1,
    has_lift: building?.has_lift ?? false,
    has_guard: building?.has_guard ?? false,
    has_generator: building?.has_generator ?? false,
    has_parking: building?.has_parking ?? false,
  });
  const m = useMutation({
    mutationFn: () =>
      api(building ? `/buildings/${building.id}/` : "/buildings/", { method: building ? "PATCH" : "POST", body: f }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["buildings"] });
      toast(t("common.saved"));
      onClose();
    },
  });
  const del = useMutation({
    mutationFn: () => api(`/buildings/${building!.id}/`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["buildings"] });
      qc.invalidateQueries({ queryKey: ["flats"] });
      onClose();
    },
    onError: (e) => toast(errorText(e), "bad"),
  });
  const errs = fieldErrors(m.error);
  return (
    <Modal open onClose={onClose} title={building ? t("properties.edit_building") : t("properties.add_building")} wide>
      <div className="space-y-4">
        {m.error && !Object.keys(errs).length && <Alert>{errorText(m.error)}</Alert>}
        <div className="grid gap-4 md:grid-cols-2">
          <Field label={t("building.name")} error={errs.name}>
            <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t("building.name_ph")} />
          </Field>
          <Field label={t("building.total_floors")} error={errs.total_floors}>
            <Input type="number" min={1} value={f.total_floors} onChange={(e) => setF({ ...f, total_floors: Number(e.target.value) })} />
          </Field>
        </div>
        <Field label={t("building.area")} error={errs.area} hint={t("building.area_hint")}>
          <AreaPicker value={f.area} initialPath={building?.area_path} onChange={(area) => setF({ ...f, area })} requireLeaf />
        </Field>
        <Field label={t("building.address")} error={errs.address}>
          <Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder={t("building.address_ph")} />
        </Field>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {(["has_lift", "has_guard", "has_generator", "has_parking"] as const).map((k) => (
            <Check key={k} label={t(`building.${k}`)} checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} />
          ))}
        </div>
        <div className="flex justify-between gap-2 pt-2">
          {building ? (
            <Button variant="danger" onClick={() => confirm(t("common.confirm_delete")) && del.mutate()} loading={del.isPending}>
              {t("common.delete")}
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
            <Button onClick={() => m.mutate()} loading={m.isPending}>{t("common.save")}</Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function FlatModal({ flat, building, onClose }: { flat?: Flat; building: Building; onClose(): void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({
    building: building.id,
    flat_no: flat?.flat_no ?? "",
    floor: flat?.floor ?? 1,
    size_sqft: flat?.size_sqft ?? ("" as number | ""),
    bedrooms: flat?.bedrooms ?? 2,
    bathrooms: flat?.bathrooms ?? 1,
    balconies: flat?.balconies ?? 0,
    has_drawing: flat?.has_drawing ?? false,
    has_dining: flat?.has_dining ?? true,
    gas_type: flat?.gas_type ?? "line",
  });
  const m = useMutation({
    mutationFn: () =>
      api(flat ? `/flats/${flat.id}/` : "/flats/", {
        method: flat ? "PATCH" : "POST",
        body: { ...f, size_sqft: f.size_sqft === "" ? null : f.size_sqft },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["flats"] });
      qc.invalidateQueries({ queryKey: ["buildings"] });
      toast(t("common.saved"));
      onClose();
    },
  });
  const del = useMutation({
    mutationFn: () => api(`/flats/${flat!.id}/`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["flats"] });
      onClose();
    },
    onError: (e) => toast(errorText(e), "bad"),
  });
  const errs = fieldErrors(m.error);
  const n = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value === "" ? "" : Number(e.target.value) });
  return (
    <Modal open onClose={onClose} title={`${building.name}: ${flat ? t("properties.edit_flat") : t("properties.add_flat")}`} wide>
      <div className="space-y-4">
        {m.error && <Alert>{errorText(m.error)}</Alert>}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <Field label={t("flat.flat_no")} error={errs.flat_no}>
            <Input value={f.flat_no} onChange={(e) => setF({ ...f, flat_no: e.target.value })} placeholder="4A" />
          </Field>
          <Field label={t("flat.floor")} error={errs.floor}>
            <Input type="number" min={0} max={building.total_floors} value={f.floor} onChange={n("floor")} />
          </Field>
          <Field label={t("flat.size_sqft")}>
            <Input type="number" min={0} value={f.size_sqft} onChange={n("size_sqft")} />
          </Field>
          <Field label={t("flat.bedrooms")}>
            <Input type="number" min={0} value={f.bedrooms} onChange={n("bedrooms")} />
          </Field>
          <Field label={t("flat.bathrooms")}>
            <Input type="number" min={0} value={f.bathrooms} onChange={n("bathrooms")} />
          </Field>
          <Field label={t("flat.balconies")}>
            <Input type="number" min={0} value={f.balconies} onChange={n("balconies")} />
          </Field>
          <Field label={t("flat.gas_type")}>
            <ChoiceSelect group="gas_type" value={f.gas_type} onChange={(e) => setF({ ...f, gas_type: e.target.value })} />
          </Field>
        </div>
        <div className="flex gap-6">
          <Check label={t("flat.has_drawing")} checked={f.has_drawing} onChange={(e) => setF({ ...f, has_drawing: e.target.checked })} />
          <Check label={t("flat.has_dining")} checked={f.has_dining} onChange={(e) => setF({ ...f, has_dining: e.target.checked })} />
        </div>
        <div className="flex justify-between gap-2 pt-2">
          {flat ? (
            <Button variant="danger" onClick={() => confirm(t("common.confirm_delete")) && del.mutate()} loading={del.isPending}>
              {t("common.delete")}
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
            <Button onClick={() => m.mutate()} loading={m.isPending}>{t("common.save")}</Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
