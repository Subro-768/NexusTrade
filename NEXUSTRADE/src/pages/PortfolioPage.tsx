import React from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { usePaperTrading } from '../context/PaperTradingContext';
import { useApp } from '../context/AppContext';
import { Card } from '../components/common/Card';
import { StatCard } from '../components/common/StatCard';
import { Button } from '../components/common/Button';
import { PageHeader } from '../components/common/PageHeader';
import { MarketDataBadge } from '../components/common/MarketDataBadge';
import { EmptyState, ErrorState, LoadingState } from '../components/common/States';

const formatPaise = (value: number | null | undefined) => value == null ? 'Unavailable' : `₹${(value / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const PortfolioPage: React.FC = () => {
  const { account, trades, error, isLoading, refreshAccount } = usePaperTrading();
  const { setActivePage } = useApp();

  if (!account) return <div className="page-wrapper">
    <PageHeader title="Portfolio" description="Your canonical simulated investing account." />
    {isLoading ? <LoadingState label="Loading account and positions…" />
      : <ErrorState title="Portfolio unavailable" detail={error || 'The canonical paper account could not be loaded.'}
          action={<Button onClick={refreshAccount}>Retry</Button>} />}
  </div>;

  const investedPaise = account.valuation_complete && account.equity_paise != null
    ? account.equity_paise - account.cash_paise : null;
  const totalPnlPaise = account.unrealized_pnl_paise == null
    ? null : account.realized_pnl_paise + account.unrealized_pnl_paise;

  return <div className="page-wrapper portfolio-page">
    <PageHeader eyebrow="CANONICAL PAPER ACCOUNT" title="Portfolio"
      description="Balances and position marks from your account ledger. No legacy wallet data is combined here."
      action={<Button variant="secondary" onClick={refreshAccount} icon={<RefreshCw size={15} />}>Refresh account</Button>} />

    <div className="grid-4 portfolio-metrics">
      <StatCard label="Portfolio value" value={formatPaise(account.equity_paise)}
        subValue={account.valuation_complete ? 'Cash plus valued open positions' : 'Unavailable while a position mark is missing'} />
      <StatCard label="Available cash" value={formatPaise(account.cash_paise)} subValue="Current canonical account cash" />
      <StatCard label="Invested value" value={formatPaise(investedPaise)} subValue={investedPaise == null ? 'Unavailable until all open positions are valued' : 'Backend-derived market value'} />
      <StatCard label="Total P&L" value={formatPaise(totalPnlPaise)}
        subValue={totalPnlPaise == null ? 'Unrealized P&L unavailable' : `Realized ${formatPaise(account.realized_pnl_paise)} · Unrealized ${formatPaise(account.unrealized_pnl_paise)}`}
        trend={totalPnlPaise == null ? 'neutral' : totalPnlPaise > 0 ? 'positive' : totalPnlPaise < 0 ? 'negative' : 'neutral'} />
    </div>

    <Card title="Open positions" subtitle={`${account.open_positions.length} positions · initial capital ${formatPaise(account.initial_capital_paise)}`}>
      <div className="table-note">Exchange identity is not included in the current account-position contract; it is intentionally not inferred here.</div>
      {account.open_positions.length === 0 ? <EmptyState title="No open positions" detail="After you preview, review, and confirm a paper order, its open position will appear here." /> : (
        <div className="table-scroll">
          <table className="workspace-table">
            <thead><tr><th>Instrument</th><th>Exchange</th><th className="numeric-cell">Quantity</th><th className="numeric-cell">Average entry</th><th className="numeric-cell">Current price</th><th className="numeric-cell">Market value</th><th className="numeric-cell">Unrealized P&amp;L</th><th>P&amp;L %</th><th>Data status</th></tr></thead>
            <tbody>{account.open_positions.map((position) => <tr key={position.symbol}>
              <td><strong>{position.symbol}</strong></td>
              <td className="muted-cell">Unavailable</td>
              <td className="numeric-cell font-mono">{position.quantity.toLocaleString('en-IN')}</td>
              <td className="numeric-cell font-mono">{formatPaise(position.average_price_paise)}</td>
              <td className="numeric-cell font-mono">{formatPaise(position.current_price_paise)}</td>
              <td className="numeric-cell font-mono">{formatPaise(position.market_value_paise)}</td>
              <td className={`numeric-cell font-mono ${position.unrealized_pnl_paise == null ? 'muted-cell' : position.unrealized_pnl_paise >= 0 ? 'text-positive' : 'text-negative'}`}>{formatPaise(position.unrealized_pnl_paise)}</td>
              <td className="numeric-cell font-mono muted-cell">Unavailable</td>
              <td><MarketDataBadge status={position.is_stale ? 'stale' : position.current_price_paise == null ? 'unavailable' : position.is_mock ? 'mock' : 'unknown'} source={position.data_source || undefined} /></td>
            </tr>)}</tbody>
          </table>
        </div>
      )}
    </Card>

    <Card title="Recent activity" subtitle="Canonical filled trades · legacy paper-trade history is excluded"
      action={<Button variant="ghost" size="sm" onClick={() => setActivePage('trade-history')}>Full trade history <ArrowRight size={14} /></Button>}>
      {trades.length === 0 ? <EmptyState title="No completed trades" detail="Your confirmed paper trades will appear here." /> : (
        <div className="table-scroll"><table className="workspace-table">
          <thead><tr><th>Instrument</th><th>Side</th><th className="numeric-cell">Quantity</th><th className="numeric-cell">Fill price</th><th>Filled at</th><th>Data source</th><th>Risk</th></tr></thead>
          <tbody>{trades.slice(0, 8).map((trade) => <tr key={trade.id}>
            <td><strong>{trade.symbol}</strong></td>
            <td><span className={`side-label ${trade.side === 'BUY' ? 'side-buy' : 'side-sell'}`}>{trade.side}</span></td>
            <td className="numeric-cell font-mono">{trade.quantity.toLocaleString('en-IN')}</td>
            <td className="numeric-cell font-mono">{formatPaise(trade.price_paise)}</td>
            <td className="muted-cell">{new Date(trade.occurred_at).toLocaleString('en-IN')}</td>
            <td><MarketDataBadge status={trade.is_mock ? 'mock' : 'unknown'} source={trade.data_source} /></td>
            <td><span className="risk-passed">{trade.risk_decision.accepted ? 'Accepted' : 'Rejected'}</span></td>
          </tr>)}</tbody>
        </table></div>
      )}
    </Card>
  </div>;
};
