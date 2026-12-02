// Messaging between the projector (host), phones and the presenter remote.
// Online: Supabase Realtime "broadcast" channel (no database tables needed).
// Local:  BroadcastChannel (all tabs in the same browser on one computer) — for testing/rehearsal.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type Msg = { t: string; [k: string]: any };
export interface Transport {
  mode: "local" | "online";
  send(m: Msg): void;
  on(fn: (m: Msg) => void): () => void;
  ready: Promise<void>;
  close(): void;
}

const SB_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SB_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const ONLINE = !!(SB_URL && SB_KEY);

export function connect(code: string): Transport {
  return ONLINE ? supabaseTransport(code) : localTransport(code);
}

function localTransport(code: string): Transport {
  const bc = new BroadcastChannel("nsa-" + code);
  const fns = new Set<(m: Msg) => void>();
  bc.onmessage = (e) => fns.forEach((f) => f(e.data));
  return {
    mode: "local",
    send: (m) => bc.postMessage(m),
    on: (fn) => { fns.add(fn); return () => fns.delete(fn); },
    ready: Promise.resolve(),
    close: () => bc.close(),
  };
}

let client: SupabaseClient | null = null;
function supabaseTransport(code: string): Transport {
  client ||= createClient(SB_URL!, SB_KEY!, { realtime: { params: { eventsPerSecond: 50 } } });
  const ch = client.channel("nsa-" + code, { config: { broadcast: { self: false, ack: false } } });
  const fns = new Set<(m: Msg) => void>();
  ch.on("broadcast", { event: "m" }, ({ payload }) => fns.forEach((f) => f(payload as Msg)));
  let subscribed = false;
  const queue: Msg[] = [];
  const ready = new Promise<void>((resolve) => {
    ch.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        subscribed = true;
        queue.splice(0).forEach((m) => ch.send({ type: "broadcast", event: "m", payload: m }));
        resolve();
      }
    });
  });
  return {
    mode: "online",
    send: (m) => { if (subscribed) ch.send({ type: "broadcast", event: "m", payload: m }); else queue.push(m); },
    on: (fn) => { fns.add(fn); return () => fns.delete(fn); },
    ready,
    close: () => { client?.removeChannel(ch); },
  };
}

// ---------- small shared helpers ----------
export const qs = () => new URLSearchParams(location.search);

/** Presenter key: read once from ?k=, then hidden from the address bar (students can see the projector!)
 *  and kept in this tab's sessionStorage so a reload still works. */
export function presenterKey(code: string): string {
  const store = "nsa-k-" + code;
  const u = new URL(location.href);
  const k = u.searchParams.get("k");
  if (k) {
    sessionStorage.setItem(store, k);
    u.searchParams.delete("k");
    history.replaceState(null, "", u.pathname + u.search + u.hash);
    return k;
  }
  return sessionStorage.getItem(store) || "";
}

/** Base URL students use to join (QR code). Override with VITE_PUBLIC_URL, e.g. for a LAN address. */
export const PUBLIC_URL = ((import.meta.env.VITE_PUBLIC_URL as string | undefined) || location.origin).replace(/\/+$/, "");
export const IS_LOCALHOST = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(PUBLIC_URL).hostname);
export function randomCode(n = 4) {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  return Array.from({ length: n }, () => A[Math.floor(Math.random() * A.length)]).join("");
}
export function randomId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
