import React, { useEffect, useState } from 'react';
import { ArrowUpRight, CandlestickChart, Search, TrendingDown, TrendingUp } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiClient } from '../api/client';
import type { Instrument, Quote } from '../api/types';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { PageHeader } from '../components/common/PageHeader';
import { MarketDataBadge } from '../components/common/MarketDataBadge';
import { EmptyState, ErrorState, LoadingState } from '../components/common/States';

const WATCHLIST = ['NIFTY 50', 'BANKNIFTY', 'FINNIFTY', 'RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK', 'TATAMOTORS', 'BHARTIARTL'];
const rupees = (price: number | undefined) => price == null ? 'Unavailable' : `₹${price.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const MarketWatchPage: React.FC = () => {
  const { setActivePage, setActiveSymbol, setActiveExchange } = useApp();
  const [tab, setTab] = useState<'watchlist' | 'explore'>('watchlist');
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [watchlistSearch, setWatchlistSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const loadWatchlist = async () => {
    setLoading(true);
    try {
      const values = await Promise.all(WATCHLIST.map((symbol) => apiClient.getQuote(symbol, 'NSE')));
      setQuotes(values); setDataError(null);
    } catch (error) {
      setQuotes([]); setDataError(error instanceof Error ? error.message : 'Market quotes are unavailable.');
    } finally { setLoading(false); }
  };

  useEffect(() => { void loadWatchlist(); }, []);
  useEffect(() => {
    const term = query.trim();
    if (!term) { setInstruments([]); setSearchError(null); setSearching(false); return; }
    let active = true;
    const timeout = window.setTimeout(async () => {
      setSearching(true);
      try { const result = await apiClient.searchInstruments(term, 30); if (active) { setInstruments(result); setSearchError(null); } }
      catch (error) { if (active) { setInstruments([]); setSearchError(error instanceof Error ? error.message : 'Instrument search unavailable.'); } }
      finally { if (active) setSearching(false); }
    }, 180);
    return () => { active = false; window.clearTimeout(timeout); };
  }, [query]);

  const visibleQuotes = quotes.filter((quote) => `${quote.symbol} ${quote.name || ''}`.toLowerCase().includes(watchlistSearch.toLowerCase()));
  const openChart = (instrument: Pick<Instrument, 'symbol' | 'exchange'>) => {
    setActiveSymbol(instrument.symbol); setActiveExchange(instrument.exchange); setActivePage('charts');
  };

  return <div className="page-wrapper markets-page">
    <PageHeader eyebrow="INDIAN MARKET INSTRUMENTS" title="Explore markets"
      description="Browse commonly followed instruments or search supported NSE and BSE listings. Available quotes are labeled by provider."
      action={<MarketDataBadge status="mock" />} />

    <div className="workspace-tabs" role="tablist" aria-label="Market views">
      <button role="tab" aria-selected={tab === 'watchlist'} className={`workspace-tab${tab === 'watchlist' ? ' is-active' : ''}`} onClick={() => setTab('watchlist')}>Watchlist <span>{quotes.length || WATCHLIST.length}</span></button>
      <button role="tab" aria-selected={tab === 'explore'} className={`workspace-tab${tab === 'explore' ? ' is-active' : ''}`} onClick={() => setTab('explore')}>Explore instruments</button>
    </div>

    {tab === 'watchlist' ? <Card title="Core watchlist" subtitle="Quotes come from the configured market-data provider.">
      <div className="watchlist-toolbar">
        <div className="inline-search"><Search size={16} /><input value={watchlistSearch} onChange={(event) => setWatchlistSearch(event.target.value)} placeholder="Filter this watchlist" aria-label="Filter watchlist" /></div>
        <Button variant="secondary" onClick={() => void loadWatchlist()} disabled={loading}>Refresh quotes</Button>
      </div>
      {loading ? <LoadingState label="Loading provider quotes…" /> : dataError ? <ErrorState title="Quotes unavailable" detail={dataError} action={<Button onClick={() => void loadWatchlist()}>Retry</Button>} /> : visibleQuotes.length === 0 ?
        <EmptyState title="No matching instruments" detail="Try a different name or symbol." /> :
        <div className="table-scroll"><table className="workspace-table market-table">
          <thead><tr><th>Instrument</th><th>Exchange</th><th className="numeric-cell">Latest price</th><th className="numeric-cell">Day change</th><th className="numeric-cell">Day range</th><th>Data status</th><th></th></tr></thead>
          <tbody>{visibleQuotes.map((quote) => {
            const positive = (quote.change ?? 0) >= 0;
            return <tr key={`${quote.exchange || 'NSE'}:${quote.symbol}`}>
              <td><div className="instrument-cell"><span className="market-instrument-icon">{quote.instrument_type === 'INDEX' ? 'IDX' : quote.symbol.slice(0, 1)}</span><span><strong>{quote.name || quote.symbol}</strong><small>{quote.symbol}</small></span></div></td>
              <td><span className="exchange-chip">{quote.exchange || 'NSE'}</span></td>
              <td className="numeric-cell font-mono">{quote.is_stale || quote.status !== 'available' ? 'Unavailable' : rupees(quote.price)}</td>
              <td className={`numeric-cell font-mono ${positive ? 'text-positive' : 'text-negative'}`}>
                {quote.change == null || quote.changePercent == null ? 'Unavailable' : <span className="change-value">{positive ? <TrendingUp size={14} /> : <TrendingDown size={14} />}{positive ? '+' : ''}{rupees(quote.change)} <small>({positive ? '+' : ''}{quote.changePercent.toFixed(2)}%)</small></span>}
              </td>
              <td className="numeric-cell muted-cell">{quote.low == null || quote.high == null ? 'Unavailable' : `${rupees(quote.low)} – ${rupees(quote.high)}`}</td>
              <td><MarketDataBadge status={quote.is_stale ? 'stale' : quote.classification || 'mock'} source={quote.provider} /></td>
              <td className="table-action-cell"><Button variant="ghost" size="sm" onClick={() => openChart({ symbol: quote.symbol, exchange: quote.exchange || 'NSE' })} aria-label={`Open ${quote.name || quote.symbol} chart`}><CandlestickChart size={15} /> Chart <ArrowUpRight size={13} /></Button></td>
            </tr>;
          })}</tbody>
        </table></div>}
    </Card> : <Card title="Find an instrument" subtitle="Results come from the configured backend provider; NSE and BSE listings stay separate.">
      <div className="discovery-search"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by company name or symbol" aria-label="Search instruments" autoFocus /></div>
      {!query.trim() ? <EmptyState title="Search Indian equities and indices" detail="Try Reliance, Tata, NIFTY, or SENSEX." />
        : searching ? <LoadingState label="Searching available instruments…" />
          : searchError ? <ErrorState title="Instrument search unavailable" detail={searchError} />
            : instruments.length === 0 ? <EmptyState title="No instruments found" detail="Search results reflect the configured provider's supported instrument list." />
              : <div className="instrument-results">{instruments.map((instrument) => <div className="instrument-result-card" key={`${instrument.exchange}:${instrument.symbol}`}>
                <div className="instrument-result-leading"><span className="market-instrument-icon">{instrument.instrument_type === 'INDEX' ? 'IDX' : instrument.symbol.slice(0, 1)}</span>
                  <div><strong>{instrument.name}</strong><small>{instrument.symbol} · {instrument.instrument_type} · {instrument.currency}</small></div></div>
                <span className="exchange-chip">{instrument.exchange}</span>
                <Button variant="secondary" size="sm" onClick={() => openChart(instrument)}>Open details</Button>
              </div>)}</div>}
    </Card>}
  </div>;
};
