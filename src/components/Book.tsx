// Live order book (with depth bars and price grouping) and the trade tape, side by side as tabs.
import { useEffect, useMemo, useState } from "react";
import { book as fetchBook, subscribe, toBook, toTape, trades as fetchTrades, type Book, type Tape } from "../hl";
import { useStore } from "../store";
import { px5, sz, time } from "../format";

const ROWS = 11;

export function BookPanel({ coin, onPrice }: { coin: string; onPrice: (p: number) => void }) {
  const [tab, setTab] = useState<"book" | "trades">("book");
  const [sig, setSig] = useState<number>(5);
  const [b, setB] = useState<Book | null>(null);
  const [tape, setTape] = useState<Tape[]>([]);
  const [inCoin, setInCoin] = useState(false);
  const { byCoin } = useStore();
  const m = byCoin[coin];

  useEffect(() => {
    let alive = true;
    setB(null);
    fetchBook(coin, sig === 5 ? undefined : sig).then((x) => alive && setB(x)).catch(() => {});
    const off = subscribe(sig === 5 ? { type: "l2Book", coin } : { type: "l2Book", coin, nSigFigs: sig }, (d) => alive && setB(toBook(d as Parameters<typeof toBook>[0])));
    return () => { alive = false; off(); };
  }, [coin, sig]);

  useEffect(() => {
    let alive = true;
    setTape([]);
    fetchTrades(coin).then((t) => alive && setTape(t.slice(0, 60))).catch(() => {});
    const off = subscribe({ type: "trades", coin }, (d) => {
      if (!alive) return;
      const rows = (d as Parameters<typeof toTape>[0][]).map(toTape);
      setTape((v) => [...rows.reverse(), ...v].slice(0, 60));
    });
    return () => { alive = false; off(); };
  }, [coin]);

  const view = useMemo(() => {
    if (!b) return null;
    const cum = (ls: Book["bids"]) => { let t = 0; return ls.slice(0, ROWS).map((l) => ({ ...l, total: (t += inCoin ? l.sz : l.sz * l.px) })); };
    const asks = cum(b.asks), bids = cum(b.bids);
    const max = Math.max(asks.at(-1)?.total ?? 0, bids.at(-1)?.total ?? 0) || 1;
    const spread = b.asks[0] && b.bids[0] ? b.asks[0].px - b.bids[0].px : 0;
    return { asks: asks.reverse(), bids, max, spread, spreadPct: b.asks[0] ? spread / b.asks[0].px : 0 };
  }, [b, inCoin]);

  const dec = m?.szDecimals ?? 2;
  const unit = inCoin ? (m?.display ?? coin) : "USD";
  const amount = (l: { sz: number; px: number }) => (inCoin ? sz(l.sz, dec) : Math.round(l.sz * l.px).toLocaleString("en-US"));
  return (
    <section className="panel book-panel">
      <div className="tabs">
        <button className={tab === "book" ? "on" : ""} onClick={() => setTab("book")}>Order book</button>
        <button className={tab === "trades" ? "on" : ""} onClick={() => setTab("trades")}>Trades</button>
        {tab === "book" && <div className="book-tools">
          <select value={sig} onChange={(e) => setSig(+e.target.value)} aria-label="Group">{[5, 4, 3, 2].map((s) => <option key={s} value={s}>{s === 5 ? "Exact" : `${s} sig. figs`}</option>)}</select>
          <button className="ghost xs" onClick={() => setInCoin((v) => !v)}>{unit}</button>
        </div>}
      </div>
      {tab === "book" ? (
        <div className="book mono">
          <div className="book-head"><span>Price</span><span>Size ({unit})</span><span>Total</span></div>
          {!view ? <div className="skeleton-rows">{Array.from({ length: 12 }, (_, i) => <i key={i} />)}</div> : <>
            <div className="asks">{view.asks.map((l) => (
              <button key={l.px} className="row" onClick={() => onPrice(l.px)}>
                <i className="depth down" style={{ width: `${(l.total / view.max) * 100}%` }} />
                <span className="down">{px5(l.px)}</span><span>{amount(l)}</span><span>{inCoin ? sz(l.total, dec) : Math.round(l.total).toLocaleString("en-US")}</span>
              </button>))}</div>
            <div className="spread"><b className={m && m.mark >= m.prevDay ? "up" : "down"}>{m ? px5(m.mark) : "–"}</b><span>Spread {px5(view.spread)} ({(view.spreadPct * 100).toFixed(3)}%)</span></div>
            <div className="bids">{view.bids.map((l) => (
              <button key={l.px} className="row" onClick={() => onPrice(l.px)}>
                <i className="depth up" style={{ width: `${(l.total / view.max) * 100}%` }} />
                <span className="up">{px5(l.px)}</span><span>{amount(l)}</span><span>{inCoin ? sz(l.total, dec) : Math.round(l.total).toLocaleString("en-US")}</span>
              </button>))}</div>
          </>}
        </div>
      ) : (
        <div className="book tape mono">
          <div className="book-head"><span>Price</span><span>Size</span><span>Time</span></div>
          {tape.map((t) => (
            <div key={t.tid + ":" + t.time} className="row">
              <span className={t.side === "B" ? "up" : "down"}>{px5(t.px)}</span><span>{sz(t.sz, dec)}</span><span className="muted">{time(t.time)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
