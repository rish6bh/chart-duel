"use client";

import { useEffect, useRef, useState } from "react";

export type Candle = { time: number; open: number; high: number; low: number; close: number };

/**
 * Live BTC/USD from Coinbase's free public websocket, built into 1-minute candles.
 * Both players connect to the same feed, so they see the same price action.
 */
export function useBtcFeed() {
  const [history, setHistory] = useState<Candle[]>([]);
  const [last, setLast] = useState<Candle | null>(null);
  const [price, setPrice] = useState<number | null>(null);
  const [live, setLive] = useState(false);
  const lastRef = useRef<Candle | null>(null);

  // Load recent candles once so the chart isn't empty.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/candles", { cache: "no-store" })
      .then((r) => r.json())
      .then((rows: Candle[]) => {
        if (cancelled || !Array.isArray(rows) || rows.length === 0) return;
        setHistory(rows);
        if (!lastRef.current) {
          lastRef.current = rows[rows.length - 1];
          setPrice(rows[rows.length - 1].close);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Stream ticks.
  useEffect(() => {
    let ws: WebSocket | null = null;
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let pending: { price: number; t: number } | null = null;

    // Push at most ~5 updates a second to React to keep phones smooth.
    const flush = setInterval(() => {
      if (!pending) return;
      const { price: p, t } = pending;
      pending = null;
      const bucket = Math.floor(t / 60) * 60;
      const prev = lastRef.current;
      let next: Candle;
      if (prev && prev.time === bucket) {
        next = { ...prev, high: Math.max(prev.high, p), low: Math.min(prev.low, p), close: p };
      } else if (prev && bucket < prev.time) {
        return; // stale tick
      } else {
        next = { time: bucket, open: prev?.close ?? p, high: p, low: p, close: p };
      }
      lastRef.current = next;
      setLast(next);
      setPrice(p);
    }, 200);

    const connect = () => {
      ws = new WebSocket("wss://ws-feed.exchange.coinbase.com");
      ws.onopen = () => {
        setLive(true);
        ws?.send(JSON.stringify({ type: "subscribe", product_ids: ["BTC-USD"], channels: ["ticker"] }));
      };
      ws.onmessage = (ev) => {
        try {
          const m = JSON.parse(ev.data as string);
          if (m.type === "ticker" && m.price) {
            pending = { price: Number(m.price), t: m.time ? Date.parse(m.time) / 1000 : Date.now() / 1000 };
          }
        } catch {
          // ignore bad message
        }
      };
      ws.onclose = () => {
        setLive(false);
        if (!stopped) retry = setTimeout(connect, 2000);
      };
      ws.onerror = () => ws?.close();
    };
    connect();

    return () => {
      stopped = true;
      clearInterval(flush);
      clearTimeout(retry);
      ws?.close();
    };
  }, []);

  return { history, last, price, live };
}
