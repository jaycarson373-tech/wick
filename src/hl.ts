// Market data from Hyperliquid's public API: the perp universe with live contexts (mark, oracle, funding, open
// interest, volume), candles, the L2 book and the tape. REST for snapshots, one shared WebSocket for live updates.
// Nothing here needs a key or a wallet.
const INFO = "https://api.hyperliquid.xyz/info";
const WS = "wss://api.hyperliquid.xyz/ws";

export type Market = {
  coin: string; display: string; maxLeverage: number; szDecimals: number;
  mark: number; oracle: number; mid: number; prevDay: number; change: number;
  volume: number; openInterest: number; funding: number; premium: number; meme: boolean;
};
export type Level = { px: number; sz: number; n: number };
export type Book = { bids: Level[]; asks: Level[]; time: number };
export type Tape = { px: number; sz: number; side: "B" | "A"; time: number; tid: number };
export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
export type Interval = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";

/** Memecoin perps get their own tab. The k- prefix means the contract is quoted per 1,000 tokens. */
export const MEMES = new Set(["DOGE", "kPEPE", "kSHIB", "kBONK", "WIF", "kFLOKI", "BOME", "POPCAT", "TURBO", "BRETT", "MEME", "kNEIRO", "GOAT",
  "MOODENG", "PNUT", "PENGU", "FARTCOIN", "SPX", "TRUMP", "MELANIA", "PUMP", "PURR", "MEW", "kLUNC", "USELESS", "CASHCAT", "GRIFFAIN", "AIXBT", "HMSTR", "NOT", "PEOPLE", "CHIP"]);

export const display = (coin: string) => (/^k[A-Z]/.test(coin) ? `${coin.slice(1)} (1k)` : coin);

async function info<T>(body: unknown): Promise<T> {
  const r = await fetch(INFO, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw Error(`Hyperliquid answered ${r.status}`);
  return r.json() as Promise<T>;
}

type Universe = { universe: { name: string; maxLeverage: number; szDecimals: number; isDelisted?: boolean }[] };
type Ctx = { funding: string; openInterest: string; prevDayPx: string; dayNtlVlm: string; premium: string | null; oraclePx: string; markPx: string; midPx: string | null };

export function toMarkets([meta, ctxs]: [Universe, Ctx[]]): Market[] {
  const out: Market[] = [];
  meta.universe.forEach((u, i) => {
    const c = ctxs[i];
    if (!c || u.isDelisted) return;
    const mark = +c.markPx, prevDay = +c.prevDayPx;
    out.push({ coin: u.name, display: display(u.name), maxLeverage: u.maxLeverage, szDecimals: u.szDecimals, mark, oracle: +c.oraclePx, mid: +(c.midPx ?? c.markPx),
      prevDay, change: prevDay ? mark / prevDay - 1 : 0, volume: +c.dayNtlVlm, openInterest: +c.openInterest * +c.oraclePx, funding: +c.funding, premium: +(c.premium ?? 0), meme: MEMES.has(u.name) });
  });
  return out;
}

export const markets = async () => toMarkets(await info<[Universe, Ctx[]]>({ type: "metaAndAssetCtxs" }));

const MS: Record<Interval, number> = { "1m": 60e3, "5m": 300e3, "15m": 900e3, "1h": 3600e3, "4h": 14400e3, "1d": 86400e3 };
export async function candles(coin: string, interval: Interval, bars = 400): Promise<Candle[]> {
  const end = Date.now();
  const rows = await info<{ t: number; o: string; h: string; l: string; c: string; v: string }[]>({ type: "candleSnapshot", req: { coin, interval, startTime: end - bars * MS[interval], endTime: end } });
  return rows.map(toCandle);
}
export const toCandle = (r: { t: number; o: string; h: string; l: string; c: string; v: string }): Candle =>
  ({ time: Math.floor(r.t / 1000), open: +r.o, high: +r.h, low: +r.l, close: +r.c, volume: +r.v });

type RawBook = { levels: [{ px: string; sz: string; n: number }[], { px: string; sz: string; n: number }[]]; time: number };
export const toBook = (b: RawBook): Book => ({ bids: b.levels[0].map(lv), asks: b.levels[1].map(lv), time: b.time });
const lv = (l: { px: string; sz: string; n: number }): Level => ({ px: +l.px, sz: +l.sz, n: l.n });
export const book = async (coin: string, nSigFigs?: number) => toBook(await info<RawBook>({ type: "l2Book", coin, ...(nSigFigs ? { nSigFigs } : {}) }));

type RawTrade = { px: string; sz: string; side: "B" | "A"; time: number; tid: number };
export const toTape = (t: RawTrade): Tape => ({ px: +t.px, sz: +t.sz, side: t.side, time: t.time, tid: t.tid });
export const trades = async (coin: string) => (await info<RawTrade[]>({ type: "recentTrades", coin })).map(toTape);

// ---------------------------------------------------------------- one shared socket, refcounted subscriptions
type Sub = { type: "l2Book"; coin: string; nSigFigs?: number } | { type: "trades"; coin: string } | { type: "candle"; coin: string; interval: Interval } | { type: "activeAssetCtx"; coin: string } | { type: "allMids" };
type Handler = (data: unknown) => void;
const keyOf = (s: Sub) => JSON.stringify(s);
const channelKey = (channel: string, data: any): string[] => {
  if (channel === "l2Book") return [`l2Book:${data.coin}`];
  if (channel === "trades") return [`trades:${data[0]?.coin}`];
  if (channel === "candle") return [`candle:${data.s}:${data.i}`];
  if (channel === "activeAssetCtx") return [`activeAssetCtx:${data.coin}`];
  if (channel === "allMids") return ["allMids"];
  return [];
};
const routeOf = (s: Sub) => (s.type === "candle" ? `candle:${s.coin}:${s.interval}` : s.type === "allMids" ? "allMids" : `${s.type}:${s.coin}`);

let socket: WebSocket | null = null;
let open = false;
let retry = 0;
const subs = new Map<string, { sub: Sub; handlers: Set<Handler> }>();
const listeners = new Set<(up: boolean) => void>();
let pinger: ReturnType<typeof setInterval> | null = null;

function send(m: unknown) { if (socket && open) socket.send(JSON.stringify(m)); }
function connect() {
  if (socket) return;
  socket = new WebSocket(WS);
  socket.onopen = () => {
    open = true; retry = 0; listeners.forEach((f) => f(true));
    for (const { sub } of subs.values()) send({ method: "subscribe", subscription: sub });
    pinger = setInterval(() => send({ method: "ping" }), 30_000);
  };
  socket.onmessage = (ev) => {
    let m: { channel?: string; data?: unknown };
    try { m = JSON.parse(String(ev.data)); } catch { return; }
    if (!m.channel || m.channel === "subscriptionResponse" || m.channel === "pong") return;
    for (const route of channelKey(m.channel, m.data))
      for (const { sub, handlers } of subs.values()) if (routeOf(sub) === route) handlers.forEach((h) => h(m.data));
  };
  socket.onclose = () => {
    open = false; socket = null; listeners.forEach((f) => f(false));
    if (pinger) clearInterval(pinger);
    if (subs.size) setTimeout(connect, Math.min(15_000, 500 * 2 ** retry++));
  };
  socket.onerror = () => socket?.close();
}

/** Subscribe to a live feed. Returns the unsubscribe function. */
export function subscribe(sub: Sub, handler: Handler) {
  const k = keyOf(sub);
  let entry = subs.get(k);
  if (!entry) { entry = { sub, handlers: new Set() }; subs.set(k, entry); send({ method: "subscribe", subscription: sub }); }
  entry.handlers.add(handler);
  connect();
  return () => {
    const e = subs.get(k);
    if (!e) return;
    e.handlers.delete(handler);
    if (!e.handlers.size) { subs.delete(k); send({ method: "unsubscribe", subscription: sub }); }
  };
}
export function onConnection(f: (up: boolean) => void) { listeners.add(f); f(open); return () => { listeners.delete(f); }; }

/** Next hourly funding time (Hyperliquid pays funding every hour on the hour). */
export const nextFunding = (now = Date.now()) => Math.ceil((now + 1) / 3600e3) * 3600e3;
