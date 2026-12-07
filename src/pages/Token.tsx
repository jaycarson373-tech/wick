import { useEffect, useState } from "react";
import { TOKEN } from "../launch";
import { compact, pct, px } from "../format";

export const MINT = (import.meta.env.VITE_WICK_MINT as string | undefined)?.trim() || "";

export type TokenStats = { price: number; mcap: number; volume: number; change: number; liquidity: number; url: string };
export async function tokenStats(mint: string): Promise<TokenStats | null> {
  const r = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${mint}`);
  if (!r.ok) return null;
  const pairs = (await r.json()) as { priceUsd?: string; marketCap?: number; fdv?: number; volume?: { h24?: number }; priceChange?: { h24?: number }; liquidity?: { usd?: number }; url: string }[];
  const p = pairs.sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
  return p ? { price: +(p.priceUsd ?? 0), mcap: p.marketCap ?? p.fdv ?? 0, volume: pairs.reduce((s, x) => s + (x.volume?.h24 ?? 0), 0), change: (p.priceChange?.h24 ?? 0) / 100, liquidity: p.liquidity?.usd ?? 0, url: p.url } : null;
}
export function useTokenStats() {
  const [s, setS] = useState<TokenStats | null>(null);
  useEffect(() => {
    if (!MINT) return;
    let alive = true;
    const pull = () => tokenStats(MINT).then((x) => alive && setS(x)).catch(() => {});
    pull();
    const t = setInterval(pull, 20_000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return s;
}

const ROADMAP: [string, string, string][] = [
  ["Live", "Paper perps terminal", "Every meme perp on Hyperliquid with the real order book, candles, funding and liquidation math. $10,000 paper balance, no wallet needed."],
  ["Next", "Seasons + leaderboard", "Weekly paper-trading seasons ranked by return, with $WICK prizes for the top traders, paid from the creator fees the token earns."],
  ["Next", "Live trading from your wallet", "Route real orders to Hyperliquid from your own wallet (Wick never holds funds). A small builder fee on each trade buys back $WICK."],
  ["Later", "Pump.fun coin perps", "Synthetic markets on pump.fun runners once they have enough liquidity and a reliable price feed."],
];

export function Token({ go }: { go: (p: string) => void }) {
  const s = useTokenStats();
  const [copied, setCopied] = useState(false);
  return (
    <div className="page narrow token">
      <header className="token-hero">
        <img src="/wick-logo.png" alt="" width={96} height={96} />
        <div>
          <span className="eyebrow">{MINT ? "Live on pump.fun" : "Launching on pump.fun"}</span>
          <h1>${TOKEN.symbol}</h1>
          <p className="muted">{TOKEN.description}</p>
          <div className="btn-row">
            {MINT ? <>
              <a className="btn primary" href={`https://pump.fun/coin/${MINT}`} target="_blank" rel="noreferrer">Buy on pump.fun ↗</a>
              {s && <a className="btn" href={s.url} target="_blank" rel="noreferrer">Chart ↗</a>}
              <button className="btn mono" onClick={() => { navigator.clipboard.writeText(MINT).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); }}>{copied ? "Copied" : `${MINT.slice(0, 4)}…${MINT.slice(-4)} ⧉`}</button>
            </> : <>
              <button className="btn primary" onClick={() => go("/trade/FARTCOIN")}>Start paper trading</button>
              <button className="btn" onClick={() => go("/launch")}>Launch console</button>
            </>}
          </div>
        </div>
      </header>
      {MINT && (
        <div className="cards four">
          {([["Price", s ? `$${px(s.price)}` : "–"], ["Market cap", s ? compact(s.mcap) : "–"], ["24h volume", s ? compact(s.volume) : "–"], ["24h change", s ? pct(s.change) : "–"]] as const).map(([l, v]) =>
            <div key={l} className="panel card"><span>{l}</span><b className="mono">{v}</b></div>)}
        </div>
      )}
      <section className="roadmap">
        <h2>What $WICK is for</h2>
        <div className="road">{ROADMAP.map(([stage, title, body]) => (
          <div key={title} className={`panel road-item ${stage.toLowerCase()}`}><span className="stage">{stage}</span><h3>{title}</h3><p className="muted">{body}</p></div>
        ))}</div>
        <p className="muted small">"Next" and "Later" are plans, not promises. $WICK is a memecoin: it carries no promise of value or returns, and it can go to zero.</p>
      </section>
    </div>
  );
}
