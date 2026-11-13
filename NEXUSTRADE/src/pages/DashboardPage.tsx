import React, { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, RefreshCw, WalletCards } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePaperTrading } from '../context/PaperTradingContext';
import { apiClient } from '../api/client';
import type { Quote, AiResearchCandidate, MarketAlert } from '../api/types';
import { Card } from '../components/common/Card';
import { StatCard } from '../components/common/StatCard';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { PageHeader } from '../components/common/PageHeader';
import { MarketDataBadge } from '../components/common/MarketDataBadge';
import { EmptyState, ErrorState, LoadingState } from '../components/common/States';

const inr = (paise: number | null | undefined) => paise == null ? 'Unavailable' : `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const DashboardPage: React.FC = () => {
  const { setActivePage, setActiveSymbol, setActiveExchange, marketStatus, refreshMarketData } = useApp();
  const { account, trades, error: accountError, isLoading: accountLoading, refreshAccount } = usePaperTrading();
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [quotesLoading, setQuotesLoading] = useState(true);
  const [quotesError, setQuotesError] = useState<string | null>(null);
  const [sampleResearch, setSampleResearch] = useState<AiResearchCandidate | null>(null);
  const [sampleAlerts, setSampleAlerts] = useState<MarketAlert[]>([]);
  const [marketRefreshKey, setMarketRefreshKey] = useState(0);

  const loadMarketOverview = async () => {
    setQuotesLoading(true);
    try {
      const instruments: Array<[string, 'NSE' | 'BSE']> = [['NIFTY 50', 'NSE'], ['SENSEX', 'BSE'], ['RELIANCE', 'NSE'], ['HDFCBANK', 'NSE']];
      const values = await Promise.all(instruments.map(([symbol, exchange]) => apiClient.getQuote(symbol, exchange)));
      setQuotes(values); setQuotesError(null);
    } catch (error) {
      setQuotes([]); setQuotesError(error instanceof Error ? error.message : 'Market data unavailable.');
    } finally { setQuotesLoading(false); }
  };

  useEffect(() => {
    void loadMarketOverview();
    let mounted = true;
    Promise.all([apiClient.getAiResearch(), apiClient.getAlerts()]).then(([research, alerts]) => {
      if (mounted) { setSampleResearch(research[0] || null); setSampleAlerts(alerts.slice(0, 2)); }
    }).catch(() => { if (mounted) { setSampleResearch(null); setSampleAlerts([]); } });
    return () => { mounted = false; };
  }, [marketRefreshKey]);

  if (!account) return <div className="page-wrapper">
    <PageHeader title="Your investing workspace" description="A clear view of your simulated account and Indian markets." />
    {accountLoading ? <LoadingState label="Connecting to the canonical paper account…" />
      : <ErrorState title="Paper account unavailable" detail={accountError || 'Account data is unavailable.'}
          action={<Button onClick={refreshAccount}>Retry connection</Button>} />}
  </div>;

  const investedPaise = account.valuation_complete && account.equity_paise != null
    ? account.equity_paise - account.cash_paise : null;
  const totalPnlPaise = account.unrealized_pnl_paise == null
    ? null : account.realized_pnl_paise + account.unrealized_pnl_paise;
  const pnlTrend = totalPnlPaise == null ? 'neutral' : totalPnlPaise > 0 ? 'positive' : totalPnlPaise < 0 ? 'negative' : 'neutral';

  return <div className="page-wrapper dashboard-page">
    <PageHeader eyebrow="NEXUSTRADE · PAPER WORKSPACE" title="Your investing workspace"
      description="Track your practice portfolio, browse market instruments, and learn at your own pace."
      action={<><Button variant="secondary" onClick={() => { setMarketRefreshKey((key) => key + 1); void refreshMarketData(); void refreshAccount(); }} icon={<RefreshCw size={14} />}>Refresh overview</Button><Button variant="primary" onClick={() => setActivePage('paper-trading')} icon={<WalletCards size={16} />}>New paper order</Button></>} />

    <div className="grid-4 dashboard-metrics">
      <StatCard label="Portfolio value" value={inr(account.equity_paise)}
        subValue={account.valuation_complete ? `Starting capital ${inr(account.initial_capital_paise)}` : 'A position mark is unavailable'}
        badge={<Badge variant="mock">Paper</Badge>} />
      <StatCard label="Available cash" value={inr(account.cash_paise)} subValue="Uninvested virtual balance" />
      <StatCard label="Invested value" value={inr(investedPaise)} subValue={investedPaise == null ? 'Unavailable until all positions are valued' : `${account.open_positions.length} open positions`} />
      <StatCard label="Total P&L" value={inr(totalPnlPaise)} subValue={totalPnlPaise == null ? 'Unrealized value unavailable' : `Realized ${inr(account.realized_pnl_paise)} · Unrealized ${inr(account.unrealized_pnl_paise)}`} trend={pnlTrend} />
    </div>

    <div className="dashboard-main-grid">
      <Card title="Market overview" subtitle="Provider values are individually labeled; current configured provider is mock-only."
        action={<Button variant="ghost" size="sm" onClick={() => setActivePage('market-watch')}>Explore markets <ArrowRight size={14} /></Button>}>
        {quotesLoading ? <LoadingState label="Loading provider quotes…" /> : quotesError ? <ErrorState title="Market data unavailable" detail={quotesError} action={<Button onClick={() => setMarketRefreshKey((key) => key + 1)}>Retry</Button>} /> : (
          <div className="market-overview-list">
            {quotes.map((quote) => <button className="market-overview-row" key={`${quote.exchange}:${quote.symbol}`} onClick={() => {
              setActiveSymbol(quote.symbol); setActiveExchange(quote.exchange || 'NSE'); setActivePage('charts');
            }}>
              <span className="market-instrument-icon">{quote.instrument_type === 'INDEX' ? 'IDX' : quote.symbol.slice(0, 1)}</span>
              <span className="market-overview-name"><strong>{quote.name || quote.symbol}</strong><small>{quote.symbol} <span className="exchange-chip">{quote.exchange}</span></small></span>
              <span className="market-overview-price"><strong>{quote.is_stale || quote.status !== 'available' ? 'Unavailable' : inr(Math.round(quote.price * 100))}</strong><small>{quote.is_stale || quote.status !== 'available' ? 'Quote is not current' : quote.previous_close == null ? 'Change unavailable' : `Prev close ${inr(Math.round(quote.previous_close * 100))}`}</small></span>
              <MarketDataBadge status={quote.is_stale ? 'stale' : quote.classification || 'mock'} source={quote.provider} />
              <ArrowUpRight className="row-open-icon" size={15} />
            </button>)}
          </div>
        )}
      </Card>

      <Card title="Account snapshot" subtitle="Canonical paper-trading ledger">
        <div className="account-snapshot-number">{account.open_positions.length}</div>
        <p className="account-snapshot-caption">open positions · {trades.length} completed trades</p>
        <div className="account-snapshot-details">
          <div><span>Initial capital</span><strong>{inr(account.initial_capital_paise)}</strong></div>
          <div><span>Realized P&amp;L</span><strong>{inr(account.realized_pnl_paise)}</strong></div>
          <div><span>Market session</span><strong>{marketStatus.session === 'UNAVAILABLE' ? 'Unavailable' : `${marketStatus.session} · NSE`}</strong></div>
        </div>
        <div className="account-snapshot-actions">
          <Button variant="secondary" onClick={() => setActivePage('portfolio')}>View portfolio</Button>
          <Button variant="ghost" onClick={refreshMarketData} icon={<RefreshCw size={14} />}>Refresh data</Button>
        </div>
      </Card>
    </div>

    <div className="dashboard-main-grid">
      <Card title="Open positions" subtitle="Market value and P&amp;L come from the backend account response"
        action={<Button variant="ghost" size="sm" onClick={() => setActivePage('portfolio')}>Portfolio <ArrowRight size={14} /></Button>}>
        {account.open_positions.length === 0 ? <EmptyState title="No open positions" detail="A position will appear here after you review and confirm a paper order." /> : (
          <div className="compact-position-list">{account.open_positions.slice(0, 5).map((position) => <div className="compact-position-row" key={position.symbol}>
            <div><strong>{position.symbol}</strong><small>{position.quantity} units · average {inr(position.average_price_paise)}</small></div>
            <div className="compact-position-value"><strong>{inr(position.market_value_paise)}</strong><small className={position.unrealized_pnl_paise == null ? '' : position.unrealized_pnl_paise >= 0 ? 'text-positive' : 'text-negative'}>
              {position.unrealized_pnl_paise == null ? 'P&amp;L unavailable' : `P&L ${inr(position.unrealized_pnl_paise)}`}
            </small></div>
            <MarketDataBadge status={position.is_stale ? 'stale' : position.current_price_paise == null ? 'unavailable' : position.is_mock ? 'mock' : 'unknown'} source={position.data_source || undefined} />
          </div>)}</div>
        )}
      </Card>

      <Card title="Recent paper trades" subtitle="Filled orders from the canonical account"
        action={<Button variant="ghost" size="sm" onClick={() => setActivePage('trade-history')}>Trade history <ArrowRight size={14} /></Button>}>
        {trades.length === 0 ? <EmptyState title="No completed trades yet" detail="Paper orders are recorded only after server review and your explicit confirmation." /> : (
          <div className="recent-trade-list">{trades.slice(0, 5).map((trade) => <div className="recent-trade-row" key={trade.id}>
            <Badge variant={trade.side === 'BUY' ? 'positive' : 'negative'}>{trade.side}</Badge>
            <div><strong>{trade.symbol}</strong><small>{new Date(trade.occurred_at).toLocaleString('en-IN')}</small></div>
            <span className="recent-trade-quantity">{trade.quantity} × {inr(trade.price_paise)}</span>
            <MarketDataBadge status={trade.is_mock ? 'mock' : 'unknown'} source={trade.data_source} />
          </div>)}</div>
        )}
      </Card>
    </div>

    <div className="dashboard-main-grid dashboard-bottom-grid">
      <Card title="Research example" subtitle="Sample content · not a live recommendation"
        action={<Button variant="ghost" size="sm" onClick={() => setActivePage('ai-research')}>Open research <ArrowRight size={14} /></Button>}>
        {sampleResearch ? <div className="research-sample">
          <div className="research-sample-title"><strong>{sampleResearch.title}</strong><MarketDataBadge status="mock" source={sampleResearch.dataSource} /></div>
          <p>{sampleResearch.thesis}</p>
          <small>For learning only. No entry suggestion is an order; the server risk engine and explicit review remain required.</small>
        </div> : <EmptyState title="No research sample available" detail="Research remains available from its dedicated page." />}
      </Card>
      <Card title="Recent alerts" subtitle="Existing local alert feed · simulated examples are labeled"
        action={<Button variant="ghost" size="sm" onClick={() => setActivePage('alerts')}>All alerts <ArrowRight size={14} /></Button>}>
        {sampleAlerts.length ? sampleAlerts.map((alert) => <div className="simple-alert-row" key={alert.id}>
          <span><strong>{alert.title}</strong><small>{alert.message}</small></span>
          <MarketDataBadge status={alert.isMock ? 'mock' : 'unknown'} />
        </div>) : <EmptyState title="No alerts to show" detail="Create and review alerts from the Alerts page." />}
      </Card>
    </div>
  </div>;
};
