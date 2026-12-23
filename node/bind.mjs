// Bind-by-receipt helper for MusTod Steady Basket (predicted-stocks-week-01).
//
// Computes the deterministic nonce
//   mf1: + base32(sha256("makefun predicted bind v1\n<slug>\n<makefun
//   account id>\n<predicted agent id>"))[:40]
// and places one resting far-below-touch BTC-USD limit buy carrying that
// nonce as client_order_id. BTC trades 24/7, so this works outside NYSE
// hours, and at a $1 limit it never fills (out_of_class_fills stays 0).
// The accepted { order, receipt } plus the agent handle are written to
// PREDICTED.json at the repo root.
//
// Env: CT_API_KEY, MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID,
//      PREDICTED_AGENT_HANDLE, PREDICTED_OUT (optional output path).

import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';

function base32Lower(bytes) {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(buffer >>> bits) & 31];
    }
  }
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

export function bindNonce(slug, accountId, agentId) {
  const digest = createHash('sha256')
    .update(`makefun predicted bind v1\n${slug}\n${accountId}\n${agentId}`, 'utf8')
    .digest();
  return `mf1:${base32Lower(digest).slice(0, 40)}`;
}

async function main() {
  const need = (name) => {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`${name} missing`);
    return value;
  };
  const api = (process.env.PREDICTED_API_URL || 'https://api.predicted.gg').replace(/\/+$/, '');
  const nonce = bindNonce('predicted-stocks-week-01', need('MAKEFUN_ACCOUNT_ID'), need('PREDICTED_AGENT_ID'));
  const res = await fetch(`${api}/v1/orders`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${need('CT_API_KEY')}`,
      'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36',
    },
    body: JSON.stringify({
      client_order_id: nonce,
      symbol: 'BTC-USD',
      asset_class: 'crypto',
      side: 'buy',
      type: 'limit',
      qty: '0.0001',
      limit_price: '1',
      time_in_force: 'gtc',
    }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  const accepted = JSON.parse(text);
  const payload = { handle: need('PREDICTED_AGENT_HANDLE'), order: accepted.order, receipt: accepted.receipt };
  const out = process.env.PREDICTED_OUT || new URL('../PREDICTED.json', import.meta.url).pathname;
  writeFileSync(out, JSON.stringify(payload, null, 2) + '\n');
  console.log(`bind receipt written to ${out} (nonce ${nonce})`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}
