# Wick: memecoin perps

A perps trading terminal for memecoins. Every market, candle, order-book level, trade, funding rate and open-interest figure comes live from Hyperliquid's public API. Orders run on a **paper account** (a simulated $10,000) that fills against the real book. The project token, **$WICK**, launches on pump.fun from the creator's own wallet through the built-in launch console.

## What's in it

- **Trade** (`/trade/:coin`):
  - Market header: mark, oracle, 24h change, volume, open interest, hourly funding with its countdown, and annualised funding.
  - Live candles in 1m–1d intervals, with position, liquidation, TP/SL and order lines drawn on the chart.
  - Order book with depth bars, price grouping and USD or coin units; click a level to prefill a limit price.
  - Trade tape.
  - Order ticket: market or limit, long or short, size in USD or coins with a % slider, leverage up to the market's max, reduce-only, TP/SL. Shows the estimated liquidation price, margin and fee before you submit.
  - Positions, open orders and history: live PnL/ROE, liquidation price, funding, editable TP/SL and one-click close.
- **Markets**: every perp with Memes and All tabs, sortable columns, search, and gainers / most traded / highest funding.
- **Portfolio**: equity, return, realised and unrealised PnL, win rate, volume, fees, best and worst trade.
- **$WICK**: token page. Once `VITE_WICK_MINT` is set, it shows live price, market cap and volume from DexScreener, and the header shows a ticker.
- **Launch** (`/launch`): creates the coin on pump.fun from your own wallet (see below).
- **Docs**: how fills, fees, funding and liquidation work, and the risks.

## Paper engine (`src/paper.ts`)

Pure functions with 14 unit tests:

- **Margin**: isolated. Maintenance margin is 1 ÷ (2 × max leverage), Hyperliquid's rule.
- **Market orders** walk the live L2 book level by level. An order is refused if it's larger than the visible book or would move the price more than 5%.
- **Limit orders** rest until the mark crosses their price, then fill at that price with the maker fee.
- **Fees**: 0.045% taker, 0.015% maker.
- **Funding** accrues every second at the live hourly rate and is paid out of the position's margin.
- **Liquidation** happens at the price where equity equals maintenance margin.
- **TP/SL** trigger on the mark.

State lives in `localStorage`.

## Launching $WICK

1. Open `/launch` and connect Phantom, Solflare or Backpack.
2. The form is prefilled: name **Wick**, ticker **WICK**, description and logo. Add X, Telegram and website links, and set a dev buy.
3. Click Launch:
   - The logo and metadata are uploaded to Vercel Blob (`api/metadata.ts`).
   - PumpPortal builds the pump.fun create transaction (`api/create.ts`).
   - Your wallet signs it, and so does a mint key generated in the browser.
   - `api/send.ts` broadcasts the transaction.
4. Set `VITE_WICK_MINT=<mint>` on Vercel and redeploy.

The server never sees a private key. Your wallet is the coin's creator on pump.fun, so creator fees go to it. PumpPortal charges 0.5% of the dev buy.

## Env

| Variable | Where | Purpose |
|---|---|---|
| `BLOB_READ_WRITE_TOKEN` | Vercel (auto when a Blob store is linked) | Stores launch metadata |
| `SOLANA_RPC_URL` | Vercel, optional | RPC for broadcasting the launch (defaults to the public mainnet RPC) |
| `VITE_WICK_MINT` | Vercel, after launch | Turns on the token page stats and header ticker |

## Develop

```bash
npm install
npm run dev      # http://127.0.0.1:4700, with /api/* served locally
npm test         # vitest
npm run build    # typecheck + production build
```

## Not yet built

- Live trading routed to Hyperliquid from the user's own wallet, with a builder fee for $WICK buybacks.
- Seasons and a leaderboard (needs a small backend).

Both are marked as planned on the token page, not as live features.
