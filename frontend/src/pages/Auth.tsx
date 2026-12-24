import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";

import { LogoSlogan } from "../components/Logo";
import { Alert, Button, Card, Check, Field, Input, PasswordInput, useToast } from "../components/ui";
import { api, errorText, fieldErrors } from "../lib/api";
import { useAuth } from "../lib/auth";

/** Login / register card, shown inside the normal page layout (header with বাসা খুঁজুন). */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-md py-2 md:py-8">
      <Card className="p-6 md:p-8">
        <LogoSlogan className="mx-auto mb-6 h-auto w-full max-w-[17rem]" />
        {children}
      </Card>
    </div>
  );
}

export function LoginPage() {
  const { t } = useTranslation();
  const { user, login } = useAuth();
  const nav = useNavigate();
  // `phone` comes along from the register and forgotten-password pages.
  const state = useLocation().state as { from?: string; phone?: string } | null;
  const from = state?.from ?? "/";
  const [phone, setPhone] = useState(state?.phone ?? "");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={from} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await login(phone, password);
      nav(from, { replace: true });
    } catch (ex) {
      setErr(errorText(ex));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell>
      <h1 className="mb-1 text-2xl font-bold">{t("auth.login_title")}</h1>
      <p className="mb-6 text-wood-soft">{t("auth.login_sub")}</p>
      <form onSubmit={submit} className="space-y-4">
        {err && <Alert>{err}</Alert>}
        <Field label={t("auth.phone")}>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" required />
        </Field>
        <Field label={t("auth.password")}>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        <div className="text-right">
          <Link to="/forgot-password" state={{ from, phone }} className="text-sm font-medium text-door hover:underline">
            {t("auth.forgot")}
          </Link>
        </div>
        <Button className="w-full" loading={busy}>
          {t("auth.login")}
        </Button>
      </form>
      <p className="mt-6 text-center text-wood-soft">
        {t("auth.no_account")}{" "}
        <Link to="/register" state={{ from }} className="font-semibold text-door hover:underline">
          {t("auth.register")}
        </Link>
      </p>
    </Shell>
  );
}

export function RegisterPage() {
  const { t } = useTranslation();
  const { user, register } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from;
  const [f, setF] = useState({ phone: "", full_name: "", password: "", is_landlord: false, is_tenant: true });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setErrs({});
    try {
      const u = await register(f);
      toast(t("auth.registered"));
      nav("/login", { replace: true, state: { phone: u.phone, from: from ?? (u.is_landlord && !u.is_tenant ? "/landlord/properties" : "/") } });
    } catch (ex) {
      const fe = fieldErrors(ex);
      setErrs(fe);
      if (!Object.keys(fe).some((k) => k in f)) setErr(errorText(ex));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell>
      <h1 className="mb-6 text-2xl font-bold">{t("auth.register_title")}</h1>
      <form onSubmit={submit} className="space-y-4">
        {err && <Alert>{err}</Alert>}
        <Field label={t("auth.full_name")} error={errs.full_name}>
          <Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} autoComplete="name" required />
        </Field>
        <Field label={t("auth.phone")} error={errs.phone} hint={t("auth.phone_hint")}>
          <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" placeholder="01XXXXXXXXX" required />
        </Field>
        <Field label={t("auth.password")} error={errs.password} hint={t("auth.password_hint")}>
          <PasswordInput value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" minLength={8} required />
        </Field>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t("auth.i_am")}</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <Check label={t("roles.tenant")} checked={f.is_tenant} onChange={(e) => setF({ ...f, is_tenant: e.target.checked })} />
            <Check label={t("roles.landlord")} checked={f.is_landlord} onChange={(e) => setF({ ...f, is_landlord: e.target.checked })} />
          </div>
          {errs.non_field_errors && <p className="mt-1 text-sm text-bad">{errs.non_field_errors}</p>}
        </fieldset>
        <Button className="w-full" loading={busy}>
          {t("auth.register")}
        </Button>
      </form>
      <p className="mt-6 text-center text-wood-soft">
        {t("auth.have_account")}{" "}
        <Link to="/login" state={{ from }} className="font-semibold text-door hover:underline">
          {t("auth.login")}
        </Link>
      </p>
    </Shell>
  );
}

/** Until SMS codes work, the phone number alone is enough to set a new password (see PasswordResetView). */
export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const state = useLocation().state as { from?: string; phone?: string } | null;
  const [f, setF] = useState({ phone: state?.phone ?? "", new_password: "" });
  const m = useMutation({
    mutationFn: () => api("/auth/password/reset/", { body: f }),
    onSuccess: () => {
      toast(t("auth.reset_done"));
      nav("/login", { replace: true, state: { from: state?.from, phone: f.phone } });
    },
  });
  if (user) return <Navigate to="/profile/edit" replace />;
  const errs = fieldErrors(m.error);
  return (
    <Shell>
      <h1 className="mb-1 text-2xl font-bold">{t("auth.reset_title")}</h1>
      <p className="mb-6 text-wood-soft">{t("auth.reset_sub")}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          m.mutate();
        }}
        className="space-y-4"
      >
        {m.error && !errs.phone && !errs.new_password && <Alert>{errorText(m.error)}</Alert>}
        <Field label={t("auth.phone")} error={errs.phone}>
          <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" required />
        </Field>
        <Field label={t("profile.new_password")} error={errs.new_password} hint={t("auth.password_hint")}>
          <PasswordInput value={f.new_password} onChange={(e) => setF({ ...f, new_password: e.target.value })} autoComplete="new-password" minLength={8} required />
        </Field>
        <Button className="w-full" loading={m.isPending}>
          {t("profile.change_password")}
        </Button>
      </form>
      <p className="mt-6 text-center text-wood-soft">
        {t("auth.remembered")}{" "}
        <Link to="/login" state={{ from: state?.from, phone: f.phone }} replace className="font-semibold text-door hover:underline">
          {t("auth.login")}
        </Link>
      </p>
    </Shell>
  );
}
