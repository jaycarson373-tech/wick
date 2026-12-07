// The order ticket: market or limit, long or short, size in USD or coins, leverage up to the market's max, reduce-only
// and TP/SL, with the estimated liquidation price, margin and fee before you submit. Market orders fill against a
// fresh copy of the live book.
import { useEffect, useMemo, useState } from "react";
import { book as fetchBook } from "../hl";
import { useStore } from "../store";
import { FEES, MIN_ORDER_USD, equity, liqPrice, marginUsed, marketOrder, mmrFor, placeLimit, setTpSl, upnl, type Position } from "../paper";
import { floorTo, pct, px, usd } from "../format";

export function OrderPanel({ coin, price, onPriceUsed, side }: { coin: string; price: number | null; onPriceUsed: () => void; side?: { dir: "buy" | "sell"; n: number } }) {
  const { byCoin, marks, account, apply, update, reset } = useStore();
  const m = byCoin[coin];
  const mark = marks[coin] ?? m?.mark ?? 0;
  const maxLev = m?.maxLeverage ?? 3;
  const [type, setType] = useState<"market" | "limit">("market");
  const [dir, setDir] = useState<"buy" | "sell">("buy");
  const [limit, setLimit] = useState("");
  const [amount, setAmount] = useState("");
  const [inUsd, setInUsd] = useState(true);
  const [lev, setLev] = useState(() => Math.min(5, maxLev));
  const [reduceOnly, setReduceOnly] = useState(false);
  const [withTpSl, setWithTpSl] = useState(false);
  const [tp, setTp] = useState("");
  const [sl, setSl] = useState("");
  const [busy, setBusy] = useState(false);

  const loadedLev = m?.maxLeverage;
  useEffect(() => { if (loadedLev) setLev(Math.min(5, loadedLev)); }, [coin, loadedLev]);
  useEffect(() => { setAmount(""); setLimit(""); setTp(""); setSl(""); }, [coin]);
  useEffect(() => { if (side) setDir(side.dir); }, [side]);
  useEffect(() => { if (price) { setType("limit"); setLimit(String(price)); onPriceUsed(); } }, [price, onPriceUsed]);

  const entryPx = type === "limit" ? Number(limit) || 0 : mark;
  const dec = m?.szDecimals ?? 2;
  const size = useMemo(() => {
    const a = Number(amount) || 0;
    return floorTo(inUsd ? (entryPx ? a / entryPx : 0) : a, dec);
  }, [amount, inUsd, entryPx, dec]);
  const value = size * entryPx;
  const margin = value / lev;
  const fee = value * (type === "market" ? FEES.taker : FEES.maker);
  const pos = account.positions[coin];
  const reducing = !!pos && (pos.side === "long") !== (dir === "buy");
  const preview: Position | null = size > 0 && entryPx > 0 && !reducing
    ? (() => {
        const s = (pos?.size ?? 0) + size, e = pos ? (pos.entry * pos.size + entryPx * size) / s : entryPx;
        return { coin, side: dir === "buy" ? "long" : "short", size: s, entry: e, margin: (pos?.margin ?? 0) + margin, leverage: lev, mmr: mmrFor(maxLev), openedAt: 0, funding: 0, tp: null, sl: null };
      })()
    : null;
  const maxValue = account.cash * lev / (1 + lev * FEES.taker);
  const fraction = maxValue > 0 ? Math.min(1, value / maxValue) : 0;
  const setFraction = (f: number) => {
    const v = maxValue * f;
    setAmount(f === 0 ? "" : inUsd ? String(Math.floor(v * 100) / 100) : entryPx ? String(floorTo(v / entryPx, dec)) : "");
  };
  const flipUnit = () => {
    if (amount && entryPx) setAmount(inUsd ? String(floorTo(Number(amount) / entryPx, dec)) : String(Math.floor(Number(amount) * entryPx * 100) / 100));
    setInUsd((v) => !v);
  };

  const tpN = Number(tp) || null, slN = Number(sl) || null;
  const roe = (target: number | null) => (target && entryPx ? ((target / entryPx - 1) * (dir === "buy" ? 1 : -1)) * lev : null);
  const tpslError = withTpSl && entryPx && ((tpN && (dir === "buy" ? tpN <= entryPx : tpN >= entryPx)) || (slN && (dir === "buy" ? slN >= entryPx : slN <= entryPx)))
    ? "Take-profit must be past your entry and stop-loss behind it." : null;

  const submit = async () => {
    if (!m || busy) return;
    if (tpslError) return apply({ ok: false, error: tpslError });
    setBusy(true);
    try {
      const base = { coin, dir, size, leverage: lev, maxLeverage: maxLev, reduceOnly };
      const r = type === "market" ? marketOrder(account, base, await fetchBook(coin), Date.now()) : placeLimit(account, { ...base, px: entryPx }, Date.now());
      const done = apply(r, type === "limit" && r.ok ? `Limit ${dir} placed · ${size} ${m.display} @ ${px(entryPx)}` : undefined);
      if (done && withTpSl && type === "market" && (tpN || slN)) update((a) => setTpSl(a, coin, tpN, slN));
      if (done) setAmount("");
    } catch { apply({ ok: false, error: "Couldn't load the book. Try again." }); }
    finally { setBusy(false); }
  };

  const eq = equity(account, marks);
  const totalUpnl = Object.values(account.positions).reduce((s, p) => s + upnl(p, marks[p.coin] ?? p.entry), 0);
  const label = `${dir === "buy" ? "Long" : "Short"} ${m?.display ?? coin}`;
  const disabled = busy || !m || size <= 0 || (type === "limit" && !(entryPx > 0));

  return (
    <aside className="panel ticket">
      <div className="tabs ticket-tabs">
        <button className={type === "market" ? "on" : ""} onClick={() => setType("market")}>Market</button>
        <button className={type === "limit" ? "on" : ""} onClick={() => setType("limit")}>Limit</button>
        <span className="paper-chip" title="Orders fill against live Hyperliquid prices with a simulated balance">Paper</span>
      </div>

      <div className="dir">
        <button className={`long ${dir === "buy" ? "on" : ""}`} onClick={() => setDir("buy")}>Long<small>Buy {m?.display ?? ""}</small></button>
        <button className={`short ${dir === "sell" ? "on" : ""}`} onClick={() => setDir("sell")}>Short<small>Sell {m?.display ?? ""}</small></button>
      </div>

      <div className="kv"><span>Available</span><b className="mono">{usd(account.cash)}</b></div>
      <div className="kv"><span>Current position</span><b className={`mono ${pos ? (pos.side === "long" ? "up" : "down") : ""}`}>{pos ? `${pos.side === "long" ? "+" : "-"}${pos.size} ${m?.display ?? coin}` : "–"}</b></div>

      {type === "limit" && (
        <label className="field">
          <span>Price</span>
          <input className="mono" inputMode="decimal" placeholder={px(mark)} value={limit} onChange={(e) => setLimit(e.target.value.replace(/[^0-9.]/g, ""))} />
          <button className="ghost xs" onClick={() => setLimit(String(Number(mark.toPrecision(5))))}>Mark</button>
        </label>
      )}
      <label className="field">
        <span>Size</span>
        <input className="mono" inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
        <button className="ghost xs" onClick={flipUnit} title="Switch unit">{inUsd ? "USD" : m?.display ?? coin} ⇄</button>
      </label>
      <div className="slider-row">
        <input type="range" min={0} max={100} step={1} value={Math.round(fraction * 100)} onChange={(e) => setFraction(+e.target.value / 100)} style={{ ["--fill" as string]: `${fraction * 100}%` }} />
        <div className="ticks">{[0, 25, 50, 75, 100].map((t) => <button key={t} onClick={() => setFraction(t / 100)}>{t}%</button>)}</div>
      </div>

      <div className="lev">
        <div className="kv"><span>Leverage</span><b className="mono lev-val">{lev}x</b></div>
        <input type="range" min={1} max={maxLev} step={1} value={lev} onChange={(e) => setLev(+e.target.value)} style={{ ["--fill" as string]: `${((lev - 1) / Math.max(1, maxLev - 1)) * 100}%` }} />
        <div className="ticks">{[...new Set([1, Math.round(maxLev / 4), Math.round(maxLev / 2), Math.round((maxLev * 3) / 4), maxLev].filter((x) => x >= 1))].map((t) => <button key={t} onClick={() => setLev(t)}>{t}x</button>)}</div>
      </div>

      <div className="checks">
        <label><input type="checkbox" checked={reduceOnly} onChange={(e) => setReduceOnly(e.target.checked)} /> Reduce only</label>
        <label><input type="checkbox" checked={withTpSl} disabled={type === "limit" || reduceOnly} onChange={(e) => setWithTpSl(e.target.checked)} /> TP / SL</label>
      </div>
      {withTpSl && type === "market" && !reduceOnly && (
        <div className="tpsl">
          <label className="field sm"><span>TP price</span><input className="mono" inputMode="decimal" value={tp} onChange={(e) => setTp(e.target.value.replace(/[^0-9.]/g, ""))} /><em className="up">{roe(tpN) !== null ? pct(roe(tpN)!, 1) : ""}</em></label>
          <label className="field sm"><span>SL price</span><input className="mono" inputMode="decimal" value={sl} onChange={(e) => setSl(e.target.value.replace(/[^0-9.]/g, ""))} /><em className="down">{roe(slN) !== null ? pct(roe(slN)!, 1) : ""}</em></label>
          {tpslError && <p className="warn-text">{tpslError}</p>}
        </div>
      )}

      <button className={`submit ${dir === "buy" ? "long" : "short"}`} disabled={disabled} onClick={submit}>{busy ? "Filling…" : type === "limit" ? `Place limit · ${label}` : label}</button>

      <div className="summary mono">
        <div className="kv"><span>Est. liquidation</span><b className="down">{preview ? px(liqPrice(preview)) : "–"}</b></div>
        <div className="kv"><span>Order value</span><b>{value ? usd(value) : "–"}</b></div>
        <div className="kv"><span>Margin required</span><b>{value && !reducing ? usd(margin) : "–"}</b></div>
        <div className="kv"><span>Fee ({type === "market" ? "taker" : "maker"} {((type === "market" ? FEES.taker : FEES.maker) * 100).toFixed(3)}%)</span><b>{value ? usd(fee, 4) : "–"}</b></div>
        {value > 0 && value < MIN_ORDER_USD && !reducing && <p className="warn-text">Minimum order is ${MIN_ORDER_USD}.</p>}
      </div>

      <div className="acct">
        <h4>Paper account</h4>
        <div className="kv"><span>Equity</span><b className="mono">{usd(eq)}</b></div>
        <div className="kv"><span>Unrealised PnL</span><b className={`mono ${totalUpnl >= 0 ? "up" : "down"}`}>{totalUpnl >= 0 ? "+" : ""}{usd(totalUpnl)}</b></div>
        <div className="kv"><span>Margin in use</span><b className="mono">{usd(marginUsed(account))}</b></div>
        <div className="kv"><span>All-time return</span><b className={`mono ${eq >= account.start ? "up" : "down"}`}>{pct(eq / account.start - 1)}</b></div>
        <button className="ghost xs reset" onClick={() => { if (confirm("Reset your paper account to $10,000? Positions and history are cleared.")) reset(); }}>Reset paper account</button>
      </div>
    </aside>
  );
}
