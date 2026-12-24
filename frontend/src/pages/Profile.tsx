import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { PhotoCropper } from "../components/PhotoCropper";
import { Alert, Badge, Button, Card, Check, Field, Input, PasswordInput, PageTitle, useToast } from "../components/ui";
import { api, errorText } from "../lib/api";
import { useAuth, useMe } from "../lib/auth";
import type { User } from "../lib/types";

function Avatar({ user }: { user: User }) {
  return user.photo ? (
    <img src={user.photo} alt="" className="h-24 w-24 rounded-full object-cover" />
  ) : (
    <span className="flex h-24 w-24 items-center justify-center rounded-full bg-door text-4xl font-bold text-white">{user.full_name.slice(0, 1)}</span>
  );
}

export function ProfilePage() {
  const { t } = useTranslation();
  const me = useMe();
  const { logout } = useAuth();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageTitle title={t("nav.profile")} />
      <Card className="flex flex-wrap items-center gap-5 p-6">
        <Avatar user={me} />
        <div className="min-w-0 flex-1">
          <p className="break-words text-xl font-bold">{me.full_name}</p>
          <p className="text-wood-soft">
            {me.phone}{" "}
            {me.phone_verified ? (
              <span className="text-ok">✓ {t("profile.verified")}</span>
            ) : (
              PHONE_OTP && <span className="text-warn">{t("profile.not_verified")}</span>
            )}
          </p>
          <p className="mt-2 flex flex-wrap gap-2">
            {me.is_tenant && <Badge>{t("roles.tenant")}</Badge>}
            {me.is_landlord && <Badge>{t("roles.landlord")}</Badge>}
          </p>
        </div>
        <Link
          to="/profile/edit"
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-sand bg-white px-4 py-2 font-medium hover:bg-sand-light sm:w-auto"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4" />
          </svg>
          {t("common.edit")}
        </Link>
      </Card>
      {PHONE_OTP && !me.phone_verified && <VerifyPhone />}
      <div className="text-center">
        <Button variant="danger" onClick={logout}>{t("nav.logout")}</Button>
      </div>
    </div>
  );
}

export function ProfileEditPage() {
  const { t } = useTranslation();
  const me = useMe();
  const { setUser } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ full_name: me.full_name, is_landlord: me.is_landlord, is_tenant: me.is_tenant });
  const save = useMutation({
    mutationFn: () => api<User>("/auth/me/", { method: "PATCH", body: f }),
    onSuccess: (u) => {
      setUser(u);
      toast(t("common.saved"));
    },
  });
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageTitle title={t("profile.edit_title")} />
      <Card className="p-6">
        <PhotoPicker />
        <div className="space-y-4">
          {save.error && <Alert>{errorText(save.error)}</Alert>}
          <Field label={t("auth.full_name")}>
            <Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
          </Field>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">{t("auth.i_am")}</legend>
            <div className="flex gap-6">
              <Check label={t("roles.tenant")} checked={f.is_tenant} onChange={(e) => setF({ ...f, is_tenant: e.target.checked })} />
              <Check label={t("roles.landlord")} checked={f.is_landlord} onChange={(e) => setF({ ...f, is_landlord: e.target.checked })} />
            </div>
          </fieldset>
          <Button onClick={() => save.mutate()} loading={save.isPending}>{t("common.save")}</Button>
        </div>
      </Card>
      <PasswordCard />
    </div>
  );
}

/** The photo with a camera on it; picking a file opens the crop window, and confirming there uploads it. */
function PhotoPicker() {
  const { t } = useTranslation();
  const me = useMe();
  const { setUser } = useAuth();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const upload = async (photo: File) => {
    const form = new FormData();
    form.append("photo", photo);
    setUser(await api<User>("/auth/me/", { method: "PATCH", form }));
    toast(t("profile.photo_changed"));
  };
  return (
    <div className="mb-6 text-center">
      <label className="group inline-block cursor-pointer">
        <input
          type="file"
          accept="image/*"
          className="peer sr-only"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            e.target.value = ""; // so the same photo can be picked again
          }}
        />
        <span className="relative mx-auto block h-24 w-24 rounded-full outline-door peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2">
          {me.photo ? <Avatar user={me} /> : <span className="block h-full rounded-full bg-door" />}
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-wood/45 text-white transition-colors group-hover:bg-wood/65">
            <svg viewBox="0 0 24 24" className="h-9 w-9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
              <circle cx="12" cy="13.5" r="3.5" />
            </svg>
          </span>
        </span>
        <span className="mt-2 block text-sm font-medium text-door group-hover:underline">{t("profile.change_photo")}</span>
      </label>
      {file && <PhotoCropper file={file} onConfirm={upload} onClose={() => setFile(null)} />}
    </div>
  );
}

/** Phone verification needs an SMS gateway; until one is set up the live site hides it (VITE_PHONE_OTP=true turns it on). */
const PHONE_OTP = import.meta.env.DEV || import.meta.env.VITE_PHONE_OTP === "true";

function VerifyPhone() {
  const { t } = useTranslation();
  const { setUser } = useAuth();
  const [sent, setSent] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const request = useMutation({
    mutationFn: () => api<{ detail: string; debug_code?: string }>("/auth/otp/request/", { method: "POST" }),
    onSuccess: (r) => setSent(r.debug_code ?? ""),
  });
  const verify = useMutation({ mutationFn: () => api<User>("/auth/otp/verify/", { body: { code } }), onSuccess: setUser });
  return (
    <Card className="p-6">
      <h2 className="mb-1 text-lg font-bold">{t("profile.verify_title")}</h2>
      <p className="mb-4 text-wood-soft">{t("profile.verify_sub")}</p>
      {(request.error || verify.error) && <Alert>{errorText(request.error ?? verify.error)}</Alert>}
      {sent === null ? (
        <Button onClick={() => request.mutate()} loading={request.isPending}>{t("profile.send_code")}</Button>
      ) : (
        <div className="space-y-3">
          {sent && <Alert kind="info">{t("profile.dev_code", { code: sent })}</Alert>}
          <div className="flex gap-2">
            <Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} placeholder="______" className="max-w-40 tracking-[0.4em]" />
            <Button onClick={() => verify.mutate()} loading={verify.isPending} disabled={code.length !== 6}>{t("profile.verify")}</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function PasswordCard() {
  const { t } = useTranslation();
  const toast = useToast();
  const [f, setF] = useState({ old_password: "", new_password: "" });
  const m = useMutation({
    mutationFn: () => api("/auth/password/", { body: f }),
    onSuccess: () => {
      toast(t("profile.password_changed"));
      setF({ old_password: "", new_password: "" });
    },
  });
  return (
    <Card className="space-y-4 p-6">
      <h2 className="text-lg font-bold">{t("profile.change_password")}</h2>
      {m.error && <Alert>{errorText(m.error)}</Alert>}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t("profile.old_password")}>
          <PasswordInput value={f.old_password} onChange={(e) => setF({ ...f, old_password: e.target.value })} autoComplete="current-password" />
        </Field>
        <Field label={t("profile.new_password")}>
          <PasswordInput value={f.new_password} onChange={(e) => setF({ ...f, new_password: e.target.value })} autoComplete="new-password" minLength={8} />
        </Field>
      </div>
      <Button variant="secondary" onClick={() => m.mutate()} loading={m.isPending} disabled={!f.old_password || f.new_password.length < 8}>
        {t("profile.change_password")}
      </Button>
    </Card>
  );
}
