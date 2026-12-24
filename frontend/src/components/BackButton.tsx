import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";

/** Where "back" leads when the page was opened directly (a shared link, a new tab). */
function parentOf(path: string) {
  if (path.startsWith("/landlord/listings/")) return "/landlord/listings";
  if (path.startsWith("/tenancies/")) return "/tenancies";
  if (path.startsWith("/chat/")) return "/chat";
  if (path.startsWith("/profile/")) return "/profile";
  if (path === "/forgot-password") return "/login";
  return "/";
}

export function BackButton({ iconOnly, className = "" }: { iconOnly?: boolean; className?: string }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { pathname } = useLocation();
  // React Router numbers its history entries: above 0 there is an earlier page of this site to return to.
  const back = () => (window.history.state?.idx > 0 ? nav(-1) : nav(parentOf(pathname), { replace: true }));
  return (
    <button
      type="button"
      onClick={back}
      aria-label={t("common.back")}
      className={`group inline-flex shrink-0 items-center gap-1.5 rounded-full border border-sand bg-white text-sm font-medium text-wood-soft shadow-sm transition-colors hover:border-door/40 hover:text-door ${iconOnly ? "p-2" : "py-1.5 pl-2.5 pr-4"} ${className}`}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M15 5l-7 7 7 7" />
      </svg>
      {!iconOnly && t("common.back")}
    </button>
  );
}
