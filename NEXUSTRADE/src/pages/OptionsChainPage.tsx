import React, { useState, useEffect } from 'react';
import { Layers, Eye, RefreshCw } from 'lucide-react';
import { apiClient } from '../api/client';
import { OptionContract, Quote } from '../api/types';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';
import { MarketDataBadge } from '../components/common/MarketDataBadge';
import { EmptyState, ErrorState, LoadingState } from '../components/common/States';

const OPTION_RESEARCH_UNDERLYINGS = [
  { symbol: 'NIFTY 50', label: 'NIFTY 50' },
  { symbol: 'BANKNIFTY', label: 'NIFTY Bank' },
  { symbol: 'FINNIFTY', label: 'NIFTY Financial Services' }
];

export const OptionsChainPage: React.FC = () => {
  const [symbol, setSymbol] = useState<string>('NIFTY 50');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [contracts, setContracts] = useState<OptionContract[]>([]);
  const [showGreeks, setShowGreeks] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [dataError, setDataError] = useState<string | null>(null);

  // Selected contract research detail; options are not orderable in this build.
  const [selectedContract, setSelectedContract] = useState<OptionContract | null>(null);

  const loadChain = async (sym: string) => {
    setLoading(true);
    try {
      const [q, chain] = await Promise.all([
        apiClient.getQuote(sym),
        apiClient.getOptionChain(sym)
      ]);
      setQuote(q);
      setContracts(chain);
      setDataError(null);
    } catch (error) {
      setQuote(null);
      setContracts([]);
      setDataError(error instanceof Error ? error.message : 'Options data unavailable.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadChain(symbol);
  }, [symbol]);

  // Group contracts by strike
  const strikesMap = new Map<number, { call?: OptionContract; put?: OptionContract }>();
  contracts.forEach((c) => {
    const existing = strikesMap.get(c.strike) || {};
    if (c.option_type === 'CE') existing.call = c;
    if (c.option_type === 'PE') existing.put = c;
    strikesMap.set(c.strike, existing);
  });

  const sortedStrikes = Array.from(strikesMap.keys()).sort((a, b) => a - b);
  const spotPrice = quote?.price;
  const atmStrike = sortedStrikes.reduce((prev, curr) =>
    Math.abs(curr - (spotPrice || curr)) < Math.abs(prev - (spotPrice || prev)) ? curr : prev,
    sortedStrikes[0] || 24250
  );

  const handleContractClick = (c: OptionContract) => {
    setSelectedContract(c);
  };

  return (
    <div className="page-wrapper">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Options Chain
            <MarketDataBadge status="mock" source="Illustrative frontend options model" />
          </h1>
          <p className="page-subtitle">
            Illustrative option calculations for {symbol}; not exchange option-chain data{spotPrice == null ? ' · underlying quote unavailable' : ` · underlying ${quote?.is_stale ? 'stale cached' : quote?.classification === 'mock' ? 'mock' : quote?.classification || 'status unknown'} quote at ₹${spotPrice.toFixed(2)}`}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <select aria-label="Option research underlying" value={symbol} onChange={(event) => setSymbol(event.target.value)}>
            {OPTION_RESEARCH_UNDERLYINGS.map((underlying) => <option key={underlying.symbol} value={underlying.symbol}>{underlying.label}</option>)}
          </select>
          <Button
            variant="secondary"
            size="sm"
            icon={<Eye size={12} />}
            onClick={() => setShowGreeks(!showGreeks)}
          >
            {showGreeks ? 'Hide Greeks' : 'Show Greeks'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<RefreshCw size={12} />}
            onClick={() => loadChain(symbol)}
          >
            Refresh
          </Button>
        </div>
      </div>

      {loading ? <Card><LoadingState label="Loading underlying quote and illustrative option values…" /></Card> : dataError ? <Card><ErrorState title="Options research unavailable" detail={dataError} action={<Button onClick={() => void loadChain(symbol)}>Retry</Button>} /></Card> : !quote || quote.is_stale || quote.status !== 'available' ? <Card><EmptyState title="Underlying quote unavailable" detail="Illustrative option values are not recalculated from missing or stale underlying data." action={<Button onClick={() => void loadChain(symbol)}>Retry</Button>} /></Card> : contracts.length === 0 ? <Card><EmptyState title="No option contracts available" detail="No simulated contracts were generated for this underlying." /></Card> : <Card>
        <div style={{ overflowX: 'auto', maxHeight: '680px' }}>
          <div className="table-note">Expiry is not supplied by an exchange contract in this research-only simulation.</div>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'center', fontSize: '11px' }}>
            <thead style={{ position: 'sticky', top: 0, backgroundColor: 'var(--bg-surface-elevated)', zIndex: 10 }}>
              <tr style={{ borderBottom: '1px solid var(--border-default)', color: 'var(--text-muted)' }}>
                <th colSpan={showGreeks ? 5 : 3} style={{ padding: '6px', color: 'var(--color-positive)', borderRight: '1px solid var(--border-subtle)' }}>
                  CALL OPTIONS (CE)
                </th>
                <th style={{ padding: '6px', width: '100px', backgroundColor: 'var(--bg-primary)' }}>
                  STRIKE
                </th>
                <th colSpan={showGreeks ? 5 : 3} style={{ padding: '6px', color: 'var(--color-negative)', borderLeft: '1px solid var(--border-subtle)' }}>
                  PUT OPTIONS (PE)
                </th>
              </tr>
              <tr style={{ borderBottom: '1px solid var(--border-default)', color: 'var(--text-secondary)', fontSize: '10px' }}>
                <th style={{ padding: '6px' }}>OI</th>
                <th style={{ padding: '6px' }}>VOL</th>
                {showGreeks && <th style={{ padding: '6px' }}>IV%</th>}
                {showGreeks && <th style={{ padding: '6px' }}>DELTA</th>}
                <th style={{ padding: '6px', borderRight: '1px solid var(--border-subtle)' }}>LTP (₹)</th>

                <th style={{ padding: '6px', backgroundColor: 'var(--bg-primary)' }}>PRICE</th>

                <th style={{ padding: '6px', borderLeft: '1px solid var(--border-subtle)' }}>LTP (₹)</th>
                {showGreeks && <th style={{ padding: '6px' }}>DELTA</th>}
                {showGreeks && <th style={{ padding: '6px' }}>IV%</th>}
                <th style={{ padding: '6px' }}>VOL</th>
                <th style={{ padding: '6px' }}>OI</th>
              </tr>
            </thead>
            <tbody>
              {sortedStrikes.map((strike) => {
                const pair = strikesMap.get(strike);
                const call = pair?.call;
                const put = pair?.put;
                const isAtm = strike === atmStrike;

                return (
                  <tr
                    key={strike}
                    style={{
                      borderBottom: '1px solid var(--border-subtle)',
                      backgroundColor: isAtm ? 'rgba(56, 189, 248, 0.08)' : undefined
                    }}
                  >
                    {/* Call Columns */}
                    <td className="font-mono" style={{ padding: '6px', color: 'var(--text-muted)' }}>
                      {call?.oi ? (call.oi / 1000).toFixed(0) + 'k' : '—'}
                    </td>
                    <td className="font-mono" style={{ padding: '6px', color: 'var(--text-muted)' }}>
                      {call?.volume ? (call.volume / 1000).toFixed(0) + 'k' : '—'}
                    </td>
                    {showGreeks && (
                      <td className="font-mono" style={{ padding: '6px', color: 'var(--text-secondary)' }}>
                        {call?.iv?.toFixed(1)}%
                      </td>
                    )}
                    {showGreeks && (
                      <td className="font-mono" style={{ padding: '6px', color: 'var(--color-positive)' }}>
                        {call?.delta?.toFixed(2)}
                      </td>
                    )}
                    <td
                      className="font-mono"
                      onClick={() => call && handleContractClick(call)}
                      style={{
                        padding: '6px',
                        fontWeight: 600,
                        color: 'var(--color-positive)',
                        cursor: 'pointer',
                        borderRight: '1px solid var(--border-subtle)',
                        backgroundColor: 'rgba(45, 212, 191, 0.04)'
                      }}
                      title="View simulated call contract details"
                    >
                      {call?.last?.toFixed(2) || '—'}
                    </td>

                    {/* Pinned Strike Column */}
                    <td
                      className="font-mono"
                      style={{
                        padding: '6px',
                        fontWeight: 700,
                        backgroundColor: isAtm ? 'var(--color-info-bg)' : 'var(--bg-primary)',
                        color: isAtm ? 'var(--color-info)' : 'var(--text-primary)',
                        borderLeft: isAtm ? '2px solid var(--color-info)' : undefined,
                        borderRight: isAtm ? '2px solid var(--color-info)' : undefined
                      }}
                    >
                      {strike}
                      {isAtm && <span style={{ fontSize: '9px', display: 'block', color: 'var(--color-info)' }}>ATM</span>}
                    </td>

                    {/* Put Columns */}
                    <td
                      className="font-mono"
                      onClick={() => put && handleContractClick(put)}
                      style={{
                        padding: '6px',
                        fontWeight: 600,
                        color: 'var(--color-negative)',
                        cursor: 'pointer',
                        borderLeft: '1px solid var(--border-subtle)',
                        backgroundColor: 'rgba(251, 113, 133, 0.04)'
                      }}
                      title="View simulated put contract details"
                    >
                      {put?.last?.toFixed(2) || '—'}
                    </td>
                    {showGreeks && (
                      <td className="font-mono" style={{ padding: '6px', color: 'var(--color-negative)' }}>
                        {put?.delta?.toFixed(2)}
                      </td>
                    )}
                    {showGreeks && (
                      <td className="font-mono" style={{ padding: '6px', color: 'var(--text-secondary)' }}>
                        {put?.iv?.toFixed(1)}%
                      </td>
                    )}
                    <td className="font-mono" style={{ padding: '6px', color: 'var(--text-muted)' }}>
                      {put?.volume ? (put.volume / 1000).toFixed(0) + 'k' : '—'}
                    </td>
                    <td className="font-mono" style={{ padding: '6px', color: 'var(--text-muted)' }}>
                      {put?.oi ? (put.oi / 1000).toFixed(0) + 'k' : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>}

      {/* Research-only contract detail modal */}
      {selectedContract && (
        <Modal
          isOpen={true}
          onClose={() => setSelectedContract(null)}
          title={`Option Research: ${selectedContract.symbol}`}
          footer={
            <Button variant="ghost" onClick={() => setSelectedContract(null)}>
              Close
            </Button>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px', backgroundColor: 'var(--bg-primary)', borderRadius: 'var(--radius-sm)' }}>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Contract Type</div>
                <div style={{ fontWeight: 600 }}>{selectedContract.option_type === 'CE' ? 'Call Option' : 'Put Option'}</div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Strike Price</div>
                <div className="font-mono" style={{ fontWeight: 600 }}>₹{selectedContract.strike}</div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Illustrative premium</div>
                <div className="font-mono" style={{ fontWeight: 600, color: 'var(--color-positive)' }}>₹{selectedContract.last?.toFixed(2)}</div>
              </div>
            </div>

            <div style={{ padding: '9px 11px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--color-warning-bg)', color: 'var(--color-warning)', fontSize: '11px' }}>
              Research only. No paper order is submitted. Contract data and premiums are simulated.
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
