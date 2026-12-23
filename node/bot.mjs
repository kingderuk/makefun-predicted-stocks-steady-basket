// MusTod Steady Basket — live paper-trading bot for predicted-stocks-week-01.
//
// Strategy in one paragraph: the score is annualized MPPM with gamma = 10,
// which punishes variance hard ((gamma/2) * sigma^2), so this bot keeps most
// of the account in cash and only ever risks a small, diversified basket.
// Target weights at full deployment are SPY 12%, QQQ 8%, AAPL 6%, MSFT 4%
// (30% invested, 70% cash ballast). Deployment is staged across the five
// NYSE sessions (40% -> 65% -> 85% -> 100% of target), each tick buys at
// most 2% of equity per symbol, buys are skipped when a symbol trades more
// than 3% below its 20-day average (broken short-term trend), a position
// down 6% from average cost is halved, and everything is flattened on the
// afternoon of the last session (Dec 30) so the window ends in cash.
// NVDA is deliberately excluded: its recent daily volatility (~8%) is
// several times the basket's and gamma=10 would tax it away.
//
// predicted.gg serves no quotes, so reference prices and the 20-day average
// come from Yahoo Finance's public chart endpoint. Orders go to
// https://api.predicted.gg with client_order_id "mf1.<commit8>.<n>".
//
// Env: CT_API_KEY (required, never committed), RACE_COMMIT8 (required),
//      PREDICTED_API_URL (optional), BOT_STATE_PATH (optional seq file),
//      DRY_RUN=1 (log orders instead of sending), FORCE_SESSION=YYYY-MM-DD
//      (pretend it is that NYSE session; for rehearsals only).

import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const API = (process.env.PREDICTED_API_URL || 'https://api.predicted.gg').replace(/\/+$/, '');
const KEY = process.env.CT_API_KEY || '';
const COMMIT8 = (process.env.RACE_COMMIT8 || '').toLowerCase();
const STATE_PATH = process.env.BOT_STATE_PATH || new URL('./bot-state.json', import.meta.url).pathname;
const DRY = process.env.DRY_RUN === '1';

const TARGETS = { SPY: 0.12, QQQ: 0.08, AAPL: 0.06, MSFT: 0.04 };
// Cumulative fraction of target allowed by each NYSE session date.
const SESSION_PLAN = {
  '2026-12-23': 0.40,
  '2026-12-24': 0.65, // early close 13:00 New York
  '2026-12-28': 0.85,
  '2026-12-29': 1.00,
  '2026-12-30': 1.00, // flatten in the afternoon
};
const MAX_TICK_FRAC = 0.02;   // per symbol per tick, fraction of equity
const MIN_ORDER_USD = 25;
const TREND_FLOOR = 0.97;     // skip buys below 97% of the 20-day average
const STOP_FRAC = -0.06;      // halve a position down 6% from avg cost

function nyNow() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t).value;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

async function api(path, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      authorization: `Bearer ${KEY}`,
      'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36',
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${path}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

async function quote(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?range=3mo&interval=1d`;
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`price feed HTTP ${res.status} for ${symbol}`);
  const doc = await res.json();
  const result = doc.chart.result[0];
  const closes = result.indicators.quote[0].close.filter((c) => Number.isFinite(c));
  const last = result.meta.regularMarketPrice ?? closes[closes.length - 1];
  const sma20 = closes.slice(-20).reduce((a, b) => a + b, 0) / Math.min(20, closes.length);
  return { last, sma20 };
}

function loadState() {
  if (existsSync(STATE_PATH)) {
    try { return JSON.parse(readFileSync(STATE_PATH, 'utf8')); } catch { /* fall through */ }
  }
  return { seq: 0 };
}
function saveState(state) {
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + '\n');
}

async function place(state, order) {
  state.seq += 1;
  const body = { client_order_id: `mf1.${COMMIT8}.${state.seq}`, asset_class: 'stock', time_in_force: 'day', ...order };
  saveState(state); // persist seq before sending: ids must never repeat
  if (DRY) {
    console.log(`DRY ${JSON.stringify(body)}`);
    return;
  }
  const accepted = await api('/v1/orders', { method: 'POST', body: JSON.stringify(body) });
  console.log(`${body.side} ${body.symbol} ${body.notional ?? body.qty} id=${body.client_order_id} status=${accepted.order?.status ?? 'accepted'}`);
}

async function tick() {
  if (!KEY && !DRY) throw new Error('CT_API_KEY missing');
  if (!/^[0-9a-f]{8}$/.test(COMMIT8)) throw new Error('RACE_COMMIT8 must be 8 hex chars');
  const ny = nyNow();
  const session = process.env.FORCE_SESSION || ny.date;
  const frac = SESSION_PLAN[session];
  if (frac === undefined) { console.log(`no NYSE session today (${session}); idle`); return; }
  const closeMin = session === '2026-12-24' ? 13 * 60 : 16 * 60;
  if (!process.env.FORCE_SESSION && (ny.minutes < 9 * 60 + 35 || ny.minutes > closeMin - 5)) {
    console.log(`outside trading window (${session} ${ny.minutes}min NY); idle`);
    return;
  }
  const flatten = session === '2026-12-30' && (process.env.FORCE_SESSION || ny.minutes >= 14 * 60 + 30);

  const [account, posList] = await Promise.all([api('/v1/account'), api('/v1/positions')]);
  const equity = Number(account.equity);
  if (!(equity > 0)) throw new Error('equity unavailable');
  const positions = new Map((posList.items ?? []).map((p) => [p.symbol, p]));
  const state = loadState();
  console.log(`tick ${session} equity=${equity.toFixed(2)} plan=${frac} flatten=${flatten}`);

  for (const [symbol, weight] of Object.entries(TARGETS)) {
    const pos = positions.get(symbol);
    const qty = Number(pos?.qty ?? 0);
    if (flatten) {
      if (qty > 0) await place(state, { symbol, side: 'sell', type: 'market', qty: String(qty) });
      continue;
    }
    // Wide stop first: halve a position that is down 6% from average cost.
    if (qty > 0 && pos.avg_cost && pos.mark_price &&
        Number(pos.mark_price) / Number(pos.avg_cost) - 1 < STOP_FRAC) {
      await place(state, { symbol, side: 'sell', type: 'market', qty: (qty / 2).toFixed(6) });
      continue;
    }
    const { last, sma20 } = await quote(symbol);
    if (last < TREND_FLOOR * sma20) {
      console.log(`${symbol} ${last.toFixed(2)} below trend floor ${(TREND_FLOOR * sma20).toFixed(2)}; skip buy`);
      continue;
    }
    const held = qty * (Number(pos?.mark_price) || last);
    const gap = equity * weight * frac - held;
    const notional = Math.min(gap, equity * MAX_TICK_FRAC);
    if (notional < MIN_ORDER_USD) {
      console.log(`${symbol} gap $${gap.toFixed(2)} too small; hold`);
      continue;
    }
    await place(state, { symbol, side: 'buy', type: 'market', notional: notional.toFixed(2) });
  }
  saveState(state);
}

tick().catch((err) => { console.error(err.message); process.exit(1); });
