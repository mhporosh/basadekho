import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Alert, Button, Card, Check, Field, Input, PageTitle, useToast } from "../components/ui";
import { api, errorText } from "../lib/api";
import { useAuth, useMe } from "../lib/auth";
import type { User } from "../lib/types";

export function ProfilePage() {
  const { t } = useTranslation();
  const me = useMe();
  const { setUser, logout } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ full_name: me.full_name, is_landlord: me.is_landlord, is_tenant: me.is_tenant });
  const save = useMutation({
    mutationFn: () => api<User>("/auth/me/", { method: "PATCH", body: f }),
    onSuccess: (u) => {
      setUser(u);
      toast(t("common.saved"));
    },
  });
  const photo = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append("photo", file);
      return api<User>("/auth/me/", { method: "PATCH", form: fd });
    },
    onSuccess: setUser,
    onError: (e) => toast(errorText(e), "bad"),
  });

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageTitle title={t("nav.profile")} />
      <Card className="p-6">
        <div className="mb-6 flex items-center gap-4">
          <label className="group relative cursor-pointer">
            {me.photo ? (
              <img src={me.photo} alt="" className="h-20 w-20 rounded-full object-cover" />
            ) : (
              <span className="flex h-20 w-20 items-center justify-center rounded-full bg-door text-3xl font-bold text-white">{me.full_name.slice(0, 1)}</span>
            )}
            <span className="absolute inset-0 hidden items-center justify-center rounded-full bg-wood/60 text-sm text-cream group-hover:flex">{t("profile.change_photo")}</span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && photo.mutate(e.target.files[0])} />
          </label>
          <div>
            <p className="text-xl font-bold">{me.full_name}</p>
            <p className="text-wood-soft">
              {me.phone}{" "}
              {me.phone_verified ? (
                <span className="text-ok">✓ {t("profile.verified")}</span>
              ) : (
                PHONE_OTP && <span className="text-warn">{t("profile.not_verified")}</span>
              )}
            </p>
          </div>
        </div>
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
      {PHONE_OTP && !me.phone_verified && <VerifyPhone />}
      <PasswordCard />
      <div className="text-center">
        <Button variant="danger" onClick={logout}>{t("nav.logout")}</Button>
      </div>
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
          <Input type="password" value={f.old_password} onChange={(e) => setF({ ...f, old_password: e.target.value })} autoComplete="current-password" />
        </Field>
        <Field label={t("profile.new_password")}>
          <Input type="password" value={f.new_password} onChange={(e) => setF({ ...f, new_password: e.target.value })} autoComplete="new-password" minLength={8} />
        </Field>
      </div>
      <Button variant="secondary" onClick={() => m.mutate()} loading={m.isPending} disabled={!f.old_password || f.new_password.length < 8}>
        {t("profile.change_password")}
      </Button>
    </Card>
  );
}
