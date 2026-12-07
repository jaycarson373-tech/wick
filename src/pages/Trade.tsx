import { useCallback, useState } from "react";
import { MarketBar } from "../components/MarketBar";
import { Chart } from "../components/Chart";
import { BookPanel } from "../components/Book";
import { OrderPanel } from "../components/OrderPanel";
import { Positions } from "../components/Positions";
import { useStore } from "../store";

export function Trade({ coin, go }: { coin: string; go: (path: string) => void }) {
  const { byCoin, loaded } = useStore();
  const [price, setPrice] = useState<number | null>(null);
  const [side, setSide] = useState<{ dir: "buy" | "sell"; n: number }>();
  const cta = (dir: "buy" | "sell") => { setSide((s) => ({ dir, n: (s?.n ?? 0) + 1 })); document.querySelector(".ticket")?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const used = useCallback(() => setPrice(null), []);
  const pick = useCallback((c: string) => go(`/trade/${c}`), [go]);
  if (loaded && !byCoin[coin]) return (
    <div className="page narrow"><div className="panel empty-big"><h2>{coin}-USD isn't listed</h2><p className="muted">Pick another market.</p><button className="btn primary" onClick={() => pick("FARTCOIN")}>Trade FARTCOIN</button></div></div>
  );
  return (
    <div className="trade">
      <div className="trade-main">
        <MarketBar coin={coin} onPick={pick} />
        <div className="trade-mid">
          <Chart coin={coin} />
          <BookPanel coin={coin} onPrice={setPrice} />
        </div>
        <Positions onPick={pick} />
      </div>
      <OrderPanel coin={coin} price={price} onPriceUsed={used} side={side} />
      <div className="mobile-cta"><button className="long" onClick={() => cta("buy")}>Long</button><button className="short" onClick={() => cta("sell")}>Short</button></div>
    </div>
  );
}
