import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BellIcon, MenuIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";

import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ago } from "../lib/format";
import { notificationLink, notificationText } from "../lib/notifications";
import type { Conversation, Notification, Paginated } from "../lib/types";
import { BackButton } from "./BackButton";
import { Logo } from "./Logo";
import { WakingNote } from "./Waking";

/** Unread count on a header icon. */
function Count({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-door px-1 text-xs font-bold text-white">
      {n > 99 ? "99+" : new Intl.NumberFormat("bn-BD").format(n)}
    </span>
  );
}

function ChatLink() {
  const { t } = useTranslation();
  const { data } = useQuery({ queryKey: ["conversations"], queryFn: () => api<Conversation[]>("/conversations/") });
  return (
    <NavLink
      to="/chat"
      aria-label={t("nav.chat")}
      title={t("nav.chat")}
      className={({ isActive }) => `relative rounded-lg p-2 text-cream ${isActive ? "bg-white/15" : "hover:bg-white/10"}`}
    >
      {/* Drawn for this site in Lucide's style (every other icon is from lucide-react, which has no messenger bubble). */}
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 3C6.9 3 3 6.7 3 11.4c0 2.6 1.2 4.8 3.1 6.3V21l3-1.6c.9.25 1.9.4 2.9.4 5.1 0 9-3.7 9-8.4S17.1 3 12 3Z" />
        <path d="M7.6 13.3l2.9-3 2.8 2.1 3.1-3" />
      </svg>
      <Count n={(data ?? []).reduce((s, c) => s + c.unread_count, 0)} />
    </NavLink>
  );
}

function Bell() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const count = useQuery({
    queryKey: ["notifications", "count"],
    queryFn: () => api<{ count: number }>("/notifications/unread-count/"),
  });
  const list = useQuery({
    queryKey: ["notifications", "recent"],
    queryFn: () => api<Paginated<Notification>>("/notifications/"),
    enabled: open,
  });
  useEffect(() => {
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const go = async (n: Notification) => {
    setOpen(false);
    if (!n.read_at) {
      await api(`/notifications/${n.id}/read/`, { method: "POST" });
      qc.invalidateQueries({ queryKey: ["notifications"] });
    }
    nav(notificationLink(n));
  };

  return (
    <div className="relative" ref={box}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-lg p-2 text-cream hover:bg-white/10"
        aria-label={t("nav.notifications")}
      >
        <BellIcon className="h-6 w-6" />
        <Count n={count.data?.count ?? 0} />
      </button>
      {open && (
        // On phones it spans the screen under the header; hung from the bell it would run off the left edge.
        <div className="fixed inset-x-3 top-16 z-40 mt-2 overflow-hidden sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:w-80 rounded-xl border border-sand bg-cream text-wood shadow-xl">
          <div className="flex items-center justify-between border-b border-sand px-4 py-2">
            <span className="font-semibold">{t("nav.notifications")}</span>
            <Link to="/notifications" onClick={() => setOpen(false)} className="text-sm text-door hover:underline">
              {t("common.see_all")}
            </Link>
          </div>
          <div className="max-h-[min(24rem,70dvh)] overflow-y-auto">
            {list.data?.results.length === 0 && <p className="px-4 py-6 text-center text-wood-soft">{t("notif.none")}</p>}
            {list.data?.results.slice(0, 8).map((n) => (
              <button
                key={n.id}
                onClick={() => go(n)}
                className={`block w-full border-b border-sand/60 px-4 py-3 text-left hover:bg-sand-light ${n.read_at ? "" : "bg-sand-light/60"}`}
              >
                <span className="block text-sm">{notificationText(n, t)}</span>
                <span className="text-xs text-wood-soft">{ago(n.created_at)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Phone menu: slides in from the right over half the page; the other half is blurred (styles: .drawer in index.css). */
function SideMenu({ open, onClose, children }: { open: boolean; onClose(): void; children: ReactNode }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  useEffect(() => {
    // Wide screens have the links in the header, so a turned tablet must not stay behind an open menu.
    const wide = window.matchMedia("(min-width: 64rem)");
    wide.addEventListener("change", onClose);
    return () => wide.removeEventListener("change", onClose);
  }, [onClose]);
  return (
    // Any click closes it: a link, logout, the cross, or the blurred half (which is the dialog's backdrop).
    <dialog ref={ref} onClose={onClose} onClick={onClose} aria-label={t("nav.menu")} className="drawer bg-wood text-cream">
      <div className="flex justify-end p-2.5">
        <button className="rounded-lg p-2 hover:bg-white/10" aria-label={t("nav.close_menu")}>
          <XIcon className="h-6 w-6" />
        </button>
      </div>
      <nav className="flex flex-col gap-1 px-3 pb-6">{children}</nav>
    </dialog>
  );
}

export function Layout() {
  const { t } = useTranslation();
  // Logged-out visitors get the same layout with only search and login links.
  const { user: me, loading, logout } = useAuth();
  const here = useLocation();
  const [menu, setMenu] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);

  const links: { to: string; label: string; show: boolean }[] = [
    { to: "/", label: t("nav.search"), show: true },
    { to: "/saved", label: t("nav.saved"), show: !!me?.is_tenant },
    { to: "/landlord/properties", label: t("nav.properties"), show: !!me?.is_landlord },
    { to: "/landlord/listings", label: t("nav.my_listings"), show: !!me?.is_landlord },
    { to: "/requests", label: t("nav.requests"), show: !!me },
    { to: "/tenancies", label: t("nav.tenancies"), show: !!me },
    { to: "/bills", label: t("nav.bills"), show: !!me },
  ];
  // On the login, register and forgotten-password pages, keep the page the visitor came from; elsewhere, come back here.
  const onLogin = here.pathname === "/login";
  const onRegister = here.pathname === "/register";
  const back = onLogin || onRegister || here.pathname === "/forgot-password" ? (here.state ?? { from: "/" }) : { from: here.pathname + here.search };
  const navCls = ({ isActive }: { isActive: boolean }) =>
    `flex items-center whitespace-nowrap rounded-lg px-3 py-2 font-medium ${isActive ? "bg-white/15 text-white" : "text-cream/85 hover:bg-white/10 hover:text-white"}`;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 bg-wood bg-[repeating-linear-gradient(100deg,rgb(255_255_255/0.025)_0_2px,transparent_2px_9px)] shadow-md">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5 max-[359px]:gap-1 max-[359px]:px-2">
          <Link to="/" className="shrink-0">
            <Logo light />
          </Link>
          <nav className="ml-4 hidden flex-1 items-center gap-1 lg:flex">
            {links.filter((l) => l.show).map((l) => (
              <NavLink key={l.to} to={l.to} end={l.to === "/"} className={navCls}>
                {l.label}
              </NavLink>
            ))}
          </nav>
          {me ? (
            <div className="ml-auto flex items-center sm:gap-1">
              <ChatLink />
              <Bell />
              <Link to="/profile" className="flex items-center gap-2 rounded-lg px-1 py-1.5 text-cream sm:px-2 hover:bg-white/10" title={t("nav.profile")}>
                {me.photo ? (
                  <img src={me.photo} alt="" className="h-8 w-8 rounded-full object-cover" />
                ) : (
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-door font-bold text-white">{me.full_name.slice(0, 1)}</span>
                )}
                <span className="hidden max-w-32 truncate md:inline">{me.full_name}</span>
              </Link>
              <button onClick={() => setMenu(true)} className="rounded-lg p-2 text-cream hover:bg-white/10 lg:hidden" aria-label={t("nav.menu")} aria-expanded={menu}>
                <MenuIcon className="h-6 w-6" />
              </button>
            </div>
          ) : (
            !loading && (
              <div className="ml-auto flex items-center gap-2">
                {/* On phones the nav bar is hidden; on login/register there is room for বাসা খুঁজুন here. */}
                {(onLogin || onRegister) && (
                  <Link to="/" className="whitespace-nowrap rounded-lg px-3 py-2 font-medium text-cream hover:bg-white/10 lg:hidden">
                    {t("nav.search")}
                  </Link>
                )}
                {!onLogin && (
                  <Link to="/login" state={back} className="whitespace-nowrap rounded-lg px-3 py-2 font-medium text-cream hover:bg-white/10">
                    {t("auth.login")}
                  </Link>
                )}
                {!onRegister && (
                  <Link to="/register" state={back} className="whitespace-nowrap rounded-lg bg-door px-3 py-2 font-medium text-white hover:bg-door-dark">
                    {t("auth.register")}
                  </Link>
                )}
              </div>
            )
          )}
        </div>
      </header>
      {me && (
        <SideMenu open={menu} onClose={closeMenu}>
          {links.filter((l) => l.show).map((l) => (
            <NavLink key={l.to} to={l.to} end={l.to === "/"} className={navCls}>
              {l.label}
            </NavLink>
          ))}
          <button onClick={logout} className="mt-2 border-t border-white/10 px-3 pb-2 pt-4 text-left font-medium text-cream/85 hover:text-white">
            {t("nav.logout")}
          </button>
        </SideMenu>
      )}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
        {/* Chat fills the screen, so its back buttons sit in its own headers. */}
        {here.pathname !== "/" && !here.pathname.startsWith("/chat") && <BackButton className="mb-4" />}
        <Outlet />
      </main>
      <footer className="border-t border-sand bg-sand-light/50 py-6 text-center text-sm text-wood-soft">
        <p>
          <span className="font-semibold text-wood">{t("app.name")}</span> · {t("app.tagline")}
        </p>
      </footer>
      <WakingNote />
    </div>
  );
}
