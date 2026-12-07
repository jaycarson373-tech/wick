// The paper-trading engine: isolated-margin perps marked against live Hyperliquid prices. Market orders walk the real
// order book (so size moves the fill), every fill pays the taker or maker fee, funding accrues every second against the
// live hourly rate, and positions are liquidated at the price where their equity falls to maintenance margin. Pure
// functions over a plain Account, so it's easy to test and to store.
import type { Book, Level } from "./hl";

export type Dir = "buy" | "sell";
export type Position = {
  coin: string; side: "long" | "short"; size: number; entry: number; margin: number; leverage: number;
  mmr: number; openedAt: number; funding: number; tp: number | null; sl: number | null;
};
export type Order = { id: string; coin: string; dir: Dir; px: number; size: number; leverage: number; reduceOnly: boolean; createdAt: number; maxLeverage: number };
export type FillKind = "open" | "add" | "reduce" | "close" | "flip" | "liquidation" | "take-profit" | "stop-loss";
export type Fill = { id: string; coin: string; dir: Dir; px: number; size: number; fee: number; pnl: number; kind: FillKind; time: number };
export type Account = { v: 1; cash: number; start: number; positions: Record<string, Position>; orders: Order[]; fills: Fill[]; createdAt: number; lastTick: number; volume: number };

export const FEES = { taker: 0.00045, maker: 0.00015 };
export const MIN_ORDER_USD = 10;
export const START_BALANCE = 10_000;

export const newAccount = (now = Date.now(), cash = START_BALANCE): Account => ({ v: 1, cash, start: cash, positions: {}, orders: [], fills: [], createdAt: now, lastTick: now, volume: 0 });

let seq = 0;
const id = (now: number) => `${now.toString(36)}-${(seq++).toString(36)}`;
const sign = (side: Position["side"]) => (side === "long" ? 1 : -1);

/** Maintenance margin rate: half the initial margin at max leverage (Hyperliquid's rule). */
export const mmrFor = (maxLeverage: number) => 1 / (2 * maxLeverage);

/** Average fill of a market order of `size` against the book; `levels` beyond the book are filled at the last price
 *  plus 1% (pessimistic). Returns null when the book is empty. */
export function walk(book: Book, dir: Dir, size: number): { avg: number; worst: number; slippage: number; beyond: boolean } | null {
  const side: Level[] = dir === "buy" ? book.asks : book.bids;
  if (!side.length || size <= 0) return null;
  let left = size, cost = 0, worst = side[0].px;
  for (const l of side) {
    const take = Math.min(left, l.sz);
    cost += take * l.px; left -= take; worst = l.px;
    if (left <= 0) break;
  }
  const beyond = left > 0;
  if (beyond) { worst = worst * (dir === "buy" ? 1.01 : 0.99); cost += left * worst; }
  const avg = cost / size, best = side[0].px;
  return { avg, worst, slippage: Math.abs(avg / best - 1), beyond };
}

export const upnl = (p: Position, mark: number) => p.size * (mark - p.entry) * sign(p.side);
export const notional = (p: Position, mark: number) => p.size * mark;

/** Price at which equity (margin + uPnL) equals maintenance margin on the position's notional. */
export function liqPrice(p: Position) {
  const { size: s, entry: e, margin: m, mmr } = p;
  const px = p.side === "long" ? (s * e - m) / (s * (1 - mmr)) : (m + s * e) / (s * (1 + mmr));
  return Math.max(0, px);
}

export function equity(a: Account, marks: Record<string, number>) {
  let eq = a.cash;
  for (const p of Object.values(a.positions)) eq += p.margin + upnl(p, marks[p.coin] ?? p.entry);
  return eq;
}
export const marginUsed = (a: Account) => Object.values(a.positions).reduce((s, p) => s + p.margin, 0);

export type Trade = { coin: string; dir: Dir; size: number; px: number; leverage: number; maxLeverage: number; reduceOnly: boolean; fee: number; kind?: FillKind };
export type Result = { ok: true; account: Account; fills: Fill[] } | { ok: false; error: string };

/** Apply one fill to the account: reduce or close an opposite position first, then open or add with what's left. */
export function execute(a: Account, t: Trade, now: number): Result {
  if (!(t.size > 0) || !(t.px > 0)) return { ok: false, error: "Enter a size." };
  if (t.leverage < 1 || t.leverage > t.maxLeverage) return { ok: false, error: `Leverage must be 1x to ${t.maxLeverage}x.` };
  const p = a.positions[t.coin];
  const opposite = p && (p.side === "long") !== (t.dir === "buy");
  if (t.reduceOnly && !opposite) return { ok: false, error: "Reduce-only: there's no position to reduce." };
  if (!opposite && t.size * t.px < MIN_ORDER_USD) return { ok: false, error: `Minimum order is $${MIN_ORDER_USD}.` };

  const acc: Account = { ...a, positions: { ...a.positions }, fills: [...a.fills] };
  const fills: Fill[] = [];
  let left = t.size;

  if (p && opposite) {
    const closeSize = Math.min(left, p.size);
    const pnl = closeSize * (t.px - p.entry) * sign(p.side);
    const released = p.margin * (closeSize / p.size);
    const fee = closeSize * t.px * t.fee;
    acc.cash += released + pnl - fee;
    const rest = p.size - closeSize;
    if (rest > p.size * 1e-9) acc.positions[t.coin] = { ...p, size: rest, margin: p.margin - released };
    else delete acc.positions[t.coin];
    left -= closeSize;
    const kind: FillKind = t.kind ?? (rest > p.size * 1e-9 ? "reduce" : left > 0 && !t.reduceOnly ? "flip" : "close");
    fills.push({ id: id(now), coin: t.coin, dir: t.dir, px: t.px, size: closeSize, fee, pnl: pnl - fee, kind, time: now });
    if (t.reduceOnly) left = 0;
  }

  if (left > 0) {
    const value = left * t.px, margin = value / t.leverage, fee = value * t.fee;
    if (margin + fee > acc.cash + 1e-9) return { ok: false, error: `Not enough balance: needs $${(margin + fee).toFixed(2)} margin + fee, $${acc.cash.toFixed(2)} available.` };
    acc.cash -= margin + fee;
    const cur = acc.positions[t.coin];
    const side = t.dir === "buy" ? "long" : "short";
    if (cur) {
      const size = cur.size + left, m = cur.margin + margin;
      acc.positions[t.coin] = { ...cur, size, entry: (cur.entry * cur.size + t.px * left) / size, margin: m, leverage: (size * ((cur.entry * cur.size + t.px * left) / size)) / m };
    } else {
      acc.positions[t.coin] = { coin: t.coin, side, size: left, entry: t.px, margin, leverage: t.leverage, mmr: mmrFor(t.maxLeverage), openedAt: now, funding: 0, tp: null, sl: null };
    }
    fills.push({ id: id(now), coin: t.coin, dir: t.dir, px: t.px, size: left, fee, pnl: -fee, kind: t.kind ?? (cur ? "add" : "open"), time: now });
  }
  acc.volume += t.size * t.px;
  acc.fills = [...fills.reverse(), ...acc.fills].slice(0, 500);
  return { ok: true, account: acc, fills };
}

/** A market order: fill against the live book at taker fee. */
export function marketOrder(a: Account, o: { coin: string; dir: Dir; size: number; leverage: number; maxLeverage: number; reduceOnly: boolean }, b: Book, now: number): Result {
  const w = walk(b, o.dir, o.size);
  if (!w) return { ok: false, error: "No liquidity on the book right now." };
  if (w.beyond) return { ok: false, error: "That's bigger than the visible book. Use a limit order or go smaller." };
  if (w.slippage > 0.05) return { ok: false, error: `That size would move the price ${(w.slippage * 100).toFixed(1)}%. Use a limit order or go smaller.` };
  return execute(a, { ...o, px: w.avg, fee: FEES.taker }, now);
}

export function placeLimit(a: Account, o: Omit<Order, "id" | "createdAt">, now: number): Result {
  if (!(o.px > 0) || !(o.size > 0)) return { ok: false, error: "Enter a price and a size." };
  if (!o.reduceOnly && o.px * o.size < MIN_ORDER_USD) return { ok: false, error: `Minimum order is $${MIN_ORDER_USD}.` };
  if (!o.reduceOnly && (o.px * o.size) / o.leverage > a.cash) return { ok: false, error: "Not enough balance for that order's margin." };
  return { ok: true, account: { ...a, orders: [{ ...o, id: id(now), createdAt: now }, ...a.orders] }, fills: [] };
}
export const cancelOrder = (a: Account, orderId: string): Account => ({ ...a, orders: a.orders.filter((o) => o.id !== orderId) });

export function setTpSl(a: Account, coin: string, tp: number | null, sl: number | null): Account {
  const p = a.positions[coin];
  return p ? { ...a, positions: { ...a.positions, [coin]: { ...p, tp, sl } } } : a;
}

/**
 * Advance the account to `now` against live marks and funding rates: accrue funding (taken from isolated margin),
 * liquidate positions whose mark crossed their liquidation price, fire take-profit and stop-loss triggers, and fill
 * resting limit orders the mark has crossed. Returns the new account and anything that happened.
 */
export function tick(a: Account, marks: Record<string, number>, funding: Record<string, number>, now: number): { account: Account; events: Fill[] } {
  const dt = Math.max(0, now - a.lastTick);
  let acc: Account = { ...a, positions: { ...a.positions }, lastTick: now };
  const events: Fill[] = [];

  for (const p of Object.values(acc.positions)) {
    const mark = marks[p.coin];
    if (!mark) continue;
    const rate = funding[p.coin] ?? 0;
    const pay = p.size * mark * rate * (dt / 3600e3) * sign(p.side);    // positive: this position pays
    let cur: Position = pay ? { ...p, margin: p.margin - pay, funding: p.funding + pay } : p;
    acc.positions[p.coin] = cur;

    const liq = liqPrice(cur);
    if ((cur.side === "long" && mark <= liq) || (cur.side === "short" && mark >= liq) || cur.margin <= 0) {
      delete acc.positions[p.coin];
      const f: Fill = { id: id(now), coin: p.coin, dir: cur.side === "long" ? "sell" : "buy", px: liq, size: cur.size, fee: 0, pnl: -cur.margin, kind: "liquidation", time: now };
      acc.fills = [f, ...acc.fills].slice(0, 500);
      events.push(f);
      continue;
    }
    const hitTp = cur.tp !== null && (cur.side === "long" ? mark >= cur.tp : mark <= cur.tp);
    const hitSl = cur.sl !== null && (cur.side === "long" ? mark <= cur.sl : mark >= cur.sl);
    if (hitTp || hitSl) {
      const r = execute(acc, { coin: p.coin, dir: cur.side === "long" ? "sell" : "buy", size: cur.size, px: mark, leverage: 1, maxLeverage: 1 / (2 * cur.mmr), reduceOnly: true, fee: FEES.taker, kind: hitSl ? "stop-loss" : "take-profit" }, now);
      if (r.ok) { acc = r.account; events.push(...r.fills); }
    }
  }

  const resting: Order[] = [];
  for (const o of acc.orders) {
    const mark = marks[o.coin];
    const crossed = mark !== undefined && (o.dir === "buy" ? mark <= o.px : mark >= o.px);
    if (!crossed) { resting.push(o); continue; }
    const r = execute(acc, { coin: o.coin, dir: o.dir, size: o.size, px: o.px, leverage: o.leverage, maxLeverage: o.maxLeverage, reduceOnly: o.reduceOnly, fee: FEES.maker }, now);
    if (r.ok) { acc = r.account; events.push(...r.fills); }
  }
  acc.orders = resting;
  return { account: acc, events };
}

export type Stats = { trades: number; wins: number; realized: number; fees: number; best: number; worst: number };
export function stats(a: Account): Stats {
  const closes = a.fills.filter((f) => f.kind !== "open" && f.kind !== "add");
  const realized = a.fills.reduce((s, f) => s + f.pnl, 0);
  return { trades: closes.length, wins: closes.filter((f) => f.pnl > 0).length, realized, fees: a.fills.reduce((s, f) => s + f.fee, 0),
    best: Math.max(0, ...closes.map((f) => f.pnl)), worst: Math.min(0, ...closes.map((f) => f.pnl)) };
}

/** Parse stored state; anything unrecognisable starts a fresh account. */
export function load(raw: string | null, now = Date.now()): Account {
  try {
    const a = raw ? (JSON.parse(raw) as Account) : null;
    if (a && a.v === 1 && typeof a.cash === "number" && a.positions && Array.isArray(a.orders) && Array.isArray(a.fills)) return a;
  } catch { /* fall through */ }
  return newAccount(now);
}
