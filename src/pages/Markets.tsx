import { useMemo, useState } from "react";
import { useStore } from "../store";
import type { Market } from "../hl";
import { compact, pct, px } from "../format";
import { CoinIcon } from "../components/CoinIcon";

type Key = "display" | "mark" | "change" | "volume" | "openInterest" | "funding" | "maxLeverage";
const COLS: [Key, string][] = [["display", "Market"], ["mark", "Price"], ["change", "24h"], ["volume", "24h volume"], ["openInterest", "Open interest"], ["funding", "Funding 1h"], ["maxLeverage", "Max lev."]];

export function Markets({ go }: { go: (p: string) => void }) {
  const { markets, loaded } = useStore();
  const [tab, setTab] = useState<"memes" | "all">("memes");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ k: Key; desc: boolean }>({ k: "volume", desc: true });
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = markets.filter((m) => (s ? m.coin.toLowerCase().includes(s) : tab === "all" || m.meme));
    const v = (m: Market) => m[sort.k];
    return list.sort((a, b) => { const x = v(a), y = v(b); const c = typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number); return sort.desc ? -c : c; });
  }, [markets, tab, q, sort]);
  const memes = markets.filter((m) => m.meme);
  const top = (f: (m: Market) => number) => [...memes].sort((a, b) => f(b) - f(a)).slice(0, 3);

  return (
    <div className="page">
      <header className="page-head row">
        <div><span className="eyebrow">Markets</span><h1>Every meme perp, live</h1><p className="muted">Prices, funding and open interest straight from Hyperliquid's order books, refreshed every few seconds.</p></div>
      </header>
      {loaded && (
        <div className="movers">
          <Mover title="Top gainers · 24h" rows={top((m) => m.change)} go={go} val={(m) => <span className="up">{pct(m.change)}</span>} />
          <Mover title="Most traded · 24h" rows={top((m) => m.volume)} go={go} val={(m) => compact(m.volume)} />
          <Mover title="Highest funding · 1h" rows={top((m) => Math.abs(m.funding))} go={go} val={(m) => <span className={m.funding > 0 ? "down" : "up"}>{pct(m.funding, 4)}</span>} />
        </div>
      )}
      <div className="panel">
        <div className="table-tools">
          <div className="seg small"><button className={tab === "memes" ? "on" : ""} onClick={() => setTab("memes")}>Memes <em>{memes.length}</em></button><button className={tab === "all" ? "on" : ""} onClick={() => setTab("all")}>All <em>{markets.length}</em></button></div>
          <input className="search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="table-wrap">
          <table className="mono markets-table">
            <thead><tr>{COLS.map(([k, l]) => <th key={k}><button className={sort.k === k ? "on" : ""} onClick={() => setSort((s) => ({ k, desc: s.k === k ? !s.desc : k !== "display" }))}>{l}{sort.k === k ? (sort.desc ? " ↓" : " ↑") : ""}</button></th>)}<th /></tr></thead>
            <tbody>
              {!loaded && Array.from({ length: 10 }, (_, i) => <tr key={i} className="skeleton"><td colSpan={8}><i /></td></tr>)}
              {rows.map((m) => (
                <tr key={m.coin} onClick={() => go(`/trade/${m.coin}`)} className="click">
                  <td><span className="mkt"><CoinIcon coin={m.coin} size={22} /><b>{m.display}</b>{m.meme && <span className="tag">meme</span>}</span></td>
                  <td>{px(m.mark)}</td>
                  <td className={m.change >= 0 ? "up" : "down"}>{pct(m.change)}</td>
                  <td>{compact(m.volume)}</td>
                  <td>{compact(m.openInterest)}</td>
                  <td className={m.funding > 0 ? "down" : "up"}>{pct(m.funding, 4)}</td>
                  <td>{m.maxLeverage}x</td>
                  <td><span className="btn xs">Trade</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Mover({ title, rows, go, val }: { title: string; rows: Market[]; go: (p: string) => void; val: (m: Market) => React.ReactNode }) {
  return (
    <div className="panel mover">
      <h4>{title}</h4>
      {rows.map((m) => <button key={m.coin} onClick={() => go(`/trade/${m.coin}`)}><CoinIcon coin={m.coin} size={20} /><b>{m.display}</b><span className="mono">{val(m)}</span></button>)}
    </div>
  );
}
