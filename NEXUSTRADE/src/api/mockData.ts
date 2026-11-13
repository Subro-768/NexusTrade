import type {
  Quote,
  OptionContract,
  NewsItem,
  TradeRecord,
  AccountSummary,
  AiResearchCandidate,
  MarketAlert,
  OhlcBar,
  MarketStatusInfo
} from './types.ts';

export const MOCK_PROVIDER_NAME = 'NexusTrade Mock Provider (Simulated)';

export const getMockMarketStatus = (): MarketStatusInfo => {
  const now = new Date();
  // IST is UTC + 5:30
  const istOffset = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(now.getTime() + (now.getTimezoneOffset() * 60000) + istOffset);
  const hours = istDate.getHours();
  const minutes = istDate.getMinutes();
  const day = istDate.getDay();

  const isWeekend = day === 0 || day === 6;
  const totalMinutes = hours * 60 + minutes;

  let session: MarketStatusInfo['session'] = 'CLOSED';
  if (isWeekend) {
    session = 'CLOSED';
  } else if (totalMinutes >= 540 && totalMinutes < 555) {
    session = 'PRE_MARKET'; // 9:00 - 9:15 IST
  } else if (totalMinutes >= 555 && totalMinutes <= 930) {
    session = 'OPEN'; // 9:15 - 15:30 IST
  } else if (totalMinutes > 930 && totalMinutes <= 960) {
    session = 'POST_MARKET'; // 15:30 - 16:00 IST
  } else {
    session = 'CLOSED';
  }

  return {
    session,
    exchange: 'NSE',
    timezone: 'Asia/Kolkata (IST)',
    currentTimeIst: istDate.toLocaleTimeString('en-IN', { hour12: false }),
    isTradingDay: !isWeekend,
    marketOpenTime: '09:15:00 IST',
    marketCloseTime: '15:30:00 IST'
  };
};

export const MOCK_QUOTES: Record<string, Quote> = {
  'NIFTY 50': {
    symbol: 'NIFTY 50',
    price: 24285.50,
    open: 24190.20,
    high: 24340.80,
    low: 24175.10,
    close: 24200.00,
    volume: 184520000,
    change: 85.50,
    changePercent: 0.35,
    provider: MOCK_PROVIDER_NAME,
    as_of: new Date().toISOString(),
    mock: true
  },
  'BANKNIFTY': {
    symbol: 'BANKNIFTY',
    price: 52140.25,
    open: 51950.00,
    high: 52280.50,
    low: 51890.10,
    close: 51980.00,
    volume: 98450000,
    change: 160.25,
    changePercent: 0.31,
    provider: MOCK_PROVIDER_NAME,
    as_of: new Date().toISOString(),
    mock: true
  },
  'FINNIFTY': {
    symbol: 'FINNIFTY',
    price: 23610.80,
    open: 23550.00,
    high: 23680.00,
    low: 23520.40,
    close: 23560.10,
    volume: 34200000,
    change: 50.70,
    changePercent: 0.22,
    provider: MOCK_PROVIDER_NAME,
    as_of: new Date().toISOString(),
    mock: true
  },
  'RELIANCE': {
    symbol: 'RELIANCE',
    price: 2985.40,
    open: 2960.00,
    high: 3005.00,
    low: 2955.20,
    close: 2965.10,
    volume: 6840000,
    change: 20.30,
    changePercent: 0.68,
    provider: MOCK_PROVIDER_NAME,
    as_of: new Date().toISOString(),
    mock: true
  },
  'TCS': {
    symbol: 'TCS',
    price: 4120.00,
    open: 4150.00,
    high: 4165.50,
    low: 4105.00,
    close: 4145.00,
    volume: 2430000,
    change: -25.00,
    changePercent: -0.60,
    provider: MOCK_PROVIDER_NAME,
    as_of: new Date().toISOString(),
    mock: true
  },
  'HDFCBANK': {
    symbol: 'HDFCBANK',
    price: 1745.80,
    open: 1735.00,
    high: 1752.40,
    low: 1730.00,
    close: 1738.50,
    volume: 14200000,
    change: 7.30,
    changePercent: 0.42,
    provider: MOCK_PROVIDER_NAME,
    as_of: new Date().toISOString(),
    mock: true
  },
  'INFY': {
    symbol: 'INFY',
    price: 1860.25,
    open: 1875.00,
    high: 1880.00,
    low: 1852.10,
    close: 1872.00,
    volume: 5890000,
    change: -11.75,
    changePercent: -0.63,
    provider: MOCK_PROVIDER_NAME,
    as_of: new Date().toISOString(),
    mock: true
  },
  'ICICIBANK': {
    symbol: 'ICICIBANK',
    price: 1285.50,
    open: 1272.00,
    high: 1292.00,
    low: 1270.00,
    close: 1274.00,
    volume: 9150000,
    change: 11.50,
    changePercent: 0.90,
    provider: MOCK_PROVIDER_NAME,
    as_of: new Date().toISOString(),
    mock: true
  },
  'TATAMOTORS': {
    symbol: 'TATAMOTORS',
    price: 840.60,
    open: 845.00,
    high: 848.50,
    low: 835.00,
    close: 844.00,
    volume: 8750000,
    change: -3.40,
    changePercent: -0.40,
    provider: MOCK_PROVIDER_NAME,
    as_of: new Date().toISOString(),
    mock: true
  },
  'BHARTIARTL': {
    symbol: 'BHARTIARTL',
    price: 1610.15,
    open: 1595.00,
    high: 1618.00,
    low: 1592.00,
    close: 1598.00,
    volume: 4320000,
    change: 12.15,
    changePercent: 0.76,
    provider: MOCK_PROVIDER_NAME,
    as_of: new Date().toISOString(),
    mock: true
  }
};

export const generateMockOptionChain = (spotPrice: number = 24285.50): OptionContract[] => {
  const strikes: number[] = [];
  const baseStrike = Math.round(spotPrice / 50) * 50;
  // 15 strikes below, ATM, 15 strikes above (31 strikes total = 62 contracts)
  for (let i = -15; i <= 15; i++) {
    strikes.push(baseStrike + i * 50);
  }

  const contracts: OptionContract[] = [];
  // Opaque simulation key only; it is intentionally not shown as an exchange expiry date.
  const expiry = 'SIMULATED';
  const as_of = new Date().toISOString();

  strikes.forEach(strike => {
    const dist = strike - spotPrice;
    
    // Call calculation approximation for mock display
    const callIntrinsic = Math.max(0, spotPrice - strike);
    const callTimeValue = Math.max(12, 140 - Math.abs(dist) * 0.18);
    const callLtp = Number((callIntrinsic + callTimeValue).toFixed(2));
    const callDelta = Number((1 / (1 + Math.exp(dist / 120))).toFixed(2));
    
    // Put calculation
    const putIntrinsic = Math.max(0, strike - spotPrice);
    const putTimeValue = Math.max(12, 140 - Math.abs(dist) * 0.18);
    const putLtp = Number((putIntrinsic + putTimeValue).toFixed(2));
    const putDelta = Number((callDelta - 1).toFixed(2));

    const iv = Number((13.2 + Math.abs(dist) * 0.008).toFixed(2));

    // Call Contract
    contracts.push({
      symbol: `NIFTY${expiry}${strike}CE`,
      expiry,
      strike,
      option_type: 'CE',
      bid: Number((callLtp - 0.5).toFixed(2)),
      ask: Number((callLtp + 0.5).toFixed(2)),
      last: callLtp,
      iv,
      delta: callDelta,
      gamma: 0.0012,
      theta: -8.45,
      vega: 14.20,
      oi: Math.floor(Math.max(15000, 180000 - Math.abs(dist) * 120)),
      oi_change: Math.floor((Math.random() * 20000) - 10000),
      volume: Math.floor(Math.max(25000, 320000 - Math.abs(dist) * 200)),
      provider: MOCK_PROVIDER_NAME,
      as_of,
      mock: true
    });

    // Put Contract
    contracts.push({
      symbol: `NIFTY${expiry}${strike}PE`,
      expiry,
      strike,
      option_type: 'PE',
      bid: Number((putLtp - 0.5).toFixed(2)),
      ask: Number((putLtp + 0.5).toFixed(2)),
      last: putLtp,
      iv,
      delta: putDelta,
      gamma: 0.0012,
      theta: -8.30,
      vega: 14.15,
      oi: Math.floor(Math.max(18000, 210000 - Math.abs(dist) * 140)),
      oi_change: Math.floor((Math.random() * 20000) - 10000),
      volume: Math.floor(Math.max(30000, 350000 - Math.abs(dist) * 220)),
      provider: MOCK_PROVIDER_NAME,
      as_of,
      mock: true
    });
  });

  return contracts;
};

/* Legacy fixture exports are retained only for source compatibility. Live pages do not use these values. */

export const MOCK_NEWS: NewsItem[] = [
  {
    id: 'news-1',
    title: 'RBI Monetary Policy Committee maintains repo rate at 6.50%; highlights domestic resilience',
    source: 'Financial Express (Simulated)',
    url: 'https://example.com/mock-rbi-policy',
    published_at: new Date(Date.now() - 3600000).toISOString(),
    summary: 'The MPC retained the policy repo rate at 6.50% while noting steady manufacturing growth and moderating core inflation.',
    category: 'Macro',
    sentiment: 'Neutral',
    provider: MOCK_PROVIDER_NAME,
    mock: true
  },
  {
    id: 'news-2',
    title: 'Reliance Retail announces expansion in tier-2 logistics infrastructure',
    source: 'Mint (Simulated)',
    url: 'https://example.com/mock-reliance',
    published_at: new Date(Date.now() - 7200000).toISOString(),
    summary: 'Retail arm outlines capital expenditure plan focusing on automated fulfillment centers across western and southern corridors.',
    category: 'Corporate',
    sentiment: 'Bullish',
    provider: MOCK_PROVIDER_NAME,
    mock: true
  },
  {
    id: 'news-3',
    title: 'NIFTY IT consolidates near 41,500 following mixed US tech earnings guidance',
    source: 'Economic Times (Simulated)',
    url: 'https://example.com/mock-nifty-it',
    published_at: new Date(Date.now() - 14400000).toISOString(),
    summary: 'Major tier-1 IT counters trade in a tight range as foreign institutional activity remains balanced.',
    category: 'Indices',
    sentiment: 'Neutral',
    provider: MOCK_PROVIDER_NAME,
    mock: true
  },
  {
    id: 'news-4',
    title: 'Crude Oil stabilizes near $74/bbl as OPEC+ maintains supply discipline',
    source: 'Business Standard (Simulated)',
    url: 'https://example.com/mock-crude',
    published_at: new Date(Date.now() - 28800000).toISOString(),
    summary: 'Brent crude remains range-bound, offering fiscal comfort for Indian state-owned refiners and paint manufacturers.',
    category: 'Commodities',
    sentiment: 'Bullish',
    provider: MOCK_PROVIDER_NAME,
    mock: true
  }
];

export const MOCK_AI_RESEARCH: AiResearchCandidate[] = [
  {
    id: 'cand-1',
    symbol: 'NIFTY 50',
    title: 'NIFTY Bull Call Spread (24250 / 24450 CE)',
    instrumentType: 'OPTION_SPREAD',
    bias: 'BULLISH',
    timeframe: 'Weekly Expiry (4 Days)',
    thesis: 'Index holding key 20-day EMA support with positive PCR divergence at 24,200 strike. FII short-covering observed.',
    catalysts: [
      'Banking heavyweights holding above critical swing highs',
      'Option open interest build-up at 24,200 PE offering strong floor',
      'India VIX sub-14 indicates orderly market conditions'
    ],
    suggestedEntry: 52.40,
    stopLoss: 24.00,
    target: 95.00,
    estimatedMaxLossPaise: 14200, // Illustrative value only; not validated for a real option lot.
    riskRewardRatio: '1 : 2.1',
    deterministicStatus: 'INSUFFICIENT_DATA',
    researchStatus: 'research_candidate',
    deterministicNotes: 'Illustrative mock research only; no deterministic order risk validation was performed.',
    generatedAt: new Date(Date.now() - 5400000).toISOString(),
    modelAdapter: 'Illustrative sample (no model used)',
    dataSource: MOCK_PROVIDER_NAME,
    isMock: true
  },
  {
    id: 'cand-2',
    symbol: 'RELIANCE',
    title: 'RELIANCE Consolidation Range Breakout',
    instrumentType: 'EQUITY',
    bias: 'BULLISH',
    timeframe: 'Swing (3-7 Sessions)',
    thesis: 'Volume expansion observed above ₹2,975 with RSI escaping neutral 50 zone towards 62. Sectoral tailwinds in energy.',
    catalysts: [
      'Refining margin expectations improved month-on-month',
      'Institutional accumulation signature on 1-hour timeframe'
    ],
    suggestedEntry: 2985.00,
    stopLoss: 2940.00,
    target: 3075.00,
    estimatedMaxLossPaise: 4500, // ₹45.00 loss if 1 share paper traded
    riskRewardRatio: '1 : 2.0',
    deterministicStatus: 'INSUFFICIENT_DATA',
    researchStatus: 'research_candidate',
    deterministicNotes: 'Illustrative mock research only; no deterministic order risk validation was performed.',
    generatedAt: new Date(Date.now() - 10800000).toISOString(),
    modelAdapter: 'Illustrative sample (no model used)',
    dataSource: MOCK_PROVIDER_NAME,
    isMock: true
  },
  {
    id: 'cand-3',
    symbol: 'TCS',
    title: 'TCS Mean Reversion Setup',
    instrumentType: 'EQUITY',
    bias: 'BEARISH',
    timeframe: 'Intraday / Short-term',
    thesis: 'Encountered heavy supply rejection at ₹4,165 with negative volume delta.',
    catalysts: [
      'Failed breakout above upper Bollinger band',
      'Cross-currency headwinds affecting quarterly estimates'
    ],
    suggestedEntry: 4120.00,
    stopLoss: 4160.00,
    target: 4040.00,
    estimatedMaxLossPaise: 8000,
    riskRewardRatio: '1 : 2.0',
    deterministicStatus: 'INSUFFICIENT_DATA',
    researchStatus: 'research_candidate',
    deterministicNotes: 'Illustrative mock research only; no deterministic order risk validation was performed.',
    generatedAt: new Date(Date.now() - 18000000).toISOString(),
    modelAdapter: 'Illustrative sample (no model used)',
    dataSource: MOCK_PROVIDER_NAME,
    isMock: true
  }
];

export const MOCK_ALERTS: MarketAlert[] = [
  {
    id: 'alt-1',
    symbol: 'NIFTY 50',
    type: 'AI_SIGNAL',
    title: 'AI Research Candidate Generated',
    message: 'Illustrative research example. It is not a live signal and has not passed order risk validation.',
    severity: 'info',
    status: 'ACTIVE',
    triggeredAt: new Date(Date.now() - 3600000).toISOString(),
    isMock: true
  },
  {
    id: 'alt-2',
    symbol: 'RELIANCE',
    type: 'PRICE_ABOVE',
    title: 'Price Cross Above ₹2,980',
    message: 'Sample alert only. No price-cross monitoring is active.',
    severity: 'info',
    status: 'ACTIVE',
    triggeredAt: new Date(Date.now() - 7200000).toISOString(),
    priceAtTrigger: 2982.50,
    targetValue: 2980.00,
    isMock: true
  },
  {
    id: 'alt-3',
    symbol: 'PORTFOLIO',
    type: 'RISK_LIMIT',
    title: 'Capital Preservation Check OK',
    message: 'Illustrative reminder only. Account state is not monitored by this sample.',
    severity: 'info',
    status: 'REVIEWED',
    triggeredAt: new Date(Date.now() - 86400000).toISOString(),
    isMock: true
  }
];

export const generateMockCandles = (symbol: string, count: number = 60): OhlcBar[] => {
  const bars: OhlcBar[] = [];
  const baseQuote = MOCK_QUOTES[symbol] || MOCK_QUOTES['NIFTY 50'];
  let currentClose = baseQuote.price * 0.98;
  const now = Math.floor(Date.now() / 1000);
  const intervalSeconds = 300; // 5 minute bars

  for (let i = count; i >= 0; i--) {
    const time = now - (i * intervalSeconds);
    const volatility = baseQuote.price * 0.0025;
    const change = (Math.random() - 0.48) * volatility;
    const open = Number((currentClose).toFixed(2));
    const close = Number((open + change).toFixed(2));
    const high = Number((Math.max(open, close) + Math.random() * volatility * 0.6).toFixed(2));
    const low = Number((Math.min(open, close) - Math.random() * volatility * 0.6).toFixed(2));
    const volume = Math.floor(Math.random() * 80000 + 20000);

    bars.push({ time, open, high, low, close, volume });
    currentClose = close;
  }

  // Ensure last bar close matches current quote price
  if (bars.length > 0) {
    const last = bars[bars.length - 1];
    last.close = baseQuote.price;
    last.high = Math.max(last.high, baseQuote.price);
    last.low = Math.min(last.low, baseQuote.price);
  }

  return bars;
};

/** Legacy test fixture only. Do not use as a portfolio fallback. */
export const INITIAL_MOCK_ACCOUNT: AccountSummary = {
  initial_capital_paise: 100000, // ₹1,000.00
  cash_paise: 16290,             // ₹162.90 after buying the simulated holding
  realized_pnl_paise: 0,
  unrealized_pnl_paise: 350,     // +₹3.50 simulated gain
  positions: {
    'TATAMOTORS': 1
  },
  open_positions: [
    {
      symbol: 'TATAMOTORS',
      quantity: 1,
      average_price_paise: 83710, // ₹837.10 entry
      current_price_paise: 84060, // ₹840.60 LTP
      cost_basis_paise: 83710,
      market_value_paise: 84060,
      unrealized_pnl_paise: 350,  // +₹3.50
      data_source: MOCK_PROVIDER_NAME,
      is_mock: true,
      is_stale: false
    }
  ],
  equity_paise: 100350,
  valuation_complete: true,
  missing_quote_symbols: []
};

/** Legacy test fixture only. Do not use as a trade-history fallback. */
export const INITIAL_MOCK_TRADES: TradeRecord[] = [
  {
    id: 1,
    symbol: 'TATAMOTORS',
    side: 'BUY',
    quantity: 1,
    price_paise: 83710,
    occurred_at: new Date(Date.now() - 14400000).toISOString(),
    data_source: MOCK_PROVIDER_NAME,
    is_mock: true,
    pnl_paise: 0,
    realized_pnl_paise: 0,
    status: 'FILLED',
    order_id: 1,
    risk_decision: { accepted: true, policy_version: 'mock-only', reasons: [] }
  }
];
