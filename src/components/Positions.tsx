// Positions, resting orders and fill history for the paper account. Positions show live PnL and ROE against the mark,
// liquidation price, margin, funding paid, editable TP/SL, and a one-click market close.
import { useState } from "react";
import { book as fetchBook } from "../hl";
import { useStore } from "../store";
import { cancelOrder, liqPrice, marketOrder, setTpSl, upnl, type Position } from "../paper";
import { date, pct, px, signedUsd, usd } from "../format";
import { CoinIcon } from "./CoinIcon";

export function Positions({ onPick, compact }: { onPick?: (coin: string) => void; compact?: boolean }) {
  const { account, marks, byCoin, apply, update } = useStore();
  const [tab, setTab] = useState<"positions" | "orders" | "history">("positions");
  const [editing, setEditing] = useState<string | null>(null);
  const positions = Object.values(account.positions);

  const close = async (p: Position) => {
    try {
      const r = marketOrder(account, { coin: p.coin, dir: p.side === "long" ? "sell" : "buy", size: p.size, leverage: 1, maxLeverage: byCoin[p.coin]?.maxLeverage ?? 50, reduceOnly: true }, await fetchBook(p.coin), Date.now());
      apply(r);
    } catch { apply({ ok: false, error: "Couldn't load the book. Try again." }); }
  };

  return (
    <section className={`panel positions ${compact ? "compact" : ""}`}>
      <div className="tabs">
        <button className={tab === "positions" ? "on" : ""} onClick={() => setTab("positions")}>Positions <em>{positions.length || ""}</em></button>
        <button className={tab === "orders" ? "on" : ""} onClick={() => setTab("orders")}>Open orders <em>{account.orders.length || ""}</em></button>
        <button className={tab === "history" ? "on" : ""} onClick={() => setTab("history")}>Trade history</button>
      </div>
      <div className="table-wrap">
        {tab === "positions" && (positions.length ? (
          <table className="mono">
            <thead><tr><th>Market</th><th>Size</th><th>Value</th><th>Entry</th><th>Mark</th><th>PnL (ROE)</th><th>Liq. price</th><th>Margin</th><th>Funding</th><th>TP / SL</th><th /></tr></thead>
            <tbody>{positions.map((p) => {
              const mark = marks[p.coin] ?? p.entry, pnl = upnl(p, mark), roe = pnl / p.margin, liq = liqPrice(p);
              const near = Math.abs(mark / liq - 1) < 0.1;
              return (
                <tr key={p.coin}>
                  <td><button className="mkt" onClick={() => onPick?.(p.coin)}><CoinIcon coin={p.coin} size={18} /><b>{byCoin[p.coin]?.display ?? p.coin}</b><span className={`side ${p.side}`}>{p.side === "long" ? "Long" : "Short"} {p.leverage.toFixed(1)}x</span></button></td>
                  <td className={p.side === "long" ? "up" : "down"}>{p.size}</td>
                  <td>{usd(p.size * mark)}</td>
                  <td>{px(p.entry)}</td>
                  <td>{px(mark)}</td>
                  <td className={pnl >= 0 ? "up" : "down"}>{signedUsd(pnl)} <small>({pct(roe, 1)})</small></td>
                  <td className={near ? "down blink" : ""}>{px(liq)}</td>
                  <td>{usd(p.margin)}</td>
                  <td className={p.funding > 0 ? "down" : "up"}>{signedUsd(-p.funding)}</td>
                  <td>{editing === p.coin ? <TpSlEditor p={p} onDone={(tp, sl) => { update((a) => setTpSl(a, p.coin, tp, sl)); setEditing(null); }} /> :
                    <button className="link" onClick={() => setEditing(p.coin)}>{p.tp ? px(p.tp) : "–"} / {p.sl ? px(p.sl) : "–"} ✎</button>}</td>
                  <td><button className="ghost xs" onClick={() => close(p)}>Close</button></td>
                </tr>
              );
            })}</tbody>
          </table>
        ) : <Empty text="No open positions. Pick a market and place your first trade." />)}

        {tab === "orders" && (account.orders.length ? (
          <table className="mono">
            <thead><tr><th>Placed</th><th>Market</th><th>Side</th><th>Price</th><th>Size</th><th>Value</th><th>Leverage</th><th>Reduce only</th><th /></tr></thead>
            <tbody>{account.orders.map((o) => (
              <tr key={o.id}>
                <td className="muted">{date(o.createdAt)}</td>
                <td><button className="mkt" onClick={() => onPick?.(o.coin)}><CoinIcon coin={o.coin} size={18} /><b>{byCoin[o.coin]?.display ?? o.coin}</b></button></td>
                <td className={o.dir === "buy" ? "up" : "down"}>Limit {o.dir}</td>
                <td>{px(o.px)}</td><td>{o.size}</td><td>{usd(o.px * o.size)}</td><td>{o.leverage}x</td><td>{o.reduceOnly ? "Yes" : "No"}</td>
                <td><button className="ghost xs" onClick={() => update((a) => cancelOrder(a, o.id))}>Cancel</button></td>
              </tr>
            ))}</tbody>
          </table>
        ) : <Empty text="No resting orders." />)}

        {tab === "history" && (account.fills.length ? (
          <table className="mono">
            <thead><tr><th>Time</th><th>Market</th><th>Action</th><th>Price</th><th>Size</th><th>Fee</th><th>Closed PnL</th></tr></thead>
            <tbody>{account.fills.slice(0, 200).map((f) => (
              <tr key={f.id}>
                <td className="muted">{date(f.time)}</td>
                <td><button className="mkt" onClick={() => onPick?.(f.coin)}><CoinIcon coin={f.coin} size={18} /><b>{byCoin[f.coin]?.display ?? f.coin}</b></button></td>
                <td className={f.kind === "liquidation" ? "down" : f.dir === "buy" ? "up" : "down"}>{f.kind.replace("-", " ")} · {f.dir}</td>
                <td>{px(f.px)}</td><td>{f.size.toPrecision(5)}</td><td>{usd(f.fee, 4)}</td>
                <td className={f.kind === "open" || f.kind === "add" ? "muted" : f.pnl >= 0 ? "up" : "down"}>{f.kind === "open" || f.kind === "add" ? "–" : signedUsd(f.pnl)}</td>
              </tr>
            ))}</tbody>
          </table>
        ) : <Empty text="Your fills show up here." />)}
      </div>
    </section>
  );
}

function TpSlEditor({ p, onDone }: { p: Position; onDone: (tp: number | null, sl: number | null) => void }) {
  const [tp, setTp] = useState(p.tp ? String(p.tp) : "");
  const [sl, setSl] = useState(p.sl ? String(p.sl) : "");
  return (
    <span className="tpsl-edit">
      <input placeholder="TP" value={tp} onChange={(e) => setTp(e.target.value.replace(/[^0-9.]/g, ""))} />
      <input placeholder="SL" value={sl} onChange={(e) => setSl(e.target.value.replace(/[^0-9.]/g, ""))} />
      <button className="ghost xs" onClick={() => onDone(Number(tp) || null, Number(sl) || null)}>Save</button>
    </span>
  );
}

const Empty = ({ text }: { text: string }) => <div className="empty">{text}</div>;
