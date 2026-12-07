import { useStore } from "../store";
import { equity, marginUsed, stats, upnl } from "../paper";
import { pct, signedUsd, usd } from "../format";
import { Positions } from "../components/Positions";

export function Portfolio({ go }: { go: (p: string) => void }) {
  const { account, marks, reset } = useStore();
  const eq = equity(account, marks);
  const s = stats(account);
  const open = Object.values(account.positions).reduce((t, p) => t + upnl(p, marks[p.coin] ?? p.entry), 0);
  const fundingPaid = Object.values(account.positions).reduce((t, p) => t + p.funding, 0);
  const cards: [string, string, number?][] = [
    ["Equity", usd(eq)], ["All-time return", pct(eq / account.start - 1), eq - account.start], ["Unrealised PnL", signedUsd(open), open],
    ["Realised PnL", signedUsd(s.realized), s.realized], ["Win rate", s.trades ? `${Math.round((s.wins / s.trades) * 100)}% of ${s.trades}` : "–"],
    ["Volume traded", usd(account.volume, 0)], ["Fees paid", usd(s.fees)], ["Margin in use", usd(marginUsed(account))],
    ["Best trade", signedUsd(s.best), s.best], ["Worst trade", signedUsd(s.worst), s.worst], ["Funding (open)", signedUsd(-fundingPaid), -fundingPaid],
    ["Trading since", new Date(account.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })],
  ];
  return (
    <div className="page">
      <header className="page-head row">
        <div><span className="eyebrow">Portfolio</span><h1>Your paper account</h1><p className="muted">Started with {usd(account.start, 0)}. Everything is marked to live prices; it's stored in this browser.</p></div>
        <button className="btn" onClick={() => { if (confirm("Reset your paper account to $10,000? Positions and history are cleared.")) reset(); }}>Reset account</button>
      </header>
      <div className="cards">{cards.map(([l, v, tone]) => <div key={l} className="panel card"><span>{l}</span><b className={`mono ${tone === undefined ? "" : tone > 0 ? "up" : tone < 0 ? "down" : ""}`}>{v}</b></div>)}</div>
      <Positions onPick={(c) => go(`/trade/${c}`)} />
    </div>
  );
}
