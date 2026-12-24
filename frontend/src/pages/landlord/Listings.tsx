import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, StarIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { ListingCard } from "../../components/ListingCard";
import { Alert, Button, Card, ChoiceSelect, Empty, Field, Input, Loading, PageTitle, Select, Textarea, useToast } from "../../components/ui";
import { api, errorText, fieldErrors } from "../../lib/api";
import { today } from "../../lib/format";
import type { Flat, ListingDetail, ListingImage, Listing, Paginated } from "../../lib/types";

export function MyListingsPage() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ["listings", "mine"], queryFn: () => api<Paginated<Listing>>("/listings/", { query: { mine: 1 } }) });
  return (
    <div>
      <PageTitle
        title={t("nav.my_listings")}
        action={
          <Link to="/landlord/listings/new">
            <Button><PlusIcon className="ico" /> {t("properties.post_tolet")}</Button>
          </Link>
        }
      />
      {q.isLoading ? (
        <Loading />
      ) : q.data?.results.length === 0 ? (
        <Empty title={t("my_listings.none")}>{t("my_listings.none_sub")}</Empty>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {q.data?.results.map((l) => <ListingCard key={l.id} listing={l} showStatus />)}
        </div>
      )}
    </div>
  );
}

type Draft = { flat: number | ""; title: string; description: string; rent: string; advance: string; available_from: string; tenant_type: string; status: string };

export function ListingEditorPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const flats = useQuery({ queryKey: ["flats"], queryFn: () => api<Flat[]>("/flats/") });
  const existing = useQuery({ queryKey: ["listing", id], queryFn: () => api<ListingDetail>(`/listings/${id}/`), enabled: !!id });
  const [d, setD] = useState<Draft>({
    flat: params.get("flat") ? Number(params.get("flat")) : "",
    title: "",
    description: "",
    rent: "",
    advance: "",
    available_from: today(),
    tenant_type: "any",
    status: "active",
  });

  useEffect(() => {
    const l = existing.data;
    if (l) setD({ flat: l.flat.id, title: l.title, description: l.description, rent: l.rent, advance: l.advance, available_from: l.available_from, tenant_type: l.tenant_type, status: l.status });
  }, [existing.data]);

  const save = useMutation({
    mutationFn: () => api<ListingDetail>(id ? `/listings/${id}/` : "/listings/", { method: id ? "PATCH" : "POST", body: { ...d, advance: d.advance || 0 } }),
    onSuccess: (l) => {
      qc.invalidateQueries({ queryKey: ["listings"] });
      qc.invalidateQueries({ queryKey: ["flats"] });
      qc.setQueryData(["listing", String(l.id)], l);
      toast(t("common.saved"));
      if (!id) nav(`/landlord/listings/${l.id}/edit#photos`, { replace: true });
    },
  });

  if (flats.isLoading || (id && existing.isLoading)) return <Loading />;
  const errs = fieldErrors(save.error);
  const free = flats.data?.filter((f) => !f.open_listing || f.open_listing.id === Number(id)) ?? [];
  if (!id && flats.data?.length === 0)
    return (
      <Empty title={t("editor.no_flats")}>
        <Link to="/landlord/properties" className="text-door hover:underline">{t("editor.add_flat_first")}</Link>
      </Empty>
    );
  const rented = existing.data?.status === "rented";

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title={id ? t("editor.edit_title") : t("editor.new_title")} />
      <Card className="space-y-4 p-6">
        {save.error && <Alert>{errorText(save.error)}</Alert>}
        {rented && <Alert kind="info">{t("editor.rented_note")}</Alert>}
        <Field label={t("editor.flat")} error={errs.flat}>
          <Select
            value={d.flat}
            disabled={!!id}
            onChange={(e) => setD({ ...d, flat: Number(e.target.value) })}
          >
            <option value="" className="hint">{t("editor.choose_flat")}</option>
            {(id ? flats.data : free)?.map((f) => (
              <option key={f.id} value={f.id}>
                {f.building_name} - {f.flat_no}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("editor.title")} error={errs.title}>
          <Input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder={t("editor.title_ph")} maxLength={200} />
        </Field>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label={t("listing.rent")} error={errs.rent}>
            <Input type="number" min={0} step={500} value={d.rent} onChange={(e) => setD({ ...d, rent: e.target.value })} />
          </Field>
          <Field label={t("listing.advance")} error={errs.advance}>
            <Input type="number" min={0} step={500} value={d.advance} onChange={(e) => setD({ ...d, advance: e.target.value })} />
          </Field>
          <Field label={t("listing.available_from")} error={errs.available_from}>
            <Input type="date" value={d.available_from} onChange={(e) => setD({ ...d, available_from: e.target.value })} />
          </Field>
          <Field label={t("listing.for")}>
            <ChoiceSelect group="tenant_type" value={d.tenant_type} onChange={(e) => setD({ ...d, tenant_type: e.target.value })} />
          </Field>
          <Field label={t("editor.status")} error={errs.status} hint={t("editor.status_hint")}>
            <ChoiceSelect group="listing_status" only={rented ? ["rented"] : ["draft", "active", "paused"]} value={d.status} disabled={rented} onChange={(e) => setD({ ...d, status: e.target.value })} />
          </Field>
        </div>
        <Field label={t("listing.description")}>
          <Textarea rows={6} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} placeholder={t("editor.description_ph")} />
        </Field>
        <div className="flex justify-end gap-2">
          {id && (
            <Link to={`/listings/${id}`}>
              <Button variant="ghost">{t("editor.view")}</Button>
            </Link>
          )}
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={rented}>
            {id ? t("common.save") : t("editor.create")}
          </Button>
        </div>
      </Card>
      {id && existing.data && <Photos listing={existing.data} />}
    </div>
  );
}

const CAPTIONS = ["bedroom", "master_bedroom", "bathroom", "kitchen", "drawing", "dining", "balcony", "outside"];

function Photos({ listing }: { listing: ListingDetail }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const [files, setFiles] = useState<{ file: File; caption: string; url: string }[]>([]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["listing", String(listing.id)] });

  const upload = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      files.forEach((f) => {
        fd.append("image", f.file);
        fd.append("caption", f.caption);
      });
      return api(`/listings/${listing.id}/images/`, { form: fd });
    },
    onSuccess: () => {
      files.forEach((f) => URL.revokeObjectURL(f.url));
      setFiles([]);
      refresh();
      toast(t("editor.photos_added"));
    },
    onError: (e) => toast(errorText(e), "bad"),
  });
  const patch = useMutation({
    mutationFn: (p: Partial<ListingImage> & { id: number }) => api(`/listing-images/${p.id}/`, { method: "PATCH", body: p }),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: (imgId: number) => api(`/listing-images/${imgId}/`, { method: "DELETE" }), onSuccess: refresh });

  return (
    <Card className="mt-6 p-6" >
      <h2 id="photos" className="mb-1 text-lg font-bold">{t("editor.photos")}</h2>
      <p className="mb-4 text-sm text-wood-soft">{t("editor.photos_hint")}</p>
      <datalist id="captions">
        {CAPTIONS.map((c) => <option key={c} value={t(`captions.${c}`)} />)}
      </datalist>
      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
        {listing.images.map((im, i) => (
          <div key={im.id} className="overflow-hidden rounded-lg border border-sand bg-white">
            <img src={im.image} alt={im.caption} className="aspect-[4/3] w-full object-cover" />
            <div className="space-y-2 p-2">
              <Input list="captions" defaultValue={im.caption} placeholder={t("editor.caption")} onBlur={(e) => e.target.value !== im.caption && patch.mutate({ id: im.id, caption: e.target.value })} />
              <div className="flex justify-between text-sm">
                <button
                  disabled={i === 0}
                  className="text-wood-soft hover:text-door disabled:opacity-30"
                  onClick={() => {
                    // Cover first, the rest keep their order.
                    const order = [im, ...listing.images.filter((x) => x.id !== im.id)];
                    Promise.all(order.map((x, n) => x.sort_order !== n && api(`/listing-images/${x.id}/`, { method: "PATCH", body: { sort_order: n } }))).then(refresh);
                  }}
                >
                  {i === 0 ? <><StarIcon className="ico" fill="currentColor" /> {t("editor.cover")}</> : t("editor.make_cover")}
                </button>
                <button className="text-bad hover:underline" onClick={() => remove.mutate(im.id)}>{t("common.delete")}</button>
              </div>
            </div>
          </div>
        ))}
        {files.map((f, i) => (
          <div key={f.url} className="overflow-hidden rounded-lg border-2 border-dashed border-door/50 bg-white">
            <img src={f.url} alt="" className="aspect-[4/3] w-full object-cover" />
            <div className="flex gap-2 p-2">
              <Input list="captions" value={f.caption} placeholder={t("editor.caption")} onChange={(e) => setFiles(files.map((x, j) => (j === i ? { ...x, caption: e.target.value } : x)))} />
              <button className="px-2 text-bad" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={t("common.delete")}><XIcon className="ico" /></button>
            </div>
          </div>
        ))}
        <label className="flex aspect-[4/3] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-sand bg-sand-light/40 text-wood-soft hover:border-door hover:text-door">
          <PlusIcon className="h-8 w-8" />
          <span>{t("editor.add_photos")}</span>
          <input
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []).map((file) => ({ file, caption: "", url: URL.createObjectURL(file) }));
              setFiles([...files, ...picked]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {files.length > 0 && (
        <div className="mt-4 text-right">
          <Button onClick={() => upload.mutate()} loading={upload.isPending}>
            {t("editor.upload_n", { n: files.length })}
          </Button>
        </div>
      )}
    </Card>
  );
}
