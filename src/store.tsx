// App state: the market list (refreshed every few seconds, it carries every mark and funding rate), the paper account
// (persisted in this browser), a one-second engine tick, and toasts for fills.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { markets as fetchMarkets, onConnection, type Market } from "./hl";
import { load, tick, newAccount, type Account, type Fill, type Result } from "./paper";

const KEY = "wick.paper.v1";
export type Toast = { id: number; tone: "good" | "bad" | "info"; title: string; body?: string };

type Store = {
  markets: Market[]; byCoin: Record<string, Market>; marks: Record<string, number>; online: boolean; loaded: boolean;
  account: Account; apply: (r: Result, okTitle?: string) => boolean; update: (f: (a: Account) => Account) => void; reset: () => void;
  toasts: Toast[]; toast: (t: Omit<Toast, "id">) => void; setMark: (coin: string, mark: number) => void;
};
const Ctx = createContext<Store | null>(null);
export const useStore = () => { const s = useContext(Ctx); if (!s) throw Error("no store"); return s; };

const readStored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const writeStored = (a: Account) => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* private mode */ } };

const kindTitle: Record<Fill["kind"], string> = { open: "Opened", add: "Added to", reduce: "Reduced", close: "Closed", flip: "Flipped", liquidation: "Liquidated", "take-profit": "Take-profit hit", "stop-loss": "Stop-loss hit" };

export function StoreProvider({ children }: { children: ReactNode }) {
  const [markets, setMarkets] = useState<Market[]>([]);
  const [live, setLive] = useState<Record<string, number>>({});
  const [wsUp, setWsUp] = useState(false);
  const [fresh, setFresh] = useState(0);
  const [clock, setClock] = useState(Date.now());
  const [account, setAccount] = useState<Account>(() => load(readStored()));
  const [toasts, setToasts] = useState<Toast[]>([]);
  const acct = useRef(account);
  acct.current = account;

  const toast = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setToasts((v) => [...v.slice(-3), { ...t, id }]);
    setTimeout(() => setToasts((v) => v.filter((x) => x.id !== id)), 5000);
  }, []);

  useEffect(() => {
    let stop = false;
    const pull = async () => { try { const m = await fetchMarkets(); if (!stop) { setMarkets(m); setFresh(Date.now()); } } catch { /* keep the last list */ } setClock(Date.now()); };
    pull();
    const t = setInterval(pull, 4000);
    const off = onConnection(setWsUp);
    return () => { stop = true; clearInterval(t); off(); };
  }, []);

  const online = wsUp || clock - fresh < 15_000;
  const byCoin = useMemo(() => Object.fromEntries(markets.map((m) => [m.coin, m])), [markets]);
  const marks = useMemo(() => ({ ...Object.fromEntries(markets.map((m) => [m.coin, m.mark])), ...live }), [markets, live]);
  const marksRef = useRef(marks); marksRef.current = marks;
  const fundRef = useRef<Record<string, number>>({});
  fundRef.current = useMemo(() => Object.fromEntries(markets.map((m) => [m.coin, m.funding])), [markets]);

  const commit = useCallback((a: Account) => { acct.current = a; setAccount(a); writeStored(a); }, []);

  useEffect(() => {
    if (!markets.length) return;
    const t = setInterval(() => {
      const { account: next, events } = tick(acct.current, marksRef.current, fundRef.current, Date.now());
      commit(next);
      for (const e of events) toast({ tone: e.kind === "liquidation" || e.pnl < 0 ? "bad" : "good", title: `${kindTitle[e.kind]} ${e.coin}`, body: `${e.size.toPrecision(4)} @ ${e.px.toPrecision(5)} · PnL ${e.pnl >= 0 ? "+" : ""}$${e.pnl.toFixed(2)}` });
    }, 1000);
    return () => clearInterval(t);
  }, [markets.length, commit, toast]);

  const apply = useCallback((r: Result, okTitle?: string) => {
    if (!r.ok) { toast({ tone: "bad", title: "Order rejected", body: r.error }); return false; }
    commit(r.account);
    const f = r.fills[0];
    if (f) toast({ tone: "good", title: okTitle ?? `${kindTitle[f.kind]} ${f.coin}`, body: r.fills.map((x) => `${x.dir === "buy" ? "Bought" : "Sold"} ${x.size.toPrecision(4)} @ ${x.px.toPrecision(5)}`).join(" · ") });
    else if (okTitle) toast({ tone: "info", title: okTitle });
    return true;
  }, [commit, toast]);

  const update = useCallback((f: (a: Account) => Account) => commit(f(acct.current)), [commit]);
  const reset = useCallback(() => { commit(newAccount()); toast({ tone: "info", title: "Paper account reset", body: "$10,000 to trade with." }); }, [commit, toast]);
  const setMark = useCallback((coin: string, mark: number) => setLive((v) => (v[coin] === mark ? v : { ...v, [coin]: mark })), []);

  const value = useMemo<Store>(() => ({ markets, byCoin, marks, online, loaded: markets.length > 0, account, apply, update, reset, toasts, toast, setMark }),
    [markets, byCoin, marks, online, account, apply, update, reset, toasts, toast, setMark]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
