import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";

import { refreshAccess, socketUrl, tokens } from "./api";
import { useAuth } from "./auth";
import { wake } from "./server";

/** Everything the server pushes over /ws/ (see backend chat/consumers.py). */
export type SocketEvent =
  | { type: "message"; message: import("./types").Message }
  | { type: "read"; conversation: number; reader: number; read_at: string }
  | { type: "typing"; conversation: number; user: number }
  | { type: "notification"; notification: import("./types").Notification }
  | { type: "pong" };

type Listener = (e: SocketEvent) => void;
type SocketCtx = { send(data: object): boolean; subscribe(fn: Listener): () => void };

const Ctx = createContext<SocketCtx | null>(null);

export function SocketProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const ws = useRef<WebSocket | null>(null);
  const listeners = useRef(new Set<Listener>());

  useEffect(() => {
    if (!user) return;
    let stopped = false;
    let retry = 0;
    let timer: number | undefined;
    let ping: number | undefined;

    const connect = () => {
      const access = tokens.get()?.access;
      if (!access || stopped) return;
      const sock = new WebSocket(socketUrl(access));
      ws.current = sock;
      sock.onopen = () => {
        retry = 0;
        ping = window.setInterval(() => sock.readyState === 1 && sock.send('{"type":"ping"}'), 25000);
      };
      sock.onmessage = (m) => {
        const e = JSON.parse(m.data) as SocketEvent;
        if (e.type === "notification") {
          qc.invalidateQueries({ queryKey: ["notifications"] });
          // Most notifications mean some list changed (requests, bills, papers...).
          qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "notifications" && q.queryKey[0] !== "messages" });
        }
        if (e.type === "message" || e.type === "read") qc.invalidateQueries({ queryKey: ["conversations"] });
        listeners.current.forEach((fn) => fn(e));
      };
      sock.onclose = async (ev) => {
        window.clearInterval(ping);
        if (stopped) return;
        if (ev.code === 1006) await wake(); // dropped or refused: the server may be asleep
        if (stopped) return;
        if (ev.code === 4401 || ev.code === 1006) await refreshAccess();
        if (stopped) return;
        retry = Math.min(retry + 1, 6);
        timer = window.setTimeout(connect, 1000 * 2 ** retry);
      };
    };
    connect();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.clearInterval(ping);
      ws.current?.close();
      ws.current = null;
    };
  }, [user?.id, qc]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo<SocketCtx>(() => ({
    send(data) {
      if (ws.current?.readyState !== WebSocket.OPEN) return false;
      ws.current.send(JSON.stringify(data));
      return true;
    },
    subscribe(fn) {
      listeners.current.add(fn);
      return () => {
        listeners.current.delete(fn);
      };
    },
  }), []);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSocket() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSocket outside SocketProvider");
  return c;
}

export function useSocketEvent(fn: Listener) {
  const { subscribe } = useSocket();
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => subscribe((e) => ref.current(e)), [subscribe]);
}
