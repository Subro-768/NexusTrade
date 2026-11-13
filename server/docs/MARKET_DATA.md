# Market data infrastructure

## Current behavior

Market data enters the backend through the `MarketDataProvider` contract in
`app/market_data/provider.py`. The HTTP routes and paper-trading/risk services
consume the shared `MarketDataService`; frontend components consume only the
typed HTTP contracts. `MockMarketDataProvider` is the only configured provider
in this release. Its prices and candles are illustrative, deterministic
fixtures, and every response is marked `classification: mock` and
`provider: deterministic-mock`. A current timestamp on a mock quote does not
make its price current or real.

The quote and candle service uses an in-memory cache. Quote TTL defaults to 5
seconds (`NEXUSTRADE_QUOTE_CACHE_TTL_SECONDS`); candle TTL defaults to 3,600
seconds (`NEXUSTRADE_CANDLE_CACHE_TTL_SECONDS`). Provider calls have a 5 second
default deadline (`NEXUSTRADE_MARKET_DATA_TIMEOUT_SECONDS`). The service does
not retry automatically. Cache expiration triggers a provider refresh. If that
request fails and a prior cached value exists, the response is marked stale,
retains its original observation timestamp, and includes a generic provider
failure note. A missing value or a failure without a cached value is returned
as unavailable; the service does not switch to a different provider. Cache
invalidation is available at `POST /api/v1/market/cache/invalidate` and affects
only process memory, not SQLite.

## Supported instruments and capabilities

All current values below are mock data:

- NSE: RELIANCE, TCS, INFY, TATAMOTORS, HDFCBANK, ICICIBANK, BHARTIARTL,
  NIFTY 50, BANKNIFTY, and FINNIFTY.
- BSE: RELIANCE, TCS, INFY, and SENSEX.
- Instrument identity includes symbol, exchange, name, instrument type,
  currency, and provider symbol mapping. NSE and BSE listings are distinct
  instruments.
- Mock candles support 1m, 5m, 15m, 1h, 1d, and 1w. Results are chronological,
  limited to at most 1,000, with maximum requested ranges of 31 days for
  intraday intervals, 10 years for daily candles, and 30 years for weekly
  candles. These are synthetic chart fixtures, not recorded exchange data.
- Mock market status is supported for NSE only. It uses the application's
  maintained 2026 holiday calendar and standard NSE session hours; holiday
  calendars after 2026 have not been verified. BSE market status returns
  unsupported.

Quotes expose OHLC, previous close, volume when known, currency, provider,
observation timestamp, status, classification, staleness age, and an optional
safe error note. Candles enforce positive prices, OHLC relationships,
nonnegative volume, timezone-aware non-future timestamps, interval and
instrument identity. Duplicate timestamps resolve deterministically to the
last provider result.

## Provider evaluation and rights

No external provider is enabled. No API key is required to run the mock
provider, and there is no live or delayed Indian-market feed in the application.

- Alpha Vantage documents global daily equity time series and shows an Indian
  BSE ticker example, but its standard free quota is 25 requests per day and
  requires an API key. The documentation does not establish free NSE coverage
  or the intraday India capability needed here. It was not integrated.
  [Official API documentation](https://www.alphavantage.co/documentation/)
  · [Official limits](https://www.alphavantage.co/support/)
- Twelve Data's Basic plan advertises 800 requests per day and real-time US
  equities; its pricing materials place broader international coverage in
  higher paid tiers. It also requires an API key. That does not meet the
  no-mandatory-key, no-paid-tier constraints for verified NSE/BSE capabilities.
  [Official pricing](https://twelvedata.com/pricing)
  · [Official stock plan details](https://twelvedata.com/stocks/)
- NSE publishes a data usage and sharing policy and requires subscribers to
  enter relevant agreements for market data. NSE Market Lens terms prohibit
  automated collection and using its content for virtual trading/simulation.
  Scraping NSE pages is therefore not used as a substitute provider.
  [NSE data policy](https://www.nseindia.com/static/market-data/nse-data-policy)
  · [NSE Market Lens terms](https://marketlens.nseindia.com/terms-of-use)

Coverage, latency, uptime, exchange licensing, redistribution rights, and
contract terms can change. Provider claims must be rechecked against current
official documentation and agreements before a provider is enabled.

## Adding a provider

Implement the synchronous `MarketDataProvider` methods: `get_quote`,
`get_candles`, `search_instruments`, `get_instrument`, and `get_market_status`.
Return the shared validated models and truthful `provider` and
`classification` values. Preserve exchange-specific instrument identity,
timezone-aware source timestamps, and explicit unsupported-capability errors.
Construct `MarketDataService(provider, quote_ttl, candle_ttl, timeout)` with the
new adapter and add deterministic tests for its limits, failures, freshness,
and provenance before making it the application provider. Do not add a fallback
from a failed live provider to mock data.

## Endpoints

- `GET /api/v1/market/quote/{exchange}/{symbol}` — quote plus identity and
  provenance. The older `/api/v1/market/quote/{symbol}` path remains for
  compatibility and resolves through the same quote service.
- `GET /api/v1/market/candles/{exchange}/{symbol}?interval=5m&limit=500` —
  bounded OHLCV history, optionally bounded by timezone-aware `start` and `end`.
- `GET /api/v1/market/instruments/search?q=...&limit=20` and
  `GET /api/v1/market/instruments/{exchange}/{symbol}` — instrument lookup.
- `GET /api/v1/market/status/{exchange}` — provider market status where
  supported.
- `POST /api/v1/market/cache/invalidate` — clear in-memory market-data caches.

The quote, candle, search, and status services expose typed functions for
future application services, including a future AI research layer. They do not
offer database, SQL, shell, or model access.

## Known limitations

All stock and index prices, volumes, option premiums, Greeks, news, and chart
candles currently shown by the app are simulated or frontend fixtures; none are
live or delayed exchange observations. Options, news, and some research cards
remain backed by the existing labeled mock fixtures. The market-data service
does not persist provider data and this phase adds no migration. A future
provider must be approved for licensing, capabilities, pricing, credential
handling, and Indian exchange coverage before implementation.
