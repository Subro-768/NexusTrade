-- Additive canonical paper ledger. Legacy wallet/paper_trades are retained as-is.
CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_order_id TEXT NOT NULL UNIQUE,
    request_hash TEXT NOT NULL,
    symbol TEXT NOT NULL,
    side TEXT NOT NULL CHECK (side IN ('BUY', 'SELL')),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    order_type TEXT NOT NULL CHECK (order_type = 'MARKET'),
    status TEXT NOT NULL CHECK (status IN ('FILLED')),
    confirmed INTEGER NOT NULL CHECK (confirmed IN (0, 1)),
    quote_price_paise INTEGER NOT NULL CHECK (quote_price_paise > 0),
    quote_as_of TEXT NOT NULL,
    provider TEXT NOT NULL,
    is_mock INTEGER NOT NULL CHECK (is_mock IN (0, 1)),
    submitted_at TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'app'
);

CREATE TABLE IF NOT EXISTS fills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
    symbol TEXT NOT NULL,
    side TEXT NOT NULL CHECK (side IN ('BUY', 'SELL')),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    price_paise INTEGER NOT NULL CHECK (price_paise > 0),
    cost_basis_paise INTEGER NOT NULL DEFAULT 0 CHECK (cost_basis_paise >= 0),
    realized_pnl_paise INTEGER NOT NULL DEFAULT 0,
    occurred_at TEXT NOT NULL,
    data_source TEXT NOT NULL,
    is_mock INTEGER NOT NULL CHECK (is_mock IN (0, 1))
);

CREATE TABLE IF NOT EXISTS positions (
    symbol TEXT PRIMARY KEY,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    cost_basis_paise INTEGER NOT NULL CHECK (cost_basis_paise >= 0),
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS risk_decisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
    accepted INTEGER NOT NULL CHECK (accepted IN (0, 1)),
    policy_version TEXT NOT NULL,
    reasons_json TEXT NOT NULL,
    evaluated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS account_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cash_paise INTEGER NOT NULL CHECK (cash_paise >= 0),
    occurred_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_symbol_time ON orders(symbol, submitted_at);
CREATE INDEX IF NOT EXISTS idx_fills_symbol_time ON fills(symbol, occurred_at);
