import React, { useState, useEffect } from 'react';
import { CandlestickChart, Wallet, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiClient } from '../api/client';
import { Quote, OhlcBar } from '../api/types';
import { LightweightChart } from '../components/chart/LightweightChart';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { MarketDataBadge } from '../components/common/MarketDataBadge';
import { EmptyState, ErrorState, LoadingState } from '../components/common/States';

export const ChartsPage: React.FC = () => {
  const { activeSymbol, setActiveSymbol, activeExchange, setActiveExchange, setActivePage } = useApp();
  const [candles, setCandles] = useState<OhlcBar[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [interval, setInterval] = useState<string>('5m');
  const [loading, setLoading] = useState<boolean>(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const availableSymbols = [
    'NIFTY 50', 'BANKNIFTY', 'FINNIFTY', 'RELIANCE', 'TCS', 'HDFCBANK', 'INFY'
  ];

  const intervals = ['1m', '5m', '15m', '1h', '1d'];

  const loadData = async (sym: string) => {
    setLoading(true);
    try {
      const [q, c] = await Promise.all([
        apiClient.getQuote(sym, activeExchange),
        apiClient.getCandles(sym, 80, interval, activeExchange)
      ]);
      setQuote(q);
      setCandles(c);
      setDataError(null);
    } catch (error) {
      setQuote(null);
      setCandles([]);
      setDataError(error instanceof Error ? error.message : 'Market data unavailable.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(activeSymbol);
  }, [activeSymbol, activeExchange, interval]);

  const isPos = (quote?.change || 0) >= 0;
  const candleStatus = dataError || (!loading && candles.length === 0) ? 'unavailable' : candles.some((c) => c.is_stale) ? 'stale' :
    candles[0]?.classification || 'mock';
  const quoteStatus = dataError || (!loading && !quote) ? 'unavailable' : quote?.is_stale ? 'stale' : quote?.classification || 'unknown';

  return (
    <div className="page-wrapper">
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <h1 className="page-title">
            Charts & Technical View
            <MarketDataBadge status={candleStatus} source={candles[0]?.provider} />
          </h1>
        </div>

        {/* Action controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Button
            variant="ghost"
            size="sm"
            icon={<RefreshCw size={12} />}
            onClick={() => loadData(activeSymbol)}
          >
            Reload
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<Wallet size={12} />}
            onClick={() => setActivePage('paper-trading')}
            disabled={activeExchange === 'BSE'}
            title={activeExchange === 'BSE' ? 'The canonical paper account does not store exchange identity; BSE orders are unavailable.' : undefined}
          >
            Trade {activeSymbol}
          </Button>
        </div>
      </div>

      <p className="page-subtitle">Research chart · provider status is shown above. Simulated candles are illustrative and are not exchange history.</p>

      {dataError && <Card title="Market data unavailable"><p>{dataError}</p></Card>}

      {/* Control bar: Symbol selector + Interval buttons */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          padding: '8px 12px',
          backgroundColor: 'var(--bg-surface)',
          borderRadius: 'var(--radius-sm)',
          border: '1px solid var(--border-subtle)'
        }}
      >
        {/* Symbols pills */}
        <div style={{ display: 'flex', gap: '6px', overflowX: 'auto' }} aria-label="Common NSE instruments">
          {availableSymbols.map((sym) => (
            <button
              key={sym}
              aria-pressed={activeSymbol === sym}
              onClick={() => { setActiveSymbol(sym); setActiveExchange('NSE'); }}
              style={{
                backgroundColor: activeSymbol === sym ? 'var(--bg-surface-elevated)' : 'transparent',
                color: activeSymbol === sym ? 'var(--text-primary)' : 'var(--text-secondary)',
                border: '1px solid',
                borderColor: activeSymbol === sym ? 'var(--border-default)' : 'transparent',
                borderRadius: 'var(--radius-xs)',
                padding: '4px 8px',
                fontSize: '11px',
                fontWeight: activeSymbol === sym ? 600 : 500,
                cursor: 'pointer'
              }}
            >
              {sym}
            </button>
          ))}
        </div>

        {/* Intervals */}
        <div style={{ display: 'flex', gap: '4px' }} role="group" aria-label="Chart interval">
          {intervals.map((int) => (
            <button
              key={int}
              type="button"
              aria-pressed={interval === int}
              onClick={() => setInterval(int)}
              style={{
                backgroundColor: interval === int ? 'var(--color-positive-bg)' : 'transparent',
                color: interval === int ? 'var(--color-positive)' : 'var(--text-muted)',
                border: '1px solid',
                borderColor: interval === int ? 'var(--color-positive-border)' : 'transparent',
                borderRadius: 'var(--radius-xs)',
                padding: '3px 8px',
                fontSize: '10px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              {int}
            </button>
          ))}
        </div>
      </div>

      {/* Quote summary strip */}
      {quote && !quote.is_stale && quote.status === 'available' && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 14px',
            backgroundColor: 'var(--bg-primary)',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border-subtle)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>
            <span style={{ fontSize: '15px', fontWeight: 700 }}>{quote.symbol} · {activeExchange}</span>
            <span className="font-mono" style={{ fontSize: '18px', fontWeight: 600 }}>
              ₹{quote.price.toFixed(2)}
            </span>
            <MarketDataBadge status={quoteStatus} source={quote.provider} />
            <span
              className="font-mono"
              style={{
                fontSize: '12px',
                fontWeight: 600,
                color: isPos ? 'var(--color-positive)' : 'var(--color-negative)'
              }}
            >
              {quote.changePercent == null || quote.change == null ? 'Change unavailable' : `${isPos ? '+' : ''}${quote.changePercent.toFixed(2)}% (${isPos ? '+' : ''}${quote.change.toFixed(2)})`}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '16px', fontSize: '11px', color: 'var(--text-muted)' }}>
            <div>Open: <span className="font-mono" style={{ color: 'var(--text-secondary)' }}>₹{quote.open?.toFixed(2) || '—'}</span></div>
            <div>High: <span className="font-mono" style={{ color: 'var(--text-secondary)' }}>₹{quote.high?.toFixed(2) || '—'}</span></div>
            <div>Low: <span className="font-mono" style={{ color: 'var(--text-secondary)' }}>₹{quote.low?.toFixed(2) || '—'}</span></div>
            <div>Vol: <span className="font-mono" style={{ color: 'var(--text-secondary)' }}>{quote.volume ? (quote.volume / 100000).toFixed(2) + 'L' : '—'}</span></div>
          </div>
        </div>
      )}

      {/* Lightweight-charts container */}
      {activeExchange === 'BSE' && <div className="inline-info-note">Research view only. The canonical paper ledger does not record exchange identity, so this BSE instrument cannot be sent to paper trading.</div>}
      {loading ? <Card><LoadingState label="Loading provider candles…" /></Card> : dataError ? <Card><ErrorState title="Chart data unavailable" detail={dataError} action={<Button onClick={() => void loadData(activeSymbol)}>Retry</Button>} /></Card> : candles.length === 0 ? <Card><EmptyState title="No candles available" detail="The selected provider did not return chart data." /></Card> : candles.some((candle) => candle.is_stale) ? <Card><EmptyState title="Chart data is stale" detail="The cached candle series is not drawn as current data. Refresh when the provider is available." action={<Button onClick={() => void loadData(activeSymbol)}>Retry</Button>} /></Card> : <Card style={{ padding: 0 }}>
        <LightweightChart candles={candles} symbol={activeSymbol} height={460} showVolume={true} />
      </Card>}
    </div>
  );
};
