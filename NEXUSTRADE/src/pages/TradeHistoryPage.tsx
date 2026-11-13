import React, { useState } from 'react';
import { History, Download, RefreshCw, FileText } from 'lucide-react';
import { usePaperTrading } from '../context/PaperTradingContext';
import { Card } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { EmptyState, ErrorState, LoadingState } from '../components/common/States';

export const TradeHistoryPage: React.FC = () => {
  const { trades, refreshAccount, error, isLoading } = usePaperTrading();
  const [filterSymbol, setFilterSymbol] = useState<string>('ALL');

  const symbols = ['ALL', ...Array.from(new Set(trades.map(t => t.symbol)))];

  const filteredTrades = filterSymbol === 'ALL'
    ? trades
    : trades.filter(t => t.symbol === filterSymbol);

  const handleExportCsv = () => {
    if (trades.length === 0) return;
    const header = 'ID,Timestamp,Symbol,Side,Quantity,PriceRupees,TotalRupees,DataSource,IsMock\n';
    const csv = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const rows = trades.map(t =>
      [t.id, t.occurred_at, t.symbol, t.side, t.quantity, (t.price_paise / 100).toFixed(2), ((t.price_paise * t.quantity) / 100).toFixed(2), t.data_source, t.is_mock].map(csv).join(',')
    ).join('\n');

    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `nexustrade-paper-trades-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <div className="page-wrapper">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Paper Trade Audit History
            <Badge variant="mock" size="sm">Paper ledger</Badge>
          </h1>
          <p className="page-subtitle">
            Confirmed trades from the canonical paper account; legacy wallet history is not included.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <Button
            variant="secondary"
            size="sm"
            icon={<Download size={12} />}
            onClick={handleExportCsv}
            disabled={trades.length === 0}
          >
            Export CSV
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<RefreshCw size={12} />}
            onClick={refreshAccount}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Filter Strip */}
      <div className="workspace-tabs" role="tablist" aria-label="Filter trades by instrument">
        {symbols.map((sym) => (
          <button
            key={sym}
            onClick={() => setFilterSymbol(sym)}
            className={`workspace-tab${filterSymbol === sym ? ' is-active' : ''}`}
            role="tab" aria-selected={filterSymbol === sym}
          >
            {sym}
          </button>
        ))}
      </div>

      {/* Trades Table */}
      <Card>
        {isLoading ? <LoadingState label="Loading canonical trade history…" /> : error ? <ErrorState title="Trade history unavailable" detail={error} action={<Button onClick={refreshAccount}>Retry</Button>} /> : filteredTrades.length > 0 ? (
          <div className="table-scroll">
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '11px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-default)', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '8px 10px' }}>TRADE ID</th>
                  <th style={{ padding: '8px 10px' }}>DATE / TIME (IST)</th>
                  <th style={{ padding: '8px 10px' }}>INSTRUMENT</th>
                  <th style={{ padding: '8px 10px' }}>SIDE</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right' }}>QTY</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right' }}>PRICE (₹)</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right' }}>TOTAL (₹)</th>
                  <th style={{ padding: '8px 10px' }}>DATA SOURCE</th>
                  <th style={{ padding: '8px 10px' }}>STATUS</th>
                </tr>
              </thead>
              <tbody>
                {filteredTrades.map((t) => {
                  const total = ((t.price_paise * t.quantity) / 100).toFixed(2);
                  return (
                    <tr key={t.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td className="font-mono" style={{ padding: '8px 10px', color: 'var(--text-muted)' }}>
                        #{t.id}
                      </td>
                      <td className="font-mono" style={{ padding: '8px 10px', color: 'var(--text-secondary)' }}>
                        {new Date(t.occurred_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                      </td>
                      <td style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {t.symbol}
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <Badge variant={t.side === 'BUY' ? 'positive' : 'negative'} size="sm">
                          {t.side}
                        </Badge>
                      </td>
                      <td className="font-mono" style={{ padding: '8px 10px', textAlign: 'right' }}>
                        {t.quantity}
                      </td>
                      <td className="font-mono" style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600 }}>
                        ₹{(t.price_paise / 100).toFixed(2)}
                      </td>
                      <td className="font-mono" style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600 }}>
                        ₹{total}
                      </td>
                      <td style={{ padding: '8px 10px', color: 'var(--text-muted)' }} title={`Source: ${t.data_source}`}>{t.is_mock ? 'Mock data' : 'Source status unknown'}</td>
                      <td style={{ padding: '8px 10px' }}>
                        <Badge variant="mock" size="sm">{t.status || 'FILLED'}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No canonical trades yet" detail="Confirmed paper trades will appear here. Legacy wallet records are kept separate." />
        )}
      </Card>
    </div>
  );
};
