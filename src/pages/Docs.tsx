const SECTIONS: { id: string; title: string; body: React.ReactNode }[] = [
  { id: "what", title: "What Wick is", body: <>
    <p>Wick is a perps terminal built for memecoins. Every market, price, candle, order book level, trade, funding rate and open-interest number comes live from Hyperliquid's public API, the deepest on-chain perps venue for meme contracts like FARTCOIN, PUMP, kPEPE, WIF, POPCAT and PENGU.</p>
    <p>Right now, orders run on a <b>paper account</b>: a simulated $10,000 balance that fills against the real book, so you can learn leverage, funding and liquidations without risking money. Your account lives in your browser.</p>
  </>},
  { id: "fills", title: "How orders fill", body: <>
    <ul>
      <li><b>Market orders</b> walk the live order book level by level, so a bigger order gets a worse average price, as it would for real. Orders bigger than the visible book, or that would move price more than 5%, are refused.</li>
      <li><b>Limit orders</b> rest until the mark price reaches your price, then fill at your price.</li>
      <li><b>Fees</b>: 0.045% taker, 0.015% maker, on the order's value, the same as Hyperliquid's base tier.</li>
      <li>Minimum order value is $10. Leverage goes from 1x up to each market's maximum.</li>
    </ul>
  </>},
  { id: "margin", title: "Margin, funding and liquidation", body: <>
    <p>Every position is <b>isolated</b>: it can only lose the margin you put into it. Margin = order value ÷ leverage.</p>
    <p><b>Funding</b> uses each market's live hourly rate. A positive rate means longs pay shorts. It's charged every second, pro rata, out of the position's margin, so paying funding slowly moves your liquidation price closer.</p>
    <p><b>Maintenance margin</b> is half the initial margin at the market's maximum leverage (1 ÷ (2 × max leverage)). A position is liquidated when the mark price reaches the price where its equity (margin + unrealised PnL) equals maintenance margin:</p>
    <pre className="mono">long:  liq = (size × entry − margin) ÷ (size × (1 − mm))
short: liq = (size × entry + margin) ÷ (size × (1 + mm))</pre>
    <p>On liquidation the position's margin is lost. Take-profit and stop-loss trigger on the mark price and close at market.</p>
    <p className="muted">The engine runs while Wick is open in your browser. Positions aren't checked while it's closed, so a position could come back past its liquidation or stop price; it will be settled the moment you return.</p>
  </>},
  { id: "token", title: "$WICK", body: <>
    <p>$WICK launches on pump.fun. The launch is made from the creator's own wallet through the launch console: the logo and metadata are stored publicly, PumpPortal builds the create transaction (with an optional dev buy in the same transaction), and the wallet reviews and signs it.</p>
    <p>Planned: paper-trading seasons with $WICK prizes, then live trading routed to Hyperliquid from your own wallet with a builder fee that buys back $WICK. Wick never holds user funds.</p>
  </>},
  { id: "risk", title: "Risks", body: <>
    <p>Leveraged perps can lose your whole margin in minutes, and memecoin perps move faster than almost anything. Paper results don't include the emotions, outages or queue position of real trading. $WICK is a memecoin with no promised value. Nothing here is financial advice.</p>
  </>},
];

export function Docs() {
  return (
    <div className="page narrow docs">
      <header className="page-head"><span className="eyebrow">Docs</span><h1>How Wick works</h1></header>
      <nav className="toc">{SECTIONS.map((s) => <a key={s.id} href={`#${s.id}`}>{s.title}</a>)}</nav>
      {SECTIONS.map((s) => <section key={s.id} id={s.id} className="panel doc"><h2>{s.title}</h2>{s.body}</section>)}
    </div>
  );
}
