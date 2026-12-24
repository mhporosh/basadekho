import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CameraIcon, CheckCheckIcon, CheckIcon, PhoneIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import { BackButton } from "../components/BackButton";
import { Badge, Button, Empty, Loading, Spinner } from "../components/ui";
import { api, errorText } from "../lib/api";
import { useMe } from "../lib/auth";
import { ago, date, time } from "../lib/format";
import { useSocket, useSocketEvent } from "../lib/socket";
import type { Conversation, Message } from "../lib/types";

export function ChatPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const convs = useQuery({ queryKey: ["conversations"], queryFn: () => api<Conversation[]>("/conversations/") });
  const active = convs.data?.find((c) => c.id === Number(id));

  return (
    <div className="grid h-[calc(100vh-11rem)] min-h-[480px] overflow-hidden rounded-2xl border border-sand bg-white/70 md:grid-cols-[320px_1fr]">
      <aside className={`overflow-y-auto border-r border-sand ${id ? "hidden md:block" : ""}`}>
        <div className="flex items-center gap-3 border-b border-sand px-4 py-3">
          <BackButton iconOnly />
          <h1 className="text-lg font-bold">{t("nav.chat")}</h1>
        </div>
        {convs.isLoading && <Loading />}
        {convs.data?.length === 0 && <p className="p-6 text-center text-wood-soft">{t("chat.none")}</p>}
        {convs.data?.map((c) => (
          <Link
            key={c.id}
            to={`/chat/${c.id}`}
            replace={!!id} // switching between chats must not pile up steps for the back button
            className={`flex gap-3 border-b border-sand/60 px-4 py-3 hover:bg-sand-light ${c.id === Number(id) ? "bg-sand-light" : ""}`}
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-door font-bold text-white">{c.other_party.full_name.slice(0, 1)}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold">{c.other_party.full_name}</span>
                {c.last_message && <span className="shrink-0 text-xs text-wood-soft">{ago(c.last_message.created_at)}</span>}
              </span>
              <span className="block truncate text-xs text-wood-soft">{c.listing_title}</span>
              <span className="flex items-center justify-between gap-2">
                <span className={`truncate text-sm ${c.unread_count ? "font-semibold" : "text-wood-soft"}`}>
                  {!c.last_message ? (
                    t("chat.start")
                  ) : c.last_message.has_image && !c.last_message.body ? (
                    <><CameraIcon className="ico mr-1" />{t("chat.photo")}</>
                  ) : (
                    c.last_message.body
                  )}
                </span>
                {c.unread_count > 0 && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-door" />}
              </span>
            </span>
          </Link>
        ))}
      </aside>
      <section className={`flex min-h-0 min-w-0 flex-col ${id ? "" : "hidden md:flex"}`}>
        {active ? <Thread conv={active} /> : id && convs.isLoading ? <Loading /> : <div className="m-auto p-6"><Empty title={t("chat.pick")} /></div>}
      </section>
    </div>
  );
}

function Thread({ conv }: { conv: Conversation }) {
  const { t } = useTranslation();
  const me = useMe();
  const qc = useQueryClient();
  const { send } = useSocket();
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [err, setErr] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  const lastTyping = useRef(0);
  const key = ["messages", conv.id];

  const q = useQuery({
    queryKey: key,
    queryFn: () => api<{ results: Message[]; has_more: boolean }>(`/conversations/${conv.id}/messages/`),
  });
  const messages = q.data?.results ?? [];

  const markRead = () => api(`/conversations/${conv.id}/read/`, { method: "POST" }).then(() => qc.invalidateQueries({ queryKey: ["conversations"] }));
  useEffect(() => {
    if (conv.unread_count) markRead();
  }, [conv.id, conv.unread_count]); // eslint-disable-line react-hooks/exhaustive-deps

  // Braces matter: newer browsers return a Promise from scrollIntoView, and React would treat it as a cleanup.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length, typing]);

  useSocketEvent((e) => {
    if (e.type === "message" && e.message.conversation === conv.id) {
      qc.setQueryData<{ results: Message[]; has_more: boolean }>(key, (old) =>
        old && !old.results.some((m) => m.id === e.message.id) ? { ...old, results: [...old.results, e.message] } : old,
      );
      setTyping(false);
      if (e.message.sender !== me.id) markRead();
    }
    if (e.type === "read" && e.conversation === conv.id && e.reader !== me.id) {
      qc.setQueryData<{ results: Message[]; has_more: boolean }>(key, (old) =>
        old ? { ...old, results: old.results.map((m) => (m.sender === me.id && !m.read_at ? { ...m, read_at: e.read_at } : m)) } : old,
      );
    }
    if (e.type === "typing" && e.conversation === conv.id) {
      setTyping(true);
      window.setTimeout(() => setTyping(false), 3000);
    }
  });

  const post = useMutation({
    mutationFn: (fd: FormData) => api<Message>(`/conversations/${conv.id}/messages/`, { form: fd }),
    onSuccess: (m) => {
      setErr("");
      qc.setQueryData<{ results: Message[]; has_more: boolean }>(key, (old) =>
        old && !old.results.some((x) => x.id === m.id) ? { ...old, results: [...old.results, m] } : old,
      );
    },
    onError: (e) => setErr(errorText(e)),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const fd = new FormData();
    fd.append("body", text.trim());
    post.mutate(fd);
    setText("");
  };

  let lastDay = "";
  return (
    <>
      <header className="flex items-center gap-3 border-b border-sand px-4 py-3">
        <BackButton iconOnly className="md:hidden" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{conv.other_party.full_name}</p>
          <Link to={`/listings/${conv.listing}`} className="block truncate text-sm text-door hover:underline">{conv.listing_title}</Link>
        </div>
        {conv.listing_status !== "active" && <Badge status={conv.listing_status} group="listing_status" />}
        <a href={`tel:${conv.other_party.phone}`} aria-label={conv.other_party.phone} title={conv.other_party.phone}>
          <Button size="sm" variant="secondary"><PhoneIcon className="ico" /></Button>
        </a>
      </header>
      <div className="flex-1 space-y-2 overflow-y-auto bg-cream/60 px-4 py-4">
        {q.isLoading && <Loading />}
        {messages.map((m) => {
          const mine = m.sender === me.id;
          const day = date(m.created_at);
          const sep = day !== lastDay;
          lastDay = day;
          return (
            <div key={m.id}>
              {sep && <p className="my-3 text-center text-xs text-wood-soft">{day}</p>}
              <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[75%] rounded-2xl px-3.5 py-2 shadow-sm ${mine ? "rounded-br-md bg-wood text-cream" : "rounded-bl-md border border-sand bg-white"}`}>
                  {m.image && (
                    <a href={m.image} target="_blank" rel="noreferrer">
                      <img src={m.image} alt="" className="mb-1 max-h-60 rounded-lg" />
                    </a>
                  )}
                  {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                  <p className={`mt-0.5 text-right text-[11px] ${mine ? "text-cream/70" : "text-wood-soft"}`}>
                    {time(m.created_at)} {mine && (m.read_at ? <CheckCheckIcon className="ico" /> : <CheckIcon className="ico" />)}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
        {typing && <p className="text-sm italic text-wood-soft">{t("chat.typing", { name: conv.other_party.full_name })}</p>}
        <div ref={bottom} />
      </div>
      {err && <p className="px-4 text-sm text-bad">{err}</p>}
      <form onSubmit={submit} className="flex items-end gap-2 border-t border-sand bg-white/80 p-3">
        <label className="shrink-0 cursor-pointer rounded-full p-2 text-door transition-colors hover:bg-door/10" title={t("chat.photo")}>
          <CameraIcon className="h-6 w-6" />
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const fd = new FormData();
              fd.append("image", f);
              fd.append("body", "");
              post.mutate(fd);
              e.target.value = "";
            }}
          />
        </label>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (Date.now() - lastTyping.current > 2000) {
              lastTyping.current = Date.now();
              send({ type: "typing", conversation: conv.id });
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) submit(e);
          }}
          rows={1}
          placeholder={t("chat.placeholder")}
          className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-sand bg-white px-3 py-2 focus:border-door focus:outline-none"
        />
        <Button disabled={!text.trim() || post.isPending}>{post.isPending ? <Spinner small /> : t("chat.send")}</Button>
      </form>
    </>
  );
}
