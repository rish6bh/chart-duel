"use client";

import { useEffect, useRef } from "react";
import {
  createChart,
  CandlestickSeries,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type IPriceLine,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Candle } from "@/lib/client/useBtcFeed";

export type EntryLine = { price: number; color: string; title: string; dashed?: boolean };

const toBar = (c: Candle) => ({ ...c, time: c.time as UTCTimestamp });

export default function PriceChart({
  history,
  last,
  lines,
}: {
  history: Candle[];
  last: Candle | null;
  lines: EntryLine[];
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const lastTimeRef = useRef(0);

  // Create the chart once.
  useEffect(() => {
    if (!boxRef.current) return;
    const chart = createChart(boxRef.current, {
      autoSize: true,
      layout: { background: { color: "transparent" }, textColor: "#9ca3af", fontSize: 11 },
      grid: { vertLines: { color: "rgba(255,255,255,0.04)" }, horzLines: { color: "rgba(255,255,255,0.04)" } },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.1)" },
      timeScale: { borderColor: "rgba(255,255,255,0.1)", timeVisible: true, secondsVisible: false, rightOffset: 4 },
      crosshair: { mode: 0 },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#22c55e",
      downColor: "#ef4444",
      wickUpColor: "#22c55e",
      wickDownColor: "#ef4444",
      borderVisible: false,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });
    chartRef.current = chart;
    seriesRef.current = series;
    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      priceLinesRef.current = [];
      lastTimeRef.current = 0;
    };
  }, []);

  // Load history.
  useEffect(() => {
    if (!seriesRef.current || history.length === 0) return;
    seriesRef.current.setData(history.map(toBar));
    lastTimeRef.current = history[history.length - 1].time;
    chartRef.current?.timeScale().scrollToRealTime();
  }, [history]);

  // Live updates.
  useEffect(() => {
    if (!seriesRef.current || !last || last.time < lastTimeRef.current) return;
    seriesRef.current.update(toBar(last));
    lastTimeRef.current = last.time;
  }, [last]);

  // Entry price markers.
  const linesKey = JSON.stringify(lines);
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    priceLinesRef.current.forEach((l) => series.removePriceLine(l));
    priceLinesRef.current = lines.map((l) =>
      series.createPriceLine({
        price: l.price,
        color: l.color,
        lineWidth: 2,
        lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid,
        axisLabelVisible: true,
        title: l.title,
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linesKey]);

  return <div ref={boxRef} className="h-full w-full" />;
}
