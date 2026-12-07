// The market header: a searchable market switcher, then mark, oracle, 24h change, volume, open interest, funding and
// the countdown to the next hourly payment. Subscribes to the selected market's live context for a fresh mark.
import { useEffect, useMemo, useRef, useState } from "react";
import { nextFunding, subscribe } from "../hl";
import { useStore } from "../store";
import { compact, countdown, pct, px } from "../format";
import { CoinIcon } from "./CoinIcon";

export function MarketBar({ coin, onPick }: { coin: string; onPick: (c: string) => void }) {
  const { byCoin, setMark } = useStore();
  const m = byCoin[coin];
  const [now, setNow] = useState(Date.now());
  const [open, setOpen] = useState(false);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => subscribe({ type: "activeAssetCtx", coin }, (d) => {
    const mark = Number((d as { ctx?: { markPx?: string } }).ctx?.markPx);
    if (mark > 0) setMark(coin, mark);
  }), [coin, setMark]);
  const { marks } = useStore();
  const mark = marks[coin] ?? m?.mark;

  return (
    <div className="marketbar panel">
      <div className="picker-wrap">
        <button className="picker" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <CoinIcon coin={coin} size={30} />
          <span className="picker-name"><b>{m?.display ?? coin}-USD</b><small>Perpetual · {m?.maxLeverage ?? "–"}x</small></span>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" fill="none" /></svg>
        </button>
        {open && <Picker current={coin} onPick={(c) => { onPick(c); setOpen(false); }} onClose={() => setOpen(false)} />}
      </div>
      <div className="stats mono">
        <Stat label="Mark" value={px(mark)} big />
        <Stat label="Oracle" value={px(m?.oracle)} />
        <Stat label="24h change" value={m ? `${px(m.mark - m.prevDay)} / ${pct(m.change)}` : "–"} tone={m?.change} />
        <Stat label="24h volume" value={m ? compact(m.volume) : "–"} />
        <Stat label="Open interest" value={m ? compact(m.openInterest) : "–"} />
        <Stat label="Funding / 1h" value={m ? pct(m.funding, 4) : "–"} tone={m ? -m.funding : 0} />
        <Stat label="Next funding" value={countdown(nextFunding(now) - now)} />
        <Stat label="Annualised" value={m ? pct(m.funding * 24 * 365, 1) : "–"} tone={m ? -m.funding : 0} />
      </div>
    </div>
  );
}

function Stat({ label, value, tone, big }: { label: string; value: string; tone?: number; big?: boolean }) {
  return <div className={`stat ${big ? "big" : ""}`}><span>{label}</span><b className={tone === undefined ? "" : tone > 0 ? "up" : tone < 0 ? "down" : ""}>{value}</b></div>;
}

type Sort = "volume" | "change" | "funding" | "oi";
function Picker({ current, onPick, onClose }: { current: string; onPick: (c: string) => void; onClose: () => void }) {
  const { markets } = useStore();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"memes" | "all" | "fav">("memes");
  const [sort, setSort] = useState<Sort>("volume");
  const [favs, setFavs] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("wick.favs") || "[]"); } catch { return []; } });
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node) && !(e.target as HTMLElement).closest(".picker")) onClose(); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [onClose]);
  const toggleFav = (c: string) => setFavs((v) => { const n = v.includes(c) ? v.filter((x) => x !== c) : [...v, c]; try { localStorage.setItem("wick.favs", JSON.stringify(n)); } catch { /* ignore */ } return n; });
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const key: Record<Sort, (x: (typeof markets)[number]) => number> = { volume: (x) => x.volume, change: (x) => x.change, funding: (x) => Math.abs(x.funding), oi: (x) => x.openInterest };
    return markets.filter((m) => (s ? m.coin.toLowerCase().includes(s) || m.display.toLowerCase().includes(s) : tab === "memes" ? m.meme : tab === "fav" ? favs.includes(m.coin) : true))
      .sort((a, b) => key[sort](b) - key[sort](a)).slice(0, 80);
  }, [markets, q, tab, sort, favs]);
  return (
    <div className="picker-pop panel" ref={box}>
      <input autoFocus className="search" placeholder="Search markets" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="seg small">
        <button className={tab === "memes" ? "on" : ""} onClick={() => setTab("memes")}>Memes</button>
        <button className={tab === "fav" ? "on" : ""} onClick={() => setTab("fav")}>★ Favourites</button>
        <button className={tab === "all" ? "on" : ""} onClick={() => setTab("all")}>All</button>
      </div>
      <div className="picker-head mono">
        <span>Market</span>
        {(["volume", "change", "funding"] as Sort[]).map((k) => <button key={k} className={sort === k ? "on" : ""} onClick={() => setSort(k)}>{k === "volume" ? "Volume" : k === "change" ? "24h" : "Funding"}</button>)}
      </div>
      <div className="picker-list">
        {rows.map((m) => (
          <div key={m.coin} className={`picker-row ${m.coin === current ? "cur" : ""}`} onClick={() => onPick(m.coin)}>
            <button className={`star ${favs.includes(m.coin) ? "on" : ""}`} onClick={(e) => { e.stopPropagation(); toggleFav(m.coin); }} aria-label="Favourite">★</button>
            <CoinIcon coin={m.coin} size={20} />
            <span className="nm"><b>{m.display}</b><small>{m.maxLeverage}x</small></span>
            <span className="mono">{compact(m.volume)}</span>
            <span className={`mono ${m.change >= 0 ? "up" : "down"}`}>{pct(m.change)}</span>
            <span className={`mono ${m.funding <= 0 ? "up" : "down"}`}>{pct(m.funding, 4)}</span>
          </div>
        ))}
        {!rows.length && <p className="empty">No markets match.</p>}
      </div>
    </div>
  );
}
