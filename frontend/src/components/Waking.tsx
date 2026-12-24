import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";

import { API_ORIGIN, useServerStatus, wake } from "../lib/server";

/** Animated house, shown in place of the spinner while the server starts. */
export function Waking({ title }: { title?: string }) {
  const { t } = useTranslation();
  const slow = useServerStatus() === "slow";
  return (
    <div data-waking role="status" className="mx-auto flex max-w-md flex-col items-center px-4 py-10 text-center">
      <img src="/brand/waking.svg" alt="" className="h-32 w-32" />
      <p className="mt-5 text-lg font-semibold">{title ?? t("server.waking")}</p>
      <p className="mt-1 text-sm text-wood-soft">{t(slow ? "server.slow" : "server.waking_sub")}</p>
      <span className="mt-5 block h-1.5 w-48 overflow-hidden rounded-full bg-sand">
        <span className="block h-full w-2/5 animate-slide rounded-full bg-door" />
      </span>
    </div>
  );
}

/** Small note for pages that already show something; hidden when <Waking> is on the page. */
export function WakingNote() {
  const { t } = useTranslation();
  if (useServerStatus() === "up") return null;
  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-sand bg-cream py-1.5 pl-2 pr-4 text-sm font-medium shadow-lg [body:has([data-waking])_&]:hidden"
    >
      <img src="/brand/waking.svg" alt="" className="h-8 w-8" />
      {t("server.waking")}
    </div>
  );
}

/** /admin on the site: wakes the server behind our own screen, then opens the admin panel on it. */
export function AdminDoor() {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();
  useEffect(() => {
    let here = true;
    const path = pathname === "/admin" ? "/admin/" : pathname;
    void wake().then(() => here && window.location.replace(API_ORIGIN + path + search));
    return () => {
      here = false;
    };
  }, [pathname, search]);
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Waking title={t("server.opening_admin")} />
    </div>
  );
}
