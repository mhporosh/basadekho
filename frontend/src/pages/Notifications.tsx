import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { Button, Card, Empty, Loading, PageTitle } from "../components/ui";
import { api } from "../lib/api";
import { ago } from "../lib/format";
import { notificationLink, notificationText } from "../lib/notifications";
import type { Notification, Paginated } from "../lib/types";

export function NotificationsPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const nav = useNavigate();
  const q = useInfiniteQuery({
    queryKey: ["notifications", "all"],
    queryFn: ({ pageParam }) => api<Paginated<Notification>>("/notifications/", { query: { page: pageParam } }),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.next ? all.length + 1 : undefined),
  });
  const readAll = useMutation({
    mutationFn: () => api("/notifications/read-all/", { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const items = q.data?.pages.flatMap((p) => p.results) ?? [];
  const open = async (n: Notification) => {
    if (!n.read_at) await api(`/notifications/${n.id}/read/`, { method: "POST" });
    qc.invalidateQueries({ queryKey: ["notifications"] });
    nav(notificationLink(n));
  };
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title={t("nav.notifications")} action={<Button variant="secondary" size="sm" onClick={() => readAll.mutate()}>{t("notif.read_all")}</Button>} />
      {q.isLoading ? (
        <Loading />
      ) : items.length === 0 ? (
        <Empty title={t("notif.none")} />
      ) : (
        <Card className="divide-y divide-sand">
          {items.map((n) => (
            <button key={n.id} onClick={() => open(n)} className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-sand-light ${n.read_at ? "" : "bg-sand-light/60"}`}>
              <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-door"}`} />
              <span>
                <span className="block">{notificationText(n, t)}</span>
                <span className="text-xs text-wood-soft">{ago(n.created_at)}</span>
              </span>
            </button>
          ))}
        </Card>
      )}
      {q.hasNextPage && (
        <div className="mt-4 text-center">
          <Button variant="secondary" onClick={() => q.fetchNextPage()} loading={q.isFetchingNextPage}>{t("common.load_more")}</Button>
        </div>
      )}
    </div>
  );
}
