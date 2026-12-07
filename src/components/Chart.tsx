// Candles + volume from Hyperliquid, updated live over the socket. Draws the open position's entry, liquidation,
// take-profit and stop-loss as price lines, and resting limit orders as dashed lines.
import { useEffect, useRef, useState } from "react";
import { createChart, CrosshairMode, LineStyle, type IChartApi, type ISeriesApi, type IPriceLine, type UTCTimestamp } from "lightweight-charts";
import { candles, subscribe, toCandle, type Candle, type Interval } from "../hl";
import { useStore } from "../store";
import { liqPrice } from "../paper";
import { px } from "../format";

const INTERVALS: Interval[] = ["1m", "5m", "15m", "1h", "4h", "1d"];
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function Chart({ coin }: { coin: string }) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<{ c: ISeriesApi<"Candlestick">; v: ISeriesApi<"Histogram"> } | null>(null);
  const lines = useRef<IPriceLine[]>([]);
  const [interval, setIntervalState] = useState<Interval>(() => (localStorage.getItem("wick.interval") as Interval) || "15m");
  const [hover, setHover] = useState<Candle | null>(null);
  const [last, setLast] = useState<Candle | null>(null);
  const { account, byCoin } = useStore();

  useEffect(() => {
    if (!host.current) return;
    const up = css("--up"), down = css("--down");
    const c = createChart(host.current, {
      autoSize: true,
      layout: { background: { color: "transparent" }, textColor: css("--muted"), fontFamily: "JetBrains Mono, ui-monospace, monospace", fontSize: 11 },
      grid: { vertLines: { color: css("--grid") }, horzLines: { color: css("--grid") } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: css("--line-strong"), labelBackgroundColor: css("--panel-2") }, horzLine: { color: css("--line-strong"), labelBackgroundColor: css("--panel-2") } },
      rightPriceScale: { borderColor: css("--line"), scaleMargins: { top: 0.08, bottom: 0.22 } },
      timeScale: { borderColor: css("--line"), timeVisible: true, secondsVisible: false, rightOffset: 6 },
      localization: { priceFormatter: (p: number) => px(p) },
    });
    const cs = c.addCandlestickSeries({ upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down, priceLineColor: css("--accent") });
    const vs = c.addHistogramSeries({ priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
    c.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    c.subscribeCrosshairMove((p) => {
      const d = p.seriesData.get(cs) as { open: number; high: number; low: number; close: number; time: number } | undefined;
      setHover(d ? { time: d.time, open: d.open, high: d.high, low: d.low, close: d.close, volume: 0 } : null);
    });
    chart.current = c; series.current = { c: cs, v: vs };
    return () => { c.remove(); chart.current = null; series.current = null; lines.current = []; };
  }, []);

  useEffect(() => {
    let alive = true;
    const s = series.current;
    if (!s) return;
    const up = css("--up-a"), down = css("--down-a");
    const vol = (k: Candle) => ({ time: k.time as UTCTimestamp, value: k.volume, color: k.close >= k.open ? up : down });
    s.c.setData([]); s.v.setData([]);
    candles(coin, interval).then((rows) => {
      if (!alive || !series.current) return;
      s.c.setData(rows.map((k) => ({ ...k, time: k.time as UTCTimestamp })));
      s.v.setData(rows.map(vol));
      setLast(rows.at(-1) ?? null);
      chart.current?.timeScale().fitContent();
      chart.current?.timeScale().scrollToRealTime();
    }).catch(() => {});
    const off = subscribe({ type: "candle", coin, interval }, (d) => {
      if (!alive || !series.current) return;
      const k = toCandle(d as Parameters<typeof toCandle>[0]);
      try { s.c.update({ ...k, time: k.time as UTCTimestamp }); s.v.update(vol(k)); setLast(k); } catch { /* out-of-order bar */ }
    });
    return () => { alive = false; off(); };
  }, [coin, interval]);

  const pos = account.positions[coin];
  const orders = account.orders.filter((o) => o.coin === coin);
  const sig = JSON.stringify([pos?.entry, pos?.margin, pos?.size, pos?.tp, pos?.sl, orders.map((o) => [o.id, o.px])]);
  useEffect(() => {
    const s = series.current;
    if (!s) return;
    lines.current.forEach((l) => s.c.removePriceLine(l));
    lines.current = [];
    const add = (price: number, color: string, title: string, style = LineStyle.Solid) => lines.current.push(s.c.createPriceLine({ price, color, title, lineWidth: 1, lineStyle: style, axisLabelVisible: true }));
    if (pos) {
      add(pos.entry, css("--text"), `${pos.side === "long" ? "LONG" : "SHORT"} ${pos.size.toPrecision(4)}`);
      add(liqPrice(pos), css("--down"), "LIQ", LineStyle.Dotted);
      if (pos.tp) add(pos.tp, css("--up"), "TP", LineStyle.Dashed);
      if (pos.sl) add(pos.sl, css("--warn"), "SL", LineStyle.Dashed);
    }
    for (const o of orders) add(o.px, o.dir === "buy" ? css("--up") : css("--down"), `LIMIT ${o.dir.toUpperCase()}`, LineStyle.LargeDashed);
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  const k = hover ?? last;
  const chg = k ? k.close / k.open - 1 : 0;
  const pick = (v: Interval) => { setIntervalState(v); try { localStorage.setItem("wick.interval", v); } catch { /* ignore */ } };
  return (
    <section className="panel chart-panel">
      <div className="chart-top">
        <div className="seg small">{INTERVALS.map((v) => <button key={v} className={v === interval ? "on" : ""} onClick={() => pick(v)}>{v}</button>)}</div>
        {k && <div className="ohlc mono"><span>O <b>{px(k.open)}</b></span><span>H <b>{px(k.high)}</b></span><span>L <b>{px(k.low)}</b></span><span>C <b>{px(k.close)}</b></span><span className={chg >= 0 ? "up" : "down"}>{(chg * 100).toFixed(2)}%</span></div>}
        <span className="chart-tag mono">{byCoin[coin]?.display ?? coin}-USD · {interval}</span>
      </div>
      <div className="chart-host" ref={host} />
    </section>
  );
}
