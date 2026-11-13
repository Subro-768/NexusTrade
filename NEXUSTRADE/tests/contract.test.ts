import test from 'node:test';
import assert from 'node:assert/strict';
import { apiClient } from '../src/api/client.ts';
import { getMockMarketStatus, MOCK_QUOTES, generateMockOptionChain } from '../src/api/mockData.ts';

let submittedOrder: Record<string, unknown> | null = null;
let orderPostCount = 0;
apiClient.setBaseUrl('http://127.0.0.1:8765');
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.pathname === '/health') throw new Error('offline fixture');
  if (url.pathname.startsWith('/api/v1/market/quote/')) {
    const symbol = decodeURIComponent(url.pathname.split('/').pop() || '');
    const price = symbol === 'TATAMOTORS' ? 98520 : 2456025;
    return Response.json({
      symbol, price_paise: price, provider: 'mock', is_mock: true,
      updated_at: new Date().toISOString(), is_stale: false, exchange: 'NSE', name: symbol,
      instrument_type: symbol.includes('NIFTY') ? 'INDEX' : 'EQUITY', currency: 'INR',
      open: price / 100, high: price / 100 + 2, low: price / 100 - 2,
      previous_close: price / 100 - 1, volume: 1000, status: 'available',
      classification: 'mock', staleness_seconds: 0, error: null
    });
  }
  if (url.pathname.startsWith('/api/v1/market/candles/')) {
    const symbol = decodeURIComponent(url.pathname.split('/').pop() || '');
    const interval = url.searchParams.get('interval') || '5m';
    return Response.json([{ symbol, exchange: 'NSE', interval,
      timestamp: new Date(Date.now() - 60_000).toISOString(), open: 10, high: 12, low: 9,
      close: 11, volume: 100, provider: 'mock', classification: 'mock', is_stale: false, error: null }]);
  }
  if (url.pathname === '/api/v1/market/status/NSE') {
    return Response.json({ exchange: 'NSE', session: 'OPEN', timezone: 'Asia/Kolkata',
      as_of: new Date().toISOString(), provider: 'mock', classification: 'mock',
      is_trading_day: true, market_open_time: '09:15', market_close_time: '15:30' });
  }
  if (url.pathname === '/api/v1/market/cache/invalidate') {
    return Response.json({ invalidated: true, scope: 'in-memory market-data cache' });
  }
  if (url.pathname === '/api/v1/market/instruments/search') {
    const q = url.searchParams.get('q') || '';
    return Response.json([
      { symbol: 'TATAMOTORS', name: 'Tata Motors', exchange: 'NSE', instrument_type: 'EQUITY', currency: 'INR', provider_symbol: 'TATAMOTORS.NS' },
      { symbol: 'TATAMOTORS', name: 'Tata Motors', exchange: 'BSE', instrument_type: 'EQUITY', currency: 'INR', provider_symbol: 'TATAMOTORS.BO' }
    ].filter((item) => `${item.symbol} ${item.name}`.toLowerCase().includes(q.toLowerCase())));
  }
  if (url.pathname === '/ai/skill/run/RELIANCE') {
    return Response.json({
      status: 'no_setup', instrument: 'RELIANCE', market: 'NSE', direction: 'neutral',
      supporting_evidence: [], data_timestamp: new Date().toISOString(),
      data_freshness: 'fresh', confidence_explanation: 'AI disabled',
      risk_warnings: ['No setup generated']
    });
  }
  if (url.pathname === '/api/v1/paper/orders') {
    orderPostCount += 1;
    submittedOrder = JSON.parse(String(init?.body || '{}'));
    return Response.json({
      id: 10, order_id: 20, symbol: 'TATAMOTORS', side: 'BUY', quantity: 1,
      price_paise: 98520, occurred_at: new Date().toISOString(),
      data_source: 'mock', is_mock: true, realized_pnl_paise: 0, status: 'FILLED',
      risk_decision: { accepted: true, policy_version: 'long-only-cash-v1', reasons: [] }
    });
  }
  if (url.pathname === '/api/v1/paper/orders/preview') {
    return Response.json({
      symbol: 'TATAMOTORS', side: 'BUY', quantity: 1, order_type: 'MARKET',
      estimated_price_paise: 98520, estimated_total_paise: 98520,
      available_cash_paise: 100000, available_position_quantity: 0,
      risk_checks: [{ name: 'available_cash', passed: true, reason: 'Sufficient cash' }],
      quote: { provider: 'mock', is_mock: true, as_of: new Date().toISOString(), is_stale: false },
      executable: true
    });
  }
  throw new Error(`Unexpected test URL: ${url.pathname}`);
};

test('NexusTrade API Client: Offline Fallback', async () => {
  // When backend is offline, health check returns false without throwing
  const health = await apiClient.checkHealth();
  assert.equal(typeof health.isOnline, 'boolean');
  assert.equal(typeof health.latencyMs, 'number');
});

test('NexusTrade API Client: Quotes retrieval and contract compliance', async () => {
  const quote = await apiClient.getQuote('NIFTY 50');
  assert.equal(quote.symbol, 'NIFTY 50');
  assert.ok(quote.price > 0, 'Price must be positive');
  assert.equal(typeof quote.provider, 'string');
  assert.equal(typeof quote.mock, 'boolean');
  assert.ok(quote.as_of, 'as_of timestamp must exist');
  assert.equal(quote.exchange, 'NSE');
  assert.equal(quote.classification, 'mock');
});

test('market-data API validates candles and returns backend status', async () => {
  const candles = await apiClient.getCandles('RELIANCE', 20, '15m');
  assert.equal(candles.length, 1);
  assert.equal(candles[0].classification, 'mock');
  const status = await apiClient.getMarketStatus();
  assert.equal(status.session, 'OPEN');
  assert.equal(status.classification, 'mock');
  await apiClient.invalidateMarketDataCache();
});

test('instrument search preserves separate exchange listings and validates provider results', async () => {
  const results = await apiClient.searchInstruments('Tata', 30);
  assert.equal(results.length, 2);
  assert.deepEqual(results.map((instrument) => instrument.exchange), ['NSE', 'BSE']);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json([{ symbol: 'X', name: 'X', exchange: 'NYSE', instrument_type: 'EQUITY', currency: 'INR', provider_symbol: 'X' }]);
  try { await assert.rejects(() => apiClient.searchInstruments('X'), /invalid instrument search/i); }
  finally { globalThis.fetch = originalFetch; }
});

test('market quote does not silently substitute a frontend mock when the API is unavailable', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('offline'); };
  try { await assert.rejects(() => apiClient.getQuote('RELIANCE'), /offline/i); }
  finally { globalThis.fetch = originalFetch; }
});

test('NexusTrade Market Status: IST Session Logic', () => {
  const status = getMockMarketStatus();
  assert.equal(status.exchange, 'NSE');
  assert.equal(status.timezone, 'Asia/Kolkata (IST)');
  assert.ok(['OPEN', 'CLOSED', 'PRE_MARKET', 'POST_MARKET', 'HOLIDAY'].includes(status.session));
  assert.ok(status.currentTimeIst.length > 0);
});

test('NexusTrade Options Chain: ATM and Greeks structure', async () => {
  const chain = await apiClient.getOptionChain('NIFTY 50');
  assert.ok(chain.length > 0, 'Options chain must contain contracts');

  const ceContracts = chain.filter(c => c.option_type === 'CE');
  const peContracts = chain.filter(c => c.option_type === 'PE');
  assert.ok(ceContracts.length > 0, 'Must have Call options');
  assert.ok(peContracts.length > 0, 'Must have Put options');

  // Verify strikes are spaced 50 points apart
  const strikes = Array.from(new Set(chain.map(c => c.strike))).sort((a, b) => a - b);
  assert.ok(strikes.length >= 10, 'Should have at least 10 strikes around ATM');
  for (let i = 1; i < strikes.length; i++) {
    assert.equal(strikes[i] - strikes[i - 1], 50, 'Strikes should be incremented by 50');
  }

  // Contract fields must be typed and labeled mock
  for (const c of chain) {
    assert.equal(c.mock, true, 'Mock contracts must be labeled mock: true');
    assert.ok(c.last !== undefined && c.last >= 0, 'LTP must be non-negative');
  }
});

test('NexusTrade Day Trader Skill: AI Research schema validation', async () => {
  const candidates = await apiClient.getAiResearch();
  assert.ok(candidates.length > 0, 'Should return research candidates');

  const candidate = candidates[0];
  assert.ok(candidate.symbol, 'Candidate must specify symbol');
  assert.ok(['BULLISH', 'BEARISH', 'NEUTRAL'].includes(candidate.bias));
  assert.ok(['VALIDATED', 'REJECTED', 'INSUFFICIENT_DATA'].includes(candidate.deterministicStatus));
  assert.ok(candidate.suggestedEntry > 0, 'Suggested entry must be positive');
  assert.ok(candidate.stopLoss > 0, 'Stop loss must be positive');
  assert.ok(candidate.target > 0, 'Target must be positive');
  // Deterministic risk rule: max loss within ₹1,000 capital (100,000 paise)
  assert.ok(candidate.estimatedMaxLossPaise <= 100000, 'Max loss must be <= ₹1,000 virtual capital');
});

test('NexusTrade Paper Trading: Order creation and constraints', async () => {
  // Test paper order creation
  const order = await apiClient.createPaperOrder({
    symbol: 'TATAMOTORS',
    side: 'BUY',
    quantity: 1,
    client_order_id: 'frontend-contract-order-1',
    order_type: 'MARKET'
  });

  assert.equal(order.symbol, 'TATAMOTORS');
  assert.equal(order.side, 'BUY');
  assert.equal(order.quantity, 1);
  assert.ok(order.price_paise > 0);
  assert.equal(order.is_mock, true);
  assert.equal(submittedOrder?.confirm, true);
  assert.equal(submittedOrder?.order_type, 'MARKET');
  assert.equal(typeof submittedOrder?.client_order_id, 'string');
});

test('NexusTrade Day Trader Skill: Execution & Invalidation Fallback', async () => {
  const result = await apiClient.runDayTraderSkill('RELIANCE');
  assert.equal(result.symbol, 'RELIANCE');
  assert.ok(result.thesis.length > 0);
  assert.equal(result.suggestedEntry, null);
  assert.equal(result.stopLoss, null);
  assert.equal(result.target, null);
  assert.equal(result.estimatedMaxLossPaise, null);
  assert.equal(result.deterministicStatus, 'INSUFFICIENT_DATA');
  assert.equal(result.researchStatus, 'no_setup');
  assert.equal(result.isMock, true);
});

test('paper preview is server-derived and does not create an order before confirmation', async () => {
  const before = orderPostCount;
  const preview = await apiClient.previewPaperOrder({ symbol: 'TATAMOTORS', side: 'BUY', quantity: 1, order_type: 'MARKET' });
  assert.equal(preview.executable, true);
  assert.equal(preview.quote.is_mock, true);
  assert.equal(orderPostCount, before);
  const id = 'retry-idempotency-key-1';
  await apiClient.createPaperOrder({ symbol: 'TATAMOTORS', side: 'BUY', quantity: 1, client_order_id: id, order_type: 'MARKET' });
  await apiClient.createPaperOrder({ symbol: 'TATAMOTORS', side: 'BUY', quantity: 1, client_order_id: id, order_type: 'MARKET' });
  assert.equal(orderPostCount, before + 2);
  assert.equal(submittedOrder?.client_order_id, id);
});

test('malformed account data fails explicitly instead of falling back to mock capital', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ cash_paise: 100000 });
  try { await assert.rejects(() => apiClient.getAccountSummary(), /invalid paper account response/i); }
  finally { globalThis.fetch = originalFetch; }
});

test('backend unavailable account request rejects instead of substituting mock account', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('offline'); };
  try { await assert.rejects(() => apiClient.getAccountSummary(), /offline/i); }
  finally { globalThis.fetch = originalFetch; }
});

test('API client refuses non-localhost backend addresses', () => {
  assert.throws(() => apiClient.setBaseUrl('https://attacker.example'), /localhost only/i);
  assert.throws(() => apiClient.setBaseUrl('http://user:secret@127.0.0.1:8765'), /localhost only/i);
  assert.equal(apiClient.getBaseUrl(), 'http://127.0.0.1:8765');
});

test('malformed order preview is rejected explicitly', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ symbol: 'TATAMOTORS', executable: true });
  try {
    await assert.rejects(() => apiClient.previewPaperOrder({ symbol: 'TATAMOTORS', side: 'BUY', quantity: 1, order_type: 'MARKET' }), /invalid order preview/i);
  } finally { globalThis.fetch = originalFetch; }
});
