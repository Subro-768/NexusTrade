import type {
  Quote,
  OptionContract,
  NewsItem,
  PaperOrderRequest,
  PaperOrderPreview,
  TradeRecord,
  AccountSummary,
  AiResearchCandidate,
  MarketAlert,
  MarketStatusInfo,
  OhlcBar,
  Instrument,
  AiStatus
} from './types.ts';
import {
  generateMockOptionChain,
  MOCK_NEWS,
  MOCK_AI_RESEARCH,
  MOCK_ALERTS,
  MOCK_PROVIDER_NAME
} from './mockData.ts';

const isRecord = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
const isSafeInt = (value: unknown): value is number => Number.isSafeInteger(value);
const isRiskDecision = (value: any) => isRecord(value) && typeof value.accepted === 'boolean' && typeof value.policy_version === 'string' && Array.isArray(value.reasons) && value.reasons.every((reason: unknown) => typeof reason === 'string');
const isTradeRecord = (value: any): value is TradeRecord => isRecord(value) && isSafeInt(value.id) && isSafeInt(value.order_id) &&
  typeof value.symbol === 'string' && ['BUY', 'SELL'].includes(value.side) && isSafeInt(value.quantity) && value.quantity > 0 &&
  isSafeInt(value.price_paise) && value.price_paise > 0 && typeof value.occurred_at === 'string' && !Number.isNaN(Date.parse(value.occurred_at)) &&
  typeof value.data_source === 'string' && typeof value.is_mock === 'boolean' && isSafeInt(value.realized_pnl_paise) &&
  value.status === 'FILLED' && isRiskDecision(value.risk_decision);
const isAccountSummary = (value: any): value is AccountSummary => isRecord(value) &&
  isSafeInt(value.initial_capital_paise) && isSafeInt(value.cash_paise) && isSafeInt(value.realized_pnl_paise) &&
  (value.unrealized_pnl_paise === null || isSafeInt(value.unrealized_pnl_paise)) &&
  (value.equity_paise === null || isSafeInt(value.equity_paise)) && typeof value.valuation_complete === 'boolean' &&
  isRecord(value.positions) && Object.values(value.positions).every((quantity) => isSafeInt(quantity) && quantity > 0) &&
  Array.isArray(value.open_positions) && value.open_positions.every((position: any) => isRecord(position) &&
    typeof position.symbol === 'string' && isSafeInt(position.quantity) && isSafeInt(position.average_price_paise) &&
    isSafeInt(position.cost_basis_paise) && typeof position.is_stale === 'boolean' &&
    (position.current_price_paise === null || isSafeInt(position.current_price_paise)) &&
    (position.market_value_paise === null || isSafeInt(position.market_value_paise)) &&
    (position.unrealized_pnl_paise === null || isSafeInt(position.unrealized_pnl_paise))) &&
  Array.isArray(value.missing_quote_symbols) && value.missing_quote_symbols.every((symbol: unknown) => typeof symbol === 'string');

function parsePreview(value: any): PaperOrderPreview {
  if (!isRecord(value) || typeof value.symbol !== 'string' || !['BUY', 'SELL'].includes(value.side) ||
      !isSafeInt(value.quantity) || value.quantity <= 0 || value.order_type !== 'MARKET' ||
      !isSafeInt(value.estimated_price_paise) || !isSafeInt(value.estimated_total_paise) ||
      !isSafeInt(value.available_cash_paise) || !isSafeInt(value.available_position_quantity) ||
      typeof value.executable !== 'boolean' || !Array.isArray(value.risk_checks) || value.risk_checks.some((check: any) =>
        !isRecord(check) || typeof check.name !== 'string' || typeof check.passed !== 'boolean' || typeof check.reason !== 'string') ||
      !isRecord(value.quote) || typeof value.quote.provider !== 'string' || typeof value.quote.is_mock !== 'boolean' ||
      typeof value.quote.is_stale !== 'boolean' || typeof value.quote.as_of !== 'string' || Number.isNaN(Date.parse(value.quote.as_of))) {
    throw new Error('Backend returned an invalid order preview response.');
  }
  return value as PaperOrderPreview;
}

export interface ApiClientConfig {
  baseUrl: string;
  timeoutMs: number;
}

export class NexusTradeApiClient {
  private baseUrl: string;
  private timeoutMs: number;
  private isOnline: boolean = false;

  constructor(config?: Partial<ApiClientConfig>) {
    this.baseUrl = 'http://127.0.0.1:8765';
    if (config?.baseUrl) this.setBaseUrl(config.baseUrl);
    this.timeoutMs = config?.timeoutMs || 3000;
  }

  public setBaseUrl(url: string) {
    let parsed: URL;
    try { parsed = new URL(url.trim()); }
    catch { throw new Error('Backend URL must be a valid localhost address.'); }
    if (!['http:', 'https:'].includes(parsed.protocol) ||
        !['127.0.0.1', 'localhost', '[::1]', '::1'].includes(parsed.hostname) ||
        parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
      throw new Error('NexusTrade accepts backend URLs on localhost only.');
    }
    this.baseUrl = parsed.origin;
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public getIsOnline(): boolean {
    return this.isOnline;
  }

  private async fetchWithTimeout(url: string, options: RequestInit = {}): Promise<Response> {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal
      });
      return response;
    } finally {
      clearTimeout(id);
    }
  }

  private async responseError(response: Response, fallback: string): Promise<Error> {
    try {
      const body: unknown = await response.json();
      if (isRecord(body) && typeof body.message === 'string') return new Error(body.message);
      if (isRecord(body) && typeof body.detail === 'string') return new Error(body.detail);
    } catch { /* non-JSON error response */ }
    return new Error(fallback);
  }

  public async checkHealth(): Promise<{ isOnline: boolean; latencyMs: number; service?: string }> {
    const start = performance.now();
    try {
      const res = await this.fetchWithTimeout(`${this.baseUrl}/health`);
      const latencyMs = Math.round(performance.now() - start);
      if (res.ok) {
        const data: unknown = await res.json();
        if (!isRecord(data) || typeof data.service !== 'string' || typeof data.status !== 'string') throw new Error('Invalid backend health response');
        this.isOnline = true;
        return { isOnline: true, latencyMs, service: data.service || 'nexustrade-api' };
      }
      this.isOnline = false;
      return { isOnline: false, latencyMs };
    } catch {
      this.isOnline = false;
      return { isOnline: false, latencyMs: 0 };
    }
  }

  public async getMarketStatus(): Promise<MarketStatusInfo> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/api/v1/market/status/NSE`);
    if (!response.ok) throw await this.responseError(response, 'Market status is unavailable.');
    const data: unknown = await response.json();
    if (!isRecord(data) || data.exchange !== 'NSE' || typeof data.session !== 'string' ||
        typeof data.as_of !== 'string' || Number.isNaN(Date.parse(data.as_of)) ||
        typeof data.is_trading_day !== 'boolean' || typeof data.provider !== 'string' ||
        !['OPEN', 'CLOSED', 'PRE_MARKET', 'POST_MARKET', 'HOLIDAY'].includes(data.session) ||
        data.timezone !== 'Asia/Kolkata' ||
        !['mock', 'live', 'delayed'].includes(data.classification)) {
      throw new Error('Backend returned an invalid market status response.');
    }
    const asOf = new Date(data.as_of);
    return {
      session: data.session as MarketStatusInfo['session'], exchange: 'NSE',
      timezone: 'Asia/Kolkata (IST)', currentTimeIst: asOf.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }),
      isTradingDay: data.is_trading_day, marketOpenTime: '09:15:00 IST', marketCloseTime: '15:30:00 IST',
      provider: data.provider, classification: data.classification, asOf: data.as_of
    };
  }

  public async getQuote(symbol: string, exchange: 'NSE' | 'BSE' = 'NSE'): Promise<Quote> {
    const res = await this.fetchWithTimeout(`${this.baseUrl}/api/v1/market/quote/${exchange}/${encodeURIComponent(symbol)}`);
    if (!res.ok) throw await this.responseError(res, 'Market quote request failed.');
    const data: unknown = await res.json();
    if (!isRecord(data) || typeof data.symbol !== 'string' || !isSafeInt(data.price_paise) || data.price_paise <= 0 ||
        typeof data.provider !== 'string' || !data.provider || typeof data.is_mock !== 'boolean' ||
        typeof data.is_stale !== 'boolean' || typeof data.updated_at !== 'string' || Number.isNaN(Date.parse(data.updated_at)) ||
        !['NSE', 'BSE'].includes(data.exchange) || data.exchange !== exchange || typeof data.currency !== 'string' || typeof data.name !== 'string' ||
        !['EQUITY', 'INDEX'].includes(data.instrument_type) ||
        !['mock', 'live', 'delayed'].includes(data.classification) ||
        data.is_mock !== (data.classification === 'mock') ||
        !['available', 'stale', 'unavailable'].includes(data.status) ||
        [data.open, data.high, data.low, data.previous_close].some((price) => price !== null && price !== undefined && (typeof price !== 'number' || !Number.isFinite(price) || price <= 0)) ||
        (data.volume !== null && data.volume !== undefined && (!isSafeInt(data.volume) || data.volume < 0))) {
      throw new Error('Backend returned an invalid quote response.');
    }
    const previousClose = typeof data.previous_close === 'number' ? data.previous_close : undefined;
    const price = data.price_paise / 100;
    return { symbol: data.symbol, price, open: data.open ?? undefined, high: data.high ?? undefined,
      low: data.low ?? undefined, close: previousClose, previous_close: previousClose,
      change: previousClose === undefined ? undefined : price - previousClose,
      changePercent: previousClose ? ((price - previousClose) / previousClose) * 100 : undefined,
      volume: data.volume ?? undefined, exchange: data.exchange, name: data.name ?? undefined,
      instrument_type: data.instrument_type, currency: data.currency, status: data.status,
      classification: data.classification, staleness_seconds: data.staleness_seconds ?? undefined,
      error: data.error ?? undefined, as_of: data.updated_at, provider: data.provider,
      mock: data.classification === 'mock', is_stale: data.is_stale };
  }

  public async getQuotes(symbols: string[]): Promise<Record<string, Quote>> {
    const results: Record<string, Quote> = {};
    await Promise.all(
      symbols.map(async (s) => {
        results[s] = await this.getQuote(s);
      })
    );
    return results;
  }

  public async searchInstruments(query: string, limit = 20): Promise<Instrument[]> {
    const params = new URLSearchParams({ q: query.trim(), limit: String(Math.min(Math.max(Math.floor(limit), 1), 100)) });
    const response = await this.fetchWithTimeout(`${this.baseUrl}/api/v1/market/instruments/search?${params}`);
    if (!response.ok) throw await this.responseError(response, 'Instrument search is unavailable.');
    const data: unknown = await response.json();
    if (!Array.isArray(data) || data.some((item: any) => !isRecord(item) ||
        typeof item.symbol !== 'string' || typeof item.name !== 'string' ||
        !['NSE', 'BSE'].includes(item.exchange) || !['EQUITY', 'INDEX'].includes(item.instrument_type) ||
        item.currency !== 'INR' || typeof item.provider_symbol !== 'string')) {
      throw new Error('Backend returned invalid instrument search results.');
    }
    return data as Instrument[];
  }

  public async getCandles(symbol: string, count: number = 60, interval: string = '5m', exchange: 'NSE' | 'BSE' = 'NSE'): Promise<OhlcBar[]> {
    const params = new URLSearchParams({ interval, limit: String(Math.min(Math.max(Math.floor(count), 1), 1000)) });
    const response = await this.fetchWithTimeout(`${this.baseUrl}/api/v1/market/candles/${exchange}/${encodeURIComponent(symbol)}?${params}`);
    if (!response.ok) throw await this.responseError(response, 'Historical market data is unavailable.');
    const data: unknown = await response.json();
    if (!Array.isArray(data) || data.length > count || data.some((candle: any) => !isRecord(candle) || candle.symbol !== symbol ||
        !['NSE', 'BSE'].includes(candle.exchange) || candle.interval !== interval ||
        typeof candle.timestamp !== 'string' || Number.isNaN(Date.parse(candle.timestamp)) ||
        ![candle.open, candle.high, candle.low, candle.close].every((price) => typeof price === 'number' && Number.isFinite(price) && price > 0) ||
        candle.high < Math.max(candle.open, candle.close, candle.low) || candle.low > Math.min(candle.open, candle.close, candle.high) ||
        !isSafeInt(candle.volume) || candle.volume < 0 || typeof candle.provider !== 'string' ||
        !['mock', 'live', 'delayed'].includes(candle.classification) || typeof candle.is_stale !== 'boolean' ||
        Date.parse(candle.timestamp) > Date.now() + 5000)) {
      throw new Error('Backend returned invalid historical candle data.');
    }
    for (let index = 1; index < data.length; index += 1) {
      if (Date.parse(data[index - 1].timestamp) >= Date.parse(data[index].timestamp)) {
        throw new Error('Backend returned candles out of chronological order.');
      }
    }
    return data.map((candle: any) => ({ time: Math.floor(Date.parse(candle.timestamp) / 1000),
      open: candle.open, high: candle.high, low: candle.low, close: candle.close, volume: candle.volume,
      exchange: candle.exchange, interval: candle.interval, provider: candle.provider,
      classification: candle.classification, is_stale: candle.is_stale, error: candle.error }));
  }

  public async invalidateMarketDataCache(): Promise<void> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/api/v1/market/cache/invalidate`, { method: 'POST' });
    if (!response.ok) throw await this.responseError(response, 'Market data cache refresh failed.');
    const data: unknown = await response.json();
    if (!isRecord(data) || data.invalidated !== true || data.scope !== 'in-memory market-data cache') {
      throw new Error('Backend returned an invalid cache invalidation response.');
    }
  }

  public async getOptionChain(symbol: string = 'NIFTY 50'): Promise<OptionContract[]> {
    const quote = await this.getQuote(symbol);
    return generateMockOptionChain(quote.price);
  }

  public async getNews(): Promise<NewsItem[]> {
    return MOCK_NEWS.map((item) => ({ ...item }));
  }

  public async getAiStatus(): Promise<AiStatus> {
    try {
      const res = await this.fetchWithTimeout(`${this.baseUrl}/ai/status`);
      if (res.ok) {
        const data: unknown = await res.json();
        if (!isRecord(data) || typeof data.ai_enabled !== 'boolean' || typeof data.ollama_installed !== 'boolean' ||
            typeof data.ollama_running !== 'boolean' || !Array.isArray(data.models) || !data.models.every((model) => typeof model === 'string') ||
            (data.error !== undefined && typeof data.error !== 'string')) throw new Error('Invalid AI status response.');
        return data as AiStatus;
      }
    } catch {
      // Fallback
    }
    return {
      ai_enabled: false,
      ollama_installed: false,
      ollama_running: false,
      models: [],
      error: 'Ollama is not installed. Application operating in deterministic fallback mode.'
    };
  }

  public async runDayTraderSkill(symbol: string): Promise<AiResearchCandidate> {
    try {
      const res = await this.fetchWithTimeout(`${this.baseUrl}/ai/skill/run/${encodeURIComponent(symbol)}`, {
        method: 'POST'
      });
      if (res.ok) {
        const out = await res.json();
        return {
          id: `cand-${Date.now()}`,
          symbol: out.instrument || symbol,
          title: `${out.instrument || symbol} Day Trader Skill (${out.direction || 'Neutral'})`,
          instrumentType: out.option_type ? 'OPTION_SPREAD' : 'EQUITY',
          bias: (out.direction?.toUpperCase() === 'LONG' ? 'BULLISH' : out.direction?.toUpperCase() === 'SHORT' ? 'BEARISH' : 'NEUTRAL') as any,
          timeframe: 'Intraday (Day Trader Skill)',
          thesis: out.setup?.description || out.confidence_explanation || 'Skill research evaluation completed.',
          catalysts: out.supporting_evidence?.length ? out.supporting_evidence : (out.risk_warnings || []),
          suggestedEntry: null,
          stopLoss: null,
          target: null,
          estimatedMaxLossPaise: null,
          riskRewardRatio: null,
          deterministicStatus: out.status === 'research_candidate' ? 'INSUFFICIENT_DATA' : out.status === 'insufficient_data' || out.status === 'no_setup' ? 'INSUFFICIENT_DATA' : 'REJECTED',
          researchStatus: out.status,
          deterministicNotes: 'Research output has not passed deterministic order risk validation.',
          generatedAt: out.data_timestamp || new Date().toISOString(),
          modelAdapter: 'Day Trader Skill (Provider-Independent)',
          dataSource: out.data_freshness ? `Status: ${out.data_freshness}` : MOCK_PROVIDER_NAME,
          isMock: true
        };
      }
    } catch {
      // Offline fallback
    }

    throw new Error('Research service unavailable. No candidate was created.');
  }

  public async getAiResearch(): Promise<AiResearchCandidate[]> {
    return MOCK_AI_RESEARCH.map((candidate) => ({ ...candidate, catalysts: [...candidate.catalysts] }));
  }

  public async getAlerts(): Promise<MarketAlert[]> {
    return MOCK_ALERTS.map((alert) => ({ ...alert }));
  }

  public async getAccountSummary(): Promise<AccountSummary> {
    const res = await this.fetchWithTimeout(`${this.baseUrl}/api/v1/paper/account`);
    if (!res.ok) throw await this.responseError(res, 'Paper account request failed.');
    const data: unknown = await res.json();
    if (!isAccountSummary(data)) throw new Error('Backend returned an invalid paper account response.');
    return data;
  }

  public async getTrades(): Promise<TradeRecord[]> {
    const res = await this.fetchWithTimeout(`${this.baseUrl}/api/v1/paper/trades`);
    if (!res.ok) throw await this.responseError(res, 'Paper trade history request failed.');
    const data: unknown = await res.json();
    if (!Array.isArray(data) || data.some((trade) => !isTradeRecord(trade))) throw new Error('Backend returned an invalid paper trade history response.');
    return data;
  }

  public async previewPaperOrder(order: Omit<PaperOrderRequest, 'client_order_id'>): Promise<PaperOrderPreview> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/api/v1/paper/orders/preview`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(order)
    });
    if (!response.ok) throw await this.responseError(response, 'Order preview was rejected.');
    return parsePreview(await response.json());
  }

  public async createPaperOrder(order: PaperOrderRequest): Promise<TradeRecord> {
    let res: Response;
    try {
      res = await this.fetchWithTimeout(`${this.baseUrl}/api/v1/paper/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_order_id: order.client_order_id,
          symbol: order.symbol,
          side: order.side,
          quantity: order.quantity,
          order_type: order.order_type,
          confirm: true
        })
      });
    } catch {
      throw new Error('Backend unavailable. No paper order was recorded.');
    }

    if (!res.ok) {
      throw await this.responseError(res, 'Order rejected by risk engine.');
    }

    const data = await res.json();
    if (!isTradeRecord(data)) {
      throw new Error('Backend returned an invalid paper fill response.');
    }
    return data;
  }

  public async resetPaperAccount(confirm: boolean): Promise<{ reset: boolean; cash_paise: number; occurred_at: string; history_preserved: boolean }> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/api/v1/paper/account/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm })
    });
    if (!response.ok) throw await this.responseError(response, 'Paper account reset was rejected.');
    const data = await response.json();
    if (!isRecord(data) || data.reset !== true || !isSafeInt(data.cash_paise) || data.history_preserved !== true ||
        typeof data.occurred_at !== 'string' || Number.isNaN(Date.parse(data.occurred_at))) {
      throw new Error('Backend returned an invalid account reset response.');
    }
    return { reset: true, cash_paise: data.cash_paise, occurred_at: data.occurred_at, history_preserved: true };
  }
}

export const apiClient = new NexusTradeApiClient();
