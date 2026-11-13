import React, { useEffect, useState } from 'react';
import { Check, ChevronRight, CircleAlert, Clock3, RefreshCw, Search, Settings, X } from 'lucide-react';
import { useApp, type PageId } from '../../context/AppContext';
import { apiClient } from '../../api/client';
import type { Instrument } from '../../api/types';
import { MarketDataBadge } from '../common/MarketDataBadge';

const titles: Record<PageId, string> = {
  dashboard: 'Overview', 'market-watch': 'Explore & Watchlist', portfolio: 'Portfolio',
  'paper-trading': 'Paper Trading', 'trade-history': 'Trade History', charts: 'Charts',
  'options-chain': 'Options Research', news: 'Market News', 'ai-research': 'Day Trader Skill',
  alerts: 'Alerts', settings: 'Settings'
};

export const Header: React.FC = () => {
  const { activePage, setActivePage, setActiveSymbol, setActiveExchange,
    marketStatus, backendOnline, backendLatency, refreshMarketData } = useApp();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Instrument[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const term = query.trim();
    if (!term) { setResults([]); setSearchError(null); setSearching(false); return; }
    let current = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const found = await apiClient.searchInstruments(term, 12);
        if (current) { setResults(found); setSearchError(null); }
      } catch (error) {
        if (current) { setResults([]); setSearchError(error instanceof Error ? error.message : 'Instrument search unavailable.'); }
      } finally { if (current) setSearching(false); }
    }, 220);
    return () => { current = false; window.clearTimeout(timer); };
  }, [query]);

  const selectInstrument = (instrument: Instrument) => {
    setActiveSymbol(instrument.symbol);
    setActiveExchange(instrument.exchange);
    setActivePage('charts');
    setQuery(''); setResults([]); setOpen(false);
  };

  const asOf = marketStatus.asOf
    ? new Date(marketStatus.asOf).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <header className="app-topbar">
      <div className="topbar-location">
        <span className="topbar-section">WORKSPACE</span>
        <ChevronRight size={14} aria-hidden="true" />
        <strong>{titles[activePage]}</strong>
      </div>

      <div className="topbar-actions">
        <div className="market-status-cluster">
          <span className={`market-session-dot${marketStatus.session === 'UNAVAILABLE' ? ' is-offline' : ''}`} aria-hidden="true" />
          <span className="market-session-label">{marketStatus.session === 'UNAVAILABLE' ? 'Market unavailable' : `NSE ${marketStatus.session.replace('_', ' ')}`}</span>
          <MarketDataBadge status={marketStatus.session === 'UNAVAILABLE' ? 'unavailable' : marketStatus.classification || 'mock'} />
          <span className="topbar-asof">{asOf ? `As of ${asOf} IST` : 'No market timestamp'}</span>
          <button className="icon-button refresh-button" onClick={() => void refreshMarketData()} title="Refresh market status and cache" aria-label="Refresh market status">
            <RefreshCw size={15} />
          </button>
        </div>

        <div className="global-search-wrap">
          <Search size={16} aria-hidden="true" />
          <input value={query} onFocus={() => setOpen(true)} onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
            onKeyDown={(event) => { if (event.key === 'Escape') { setOpen(false); setQuery(''); } }}
            placeholder="Find an instrument" aria-label="Find an instrument" aria-autocomplete="list"
            aria-expanded={open && Boolean(query)} aria-controls="instrument-search-results" />
          {query && <button className="icon-button search-clear" onClick={() => { setQuery(''); setOpen(true); }} aria-label="Clear search"><X size={14} /></button>}
          {open && query.trim() && <div className="search-popover" id="instrument-search-results" role="listbox" aria-label="Instrument results">
            {searching ? <div className="search-message">Searching instruments…</div>
              : searchError ? <div className="search-message search-error"><CircleAlert size={14} />{searchError}</div>
              : results.length ? results.map((instrument) => <button key={`${instrument.exchange}:${instrument.symbol}`} role="option"
                aria-selected={false} className="instrument-search-result" onClick={() => selectInstrument(instrument)}>
                <span className="search-result-icon">{instrument.instrument_type === 'INDEX' ? <Clock3 size={15} /> : <Check size={15} />}</span>
                <span className="search-result-main"><strong>{instrument.name}</strong><small>{instrument.symbol} · {instrument.instrument_type}</small></span>
                <span className="exchange-chip">{instrument.exchange}</span>
              </button>) : <div className="search-message">No matching instruments.</div>}
            <div className="search-popover-footer">Searches the configured market-data provider</div>
          </div>}
        </div>

        <span className={`connection-pill${backendOnline ? ' is-online' : ''}`} title={backendOnline ? `Local API · ${backendLatency} ms` : 'Local API unavailable'}>
          <span className="connection-dot" />{backendOnline ? `${backendLatency} ms` : 'Offline'}
        </span>
        <button className="icon-button settings-button" onClick={() => setActivePage('settings')} aria-label="Open settings" title="Settings"><Settings size={17} /></button>
      </div>
    </header>
  );
};
