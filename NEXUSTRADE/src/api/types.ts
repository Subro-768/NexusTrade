/**
 * NexusTrade Data Types & API Contract
 * Complies with backend models and deterministic risk rules.
 */

export type OperatingMode = 'OFF' | 'HYBRID' | 'DEDICATED';

export type MarketSessionStatus = 'PRE_MARKET' | 'OPEN' | 'POST_MARKET' | 'CLOSED' | 'HOLIDAY' | 'UNAVAILABLE';

export interface Instrument {
  symbol: string;
  name: string;
  exchange: 'NSE' | 'BSE';
  instrument_type: 'EQUITY' | 'INDEX';
  currency: 'INR';
  provider_symbol: string;
}

export interface MarketStatusInfo {
  session: MarketSessionStatus;
  exchange: 'NSE';
  timezone: 'Asia/Kolkata (IST)';
  currentTimeIst: string;
  isTradingDay: boolean;
  marketOpenTime: string;
  marketCloseTime: string;
  holidayName?: string;
  provider?: string;
  classification?: 'mock' | 'live' | 'delayed';
  asOf?: string;
}

export interface Quote {
  symbol: string;
  price: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  volume?: number;
  change?: number;
  changePercent?: number;
  provider: string;
  as_of: string;
  mock: boolean;
  is_stale?: boolean;
  exchange?: 'NSE' | 'BSE';
  name?: string;
  instrument_type?: 'EQUITY' | 'INDEX';
  currency?: string;
  previous_close?: number | null;
  status?: 'available' | 'stale' | 'unavailable';
  classification?: 'mock' | 'live' | 'delayed';
  staleness_seconds?: number | null;
  error?: string | null;
}

export interface OptionContract {
  symbol: string;
  expiry: string;
  strike: number;
  option_type: 'CE' | 'PE';
  bid?: number;
  ask?: number;
  last?: number;
  iv?: number;
  delta?: number;
  gamma?: number;
  theta?: number;
  vega?: number;
  oi?: number;
  oi_change?: number;
  volume?: number;
  provider: string;
  as_of: string;
  mock: boolean;
}

export interface NewsItem {
  id?: string;
  title: string;
  source?: string;
  url?: string;
  published_at?: string;
  summary?: string;
  category?: 'Indices' | 'Corporate' | 'Macro' | 'Commodities';
  sentiment?: 'Bullish' | 'Bearish' | 'Neutral';
  provider: string;
  mock: boolean;
}

export interface AiStatus {
  ai_enabled: boolean;
  ollama_installed: boolean;
  ollama_running: boolean;
  models: string[];
  error?: string;
}

export interface PaperOrderRequest {
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  client_order_id: string;
  order_type: 'MARKET';
}

export interface RiskCheck { name: string; passed: boolean; reason: string }
export interface PaperOrderPreview {
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  order_type: 'MARKET';
  estimated_price_paise: number;
  estimated_total_paise: number;
  available_cash_paise: number;
  available_position_quantity: number;
  risk_checks: RiskCheck[];
  quote: { provider: string; is_mock: boolean; as_of: string; is_stale: boolean };
  executable: boolean;
}

export interface RiskDecision { accepted: boolean; policy_version: string; reasons: string[] }
export interface ApiError { code: string; message: string; details: string[] }

export interface TradeRecord {
  id: number;
  order_id?: number;
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  price_paise: number;
  occurred_at: string;
  data_source: string;
  is_mock: boolean;
  pnl_paise?: number;
  realized_pnl_paise?: number;
  status: 'FILLED';
  risk_decision: RiskDecision;
}

export interface OpenPosition {
  symbol: string;
  quantity: number;
  average_price_paise: number;
  current_price_paise: number | null;
  unrealized_pnl_paise: number | null;
  data_source?: string | null;
  cost_basis_paise?: number;
  market_value_paise?: number | null;
  as_of?: string | null;
  is_mock?: boolean | null;
  is_stale?: boolean;
}

export interface AccountSummary {
  initial_capital_paise: number;
  cash_paise: number;
  realized_pnl_paise: number;
  unrealized_pnl_paise: number | null;
  positions: Record<string, number>;
  open_positions: OpenPosition[];
  equity_paise: number | null;
  valuation_complete: boolean;
  missing_quote_symbols: string[];
}

export type DeterministicValidationStatus = 'VALIDATED' | 'REJECTED' | 'INSUFFICIENT_DATA';

export interface AiResearchCandidate {
  id: string;
  symbol: string;
  title: string;
  instrumentType: 'EQUITY' | 'OPTION_SPREAD' | 'FUTURES';
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  timeframe: string;
  thesis: string;
  catalysts: string[];
  suggestedEntry: number | null;
  stopLoss: number | null;
  target: number | null;
  estimatedMaxLossPaise: number | null;
  riskRewardRatio: string | null;
  deterministicStatus: DeterministicValidationStatus;
  researchStatus?: 'research_candidate' | 'no_setup' | 'insufficient_data' | 'invalid_data';
  deterministicNotes: string;
  generatedAt: string;
  modelAdapter: string;
  dataSource: string;
  isMock: boolean;
}

export type AlertType = 'PRICE_ABOVE' | 'PRICE_BELOW' | 'VOLATILITY' | 'AI_SIGNAL' | 'RISK_LIMIT';
export type AlertSeverity = 'info' | 'warning' | 'critical';
export type AlertStatus = 'ACTIVE' | 'REVIEWED' | 'SNOOZED' | 'DISMISSED';

export interface MarketAlert {
  id: string;
  symbol: string;
  type: AlertType;
  title: string;
  message: string;
  severity: AlertSeverity;
  status: AlertStatus;
  triggeredAt: string;
  priceAtTrigger?: number;
  targetValue?: number;
  isMock: boolean;
}

export interface OhlcBar {
  time: number | string; // Unix timestamp in seconds or YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  exchange?: 'NSE' | 'BSE';
  interval?: '1m' | '5m' | '15m' | '1h' | '1d' | '1w';
  provider?: string;
  classification?: 'mock' | 'live' | 'delayed';
  is_stale?: boolean;
  error?: string | null;
}
