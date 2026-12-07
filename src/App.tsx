import { useCallback, useEffect, useState } from "react";
import { StoreProvider, useStore } from "./store";
import { Trade } from "./pages/Trade";
import { Markets } from "./pages/Markets";
import { Portfolio } from "./pages/Portfolio";
import { Token, MINT, useTokenStats } from "./pages/Token";
import { Launch } from "./pages/Launch";
import { Docs } from "./pages/Docs";
import { equity, upnl } from "./paper";
import { pct, px, usd } from "./format";

const DEFAULT = "FARTCOIN";

function usePath() {
  const [path, setPath] = useState(() => location.pathname);
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener("popstate", f); return () => removeEventListener("popstate", f); }, []);
  const go = useCallback((p: string) => { if (p !== location.pathname) { history.pushState(null, "", p); setPath(p); window.scrollTo(0, 0); } }, []);
  return [path, go] as const;
}

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="logo-mark">
      <defs><linearGradient id="wf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffd27a" /><stop offset="1" stopColor="#ff6a1a" /></linearGradient></defs>
      <path d="M16 2.5c2.6 3 3.6 5.2 3.6 7.1A3.6 3.6 0 0 1 16 13.2a3.6 3.6 0 0 1-3.6-3.6c0-1.9 1-4.1 3.6-7.1z" fill="url(#wf)" />
      <rect x="15.2" y="12.6" width="1.6" height="4" rx=".8" fill="#ffb056" />
      <rect x="10.5" y="16" width="11" height="10.5" rx="2.2" fill="currentColor" />
      <rect x="15.2" y="26" width="1.6" height="3.5" rx=".8" fill="currentColor" />
    </svg>
  );
}

function Header({ path, go }: { path: string; go: (p: string) => void }) {
  const { account, marks } = useStore();
  const t = useTokenStats();
  const eq = equity(account, marks);
  const open = Object.values(account.positions).reduce((s, p) => s + upnl(p, marks[p.coin] ?? p.entry), 0);
  const nav: [string, string][] = [["/trade/" + DEFAULT, "Trade"], ["/markets", "Markets"], ["/portfolio", "Portfolio"], ["/token", "$WICK"], ["/docs", "Docs"]];
  const active = (to: string) => (to.startsWith("/trade") ? path.startsWith("/trade") || path === "/" : path.startsWith(to));
  const link = (to: string) => (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(to); };
  return (
    <header className="top">
      <a href="/" onClick={link("/trade/" + DEFAULT)} className="brand"><Logo /><span>Wick</span></a>
      <nav>{nav.map(([to, label]) => <a key={to} href={to} onClick={link(to)} className={active(to) ? "on" : ""}>{label}</a>)}</nav>
      <div className="top-right">
        {MINT && t && <a className="ticker mono" href="/token" onClick={link("/token")}><img src="/wick-logo.png" alt="" width={16} height={16} />${px(t.price)} <span className={t.change >= 0 ? "up" : "down"}>{pct(t.change, 1)}</span></a>}
        <a className="equity mono" href="/portfolio" onClick={link("/portfolio")} title="Paper account equity">
          <span className="dot-paper">PAPER</span>{usd(eq)}{Object.keys(account.positions).length > 0 && <span className={open >= 0 ? "up" : "down"}> {open >= 0 ? "+" : ""}{usd(open)}</span>}
        </a>
      </div>
    </header>
  );
}

function StatusBar() {
  const { online, markets } = useStore();
  return (
    <footer className="status mono">
      <span className={`conn ${online ? "on" : ""}`}><i />{online ? "Live" : "Connecting"}</span>
      <span className="muted">Paper trading · prices from Hyperliquid · {markets.length} markets</span>
      <span className="spacer" />
      <a href="/docs#risk" className="muted">Risk</a>
      <span className="muted">Not financial advice</span>
    </footer>
  );
}

function Toasts() {
  const { toasts } = useStore();
  return <div className="toasts">{toasts.map((t) => <div key={t.id} className={`toast ${t.tone}`}><b>{t.title}</b>{t.body && <span>{t.body}</span>}</div>)}</div>;
}

function Routes({ path, go }: { path: string; go: (p: string) => void }) {
  const tradeMatch = /^\/trade\/([A-Za-z0-9]+)/.exec(path);
  useEffect(() => {
    const titles: [RegExp, string][] = [[/^\/markets/, "Markets"], [/^\/portfolio/, "Portfolio"], [/^\/token/, "$WICK"], [/^\/launch/, "Launch"], [/^\/docs/, "Docs"]];
    const t = titles.find(([r]) => r.test(path))?.[1];
    document.title = tradeMatch ? `${tradeMatch[1]}-USD · Wick` : t ? `${t} · Wick` : "Wick · Memecoin perps";
  }, [path, tradeMatch]);
  if (tradeMatch) return <Trade key={tradeMatch[1]} coin={tradeMatch[1]} go={go} />;
  if (path.startsWith("/markets")) return <Markets go={go} />;
  if (path.startsWith("/portfolio")) return <Portfolio go={go} />;
  if (path.startsWith("/token")) return <Token go={go} />;
  if (path.startsWith("/launch")) return <Launch />;
  if (path.startsWith("/docs")) return <Docs />;
  return <Trade coin={DEFAULT} go={go} />;
}

export default function App() {
  const [path, go] = usePath();
  return (
    <StoreProvider>
      <div className="app">
        <Header path={path} go={go} />
        <main><Routes path={path} go={go} /></main>
        <StatusBar />
        <Toasts />
      </div>
    </StoreProvider>
  );
}
