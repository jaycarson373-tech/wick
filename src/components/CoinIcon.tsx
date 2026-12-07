// Coin icons from Hyperliquid's public icon set, falling back to a generated monogram when one is missing.
import { useState } from "react";

const hue = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

export function CoinIcon({ coin, size = 24 }: { coin: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const label = coin.replace(/^k(?=[A-Z])/, "");
  if (failed) return (
    <span className="coin-icon mono" style={{ width: size, height: size, fontSize: size * 0.42, background: `hsl(${hue(label)} 55% 22%)`, color: `hsl(${hue(label)} 90% 75%)` }}>{label.slice(0, 2)}</span>
  );
  return <img className="coin-icon" width={size} height={size} src={`https://app.hyperliquid.xyz/coins/${coin}.svg`} alt="" loading="lazy" onError={() => setFailed(true)} />;
}
