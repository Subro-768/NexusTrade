import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  RefreshCw
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePaperTrading } from '../context/PaperTradingContext';
import { apiClient } from '../api/client';
import { PaperOrderPreview, Quote } from '../api/types';
import { Card } from '../components/common/Card';
import { StatCard } from '../components/common/StatCard';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';

export const PaperTradingPage: React.FC = () => {
  const { activeSymbol, activeExchange, setActiveSymbol, setActiveExchange } = useApp();
  const { account, submitOrder, refreshAccount, error: accountError, isLoading } = usePaperTrading();

  const [symbol, setSymbol] = useState<string>(activeSymbol || 'NIFTY 50');
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [quantity, setQuantity] = useState<number>(1);
  const orderType = 'MARKET' as const;
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [orderPreview, setOrderPreview] = useState<PaperOrderPreview | null>(null);

  // Review confirmation modal state
  const [showReviewModal, setShowReviewModal] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [clientOrderId, setClientOrderId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const submissionLock = useRef(false);
  const [storedPendingOrder, setStoredPendingOrder] = useState<{ client_order_id: string; symbol: string; side: 'BUY' | 'SELL'; quantity: number; order_type: 'MARKET' } | null>(null);
  useEffect(() => { setSymbol(activeSymbol); }, [activeSymbol]);
  useEffect(() => {
    try {
      const value = JSON.parse(localStorage.getItem('nexustrade.pending-paper-order') || 'null');
      if (value && typeof value.client_order_id === 'string' && typeof value.symbol === 'string' &&
          (value.side === 'BUY' || value.side === 'SELL') && Number.isSafeInteger(value.quantity) && value.quantity > 0 && value.order_type === 'MARKET') {
        setStoredPendingOrder(value as { client_order_id: string; symbol: string; side: 'BUY' | 'SELL'; quantity: number; order_type: 'MARKET' });
      }
    } catch { setStoredPendingOrder(null); }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const fetchQuote = async () => {
      setQuoteLoading(true);
      try {
        const q = await apiClient.getQuote(symbol, activeExchange);
        if (isMounted) { setQuote(q); setQuoteError(null); }
      } catch (error) {
        if (isMounted) { setQuote(null); setQuoteError(error instanceof Error ? error.message : 'Quote unavailable.'); }
      } finally { if (isMounted) setQuoteLoading(false); }
    };
    fetchQuote();
    return () => { isMounted = false; };
  }, [symbol, activeExchange]);

  if (!account) {
    return <div className="page-wrapper"><Card title="Paper account unavailable">
      <p>{isLoading ? 'Connecting to the canonical paper ledger…' : accountError || 'Account data is unavailable.'}</p>
      <Button variant="secondary" onClick={refreshAccount}>Retry connection</Button>
    </Card></div>;
  }

  const displayedQuote = quote?.is_stale || quote?.status !== 'available' ? null : quote;
  const pricePaise = displayedQuote ? Math.round(displayedQuote.price * 100) : 0;
  const totalCostPaise = pricePaise * quantity;
  const totalCostRupees = Number.isSafeInteger(totalCostPaise) ? (totalCostPaise / 100).toFixed(2) : 'Unavailable';
  const availableRupees = (account.cash_paise / 100).toFixed(2);

  const fallbackEquity = account.open_positions?.every(pos => pos.market_value_paise != null)
    ? account.cash_paise + account.open_positions.reduce((sum, pos) => sum + (pos.market_value_paise || 0), 0)
    : null;
  const totalPaise = account.equity_paise ?? fallbackEquity;
  const totalRupees = totalPaise == null ? '—' : (totalPaise / 100).toFixed(2);
  const unrealizedPaise = account.unrealized_pnl_paise;
  const unrealizedRupees = unrealizedPaise == null ? '—' : (unrealizedPaise / 100).toFixed(2);

  // Accurate trends: strictly positive if > 0, negative if < 0, neutral if == 0
  const unrealizedTrend: 'positive' | 'negative' | 'neutral' =
    unrealizedPaise == null ? 'neutral' : unrealizedPaise > 0 ? 'positive' : unrealizedPaise < 0 ? 'negative' : 'neutral';
  
  const portfolioDiff = totalPaise == null ? 0 : totalPaise - account.initial_capital_paise;
  const portfolioTrend: 'positive' | 'negative' | 'neutral' =
    portfolioDiff > 0 ? 'positive' : portfolioDiff < 0 ? 'negative' : 'neutral';

  const handleValidateAndReview = async () => {
    setValidationError(null);
    setFeedbackMessage(null);

    if (!quantity || quantity <= 0 || !Number.isInteger(quantity)) {
      setValidationError('Please enter a valid positive whole number of shares/units.');
      return;
    }
    if (activeExchange !== 'NSE') {
      setValidationError('BSE instruments are research-only in this paper account because the ledger stores symbols without exchange identity. Select the NSE listing to continue.');
      return;
    }
    if (!quote || quoteError || quoteLoading || quote.is_stale || quote.status !== 'available') {
      setValidationError('A current, available quote is required before requesting an order preview.');
      return;
    }

    if (submissionLock.current) return;
    submissionLock.current = true;
    setIsSubmitting(true);
    try {
      const preview = await apiClient.previewPaperOrder({ symbol, side, quantity, order_type: orderType });
      if (preview.symbol !== symbol || preview.side !== side || preview.quantity !== quantity || preview.order_type !== orderType) {
        throw new Error('The server preview did not match this order. Request a new preview before continuing.');
      }
      setOrderPreview(preview);
      const id = `nt-${crypto.randomUUID()}`;
      setClientOrderId(id);
      localStorage.setItem('nexustrade.pending-paper-order', JSON.stringify({ client_order_id: id, symbol, side, quantity, order_type: orderType }));
      setStoredPendingOrder(null);
      setShowReviewModal(true);
    } catch (error) {
      setValidationError(error instanceof Error ? error.message : 'Unable to preview order.');
    } finally { submissionLock.current = false; setIsSubmitting(false); }
  };

  const handleConfirmOrder = async () => {
    if (submissionLock.current || !clientOrderId || !orderPreview?.executable) return;
    submissionLock.current = true;
    setIsSubmitting(true);
    try {
      const res = await submitOrder({
        symbol,
        side,
        quantity,
        client_order_id: clientOrderId,
        order_type: orderType
      }, true);

      if (res.success) {
        setShowReviewModal(false);
        setClientOrderId(null);
        setOrderPreview(null);
        localStorage.removeItem('nexustrade.pending-paper-order');
        setStoredPendingOrder(null);
        setFeedbackMessage(res.message || 'Paper order successfully placed.');
      } else {
        setValidationError(res.message || 'Failed to place order.');
      }
    } finally {
      submissionLock.current = false;
      setIsSubmitting(false);
    }
  };

  const requestPositionClose = async (positionSymbol: string, positionQuantity: number) => {
    if (activeExchange !== 'NSE') {
      setValidationError('Switch the selected exchange to NSE before previewing a paper order. The account ledger does not record exchange identity.');
      return;
    }
    setSymbol(positionSymbol);
    setSide('SELL');
    setQuantity(positionQuantity);
    setValidationError(null);
    setFeedbackMessage(null);
    if (submissionLock.current) return;
    submissionLock.current = true;
    setIsSubmitting(true);
    try {
      const preview = await apiClient.previewPaperOrder({ symbol: positionSymbol, side: 'SELL', quantity: positionQuantity, order_type: 'MARKET' });
      if (preview.symbol !== positionSymbol || preview.side !== 'SELL' || preview.quantity !== positionQuantity || preview.order_type !== 'MARKET') {
        throw new Error('The server preview did not match this close order. Request a new preview before continuing.');
      }
      setOrderPreview(preview);
      const id = `nt-${crypto.randomUUID()}`;
      setClientOrderId(id);
      localStorage.setItem('nexustrade.pending-paper-order', JSON.stringify({ client_order_id: id, symbol: positionSymbol, side: 'SELL', quantity: positionQuantity, order_type: 'MARKET' }));
      setStoredPendingOrder(null);
      setShowReviewModal(true);
    } catch (error) {
      setValidationError(error instanceof Error ? error.message : 'Unable to preview close order.');
    } finally { submissionLock.current = false; setIsSubmitting(false); }
  };

  const selectInstrument = (nextSymbol: string) => {
    setActiveSymbol(nextSymbol);
    setSymbol(nextSymbol);
    setActiveExchange('NSE');
  };

  return (
    <div className="page-wrapper">
      <div className="page-heading">
        <div>
          <div className="page-eyebrow">PRACTICE ACCOUNT</div>
          <h1 className="page-title">Paper Trading <Badge variant="mock" size="sm">Simulated only</Badge></h1>
          <p className="page-subtitle">Practice with virtual cash. Every order needs a server preview, risk checks, and your explicit confirmation.</p>
        </div>
        <div className="page-heading-action"><Button variant="secondary" size="sm" icon={<RefreshCw size={14} />} onClick={refreshAccount}>Refresh account</Button></div>
      </div>

      {/* Portfolio Status Cards */}
      <div className="grid-3">
        <StatCard
          label="Available Virtual Cash"
          value={`₹${availableRupees}`}
          subValue={`Initial capital: ₹${(account.initial_capital_paise / 100).toFixed(2)}`}
          trend="neutral"
        />
        <StatCard
          label="Unrealized Simulated P&L"
          value={unrealizedPaise == null ? '—' : `${unrealizedPaise > 0 ? '+' : ''}₹${unrealizedRupees}`}
          subValue="Provider mark-to-market; status shown per position"
          trend={unrealizedTrend}
        />
        <StatCard
          label="Total Portfolio Value"
          value={totalPaise == null ? '—' : `₹${totalRupees}`}
          subValue={`Realized P&L: ₹${((account.realized_pnl_paise || 0) / 100).toFixed(2)}`}
          trend={portfolioTrend}
        />
      </div>

      {activeExchange === 'BSE' && <div className="inline-info-note" role="status">
        BSE is available for research. This paper ledger stores symbols without exchange identity, so paper orders are enabled only for the NSE listing.
        <Button variant="secondary" size="sm" onClick={() => setActiveExchange('NSE')}>Select NSE</Button>
      </div>}

      {storedPendingOrder && !showReviewModal && <div className="inline-info-note" role="status">
        A previous-session paper-order request was saved, but its server preview is no longer valid. Nothing was submitted. Discard it before requesting a new preview.
        <Button variant="secondary" size="sm" onClick={() => {
          setClientOrderId(null); setStoredPendingOrder(null); localStorage.removeItem('nexustrade.pending-paper-order');
        }}>Discard saved preview</Button>
      </div>}

      {feedbackMessage && (
        <div style={{ padding: '9px 12px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--color-positive-bg)', border: '1px solid var(--color-positive-border)', color: 'var(--color-positive)', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ShieldCheck size={14} />
          {feedbackMessage}
        </div>
      )}

      {validationError && (
        <div style={{ padding: '9px 12px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--color-negative-bg)', border: '1px solid var(--color-negative-border)', color: 'var(--color-negative)', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={14} />
          {validationError}
        </div>
      )}

      {/* Form & Open Positions Grid */}
      <div className="grid-2">
        {/* Order Form */}
        <Card title="New Paper Order" subtitle="Requires mandatory user review before execution">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {/* Symbol & Side */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '10.5px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 600 }}>
                  Instrument Symbol
                </label>
                <input
                  type="text"
                  value={symbol}
                  onChange={(e) => selectInstrument(e.target.value.toUpperCase())}
                  style={{ width: '100%', fontWeight: 600 }}
                />
              </div>

              <div>
                <label style={{ fontSize: '10.5px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 600 }}>
                  Order Side
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px' }}>
                  <button
                    type="button"
                    onClick={() => setSide('BUY')}
                    style={{
                      padding: '6px',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid',
                      borderColor: side === 'BUY' ? 'var(--color-positive)' : 'var(--border-default)',
                      backgroundColor: side === 'BUY' ? 'var(--color-positive-bg)' : 'transparent',
                      color: side === 'BUY' ? 'var(--color-positive)' : 'var(--text-secondary)',
                      fontWeight: 600,
                      cursor: 'pointer',
                      fontSize: '11px',
                      transition: 'all var(--transition-fast)'
                    }}
                  >
                    BUY
                  </button>
                  <button
                    type="button"
                    onClick={() => setSide('SELL')}
                    style={{
                      padding: '6px',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid',
                      borderColor: side === 'SELL' ? 'var(--color-negative)' : 'var(--border-default)',
                      backgroundColor: side === 'SELL' ? 'var(--color-negative-bg)' : 'transparent',
                      color: side === 'SELL' ? 'var(--color-negative)' : 'var(--text-secondary)',
                      fontWeight: 600,
                      cursor: 'pointer',
                      fontSize: '11px',
                      transition: 'all var(--transition-fast)'
                    }}
                  >
                    SELL
                  </button>
                </div>
              </div>
            </div>

            {/* Quantity & Order Type */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '10.5px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 600 }}>
                  Quantity
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000000}
                  value={quantity}
                  onChange={(e) => setQuantity(parseInt(e.target.value) || 0)}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '10.5px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 600 }}>
                  Order Type
                </label>
                <select
                  value={orderType}
                  onChange={() => undefined}
                  style={{ width: '100%' }}
                >
                  <option value="MARKET">Market (Simulated LTP)</option>
                </select>
              </div>
            </div>

            {/* Price Preview Strip */}
            <div style={{ padding: '9px 12px', backgroundColor: 'var(--bg-primary)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Estimated Execution Price</div>
                <div className="font-mono" style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                  {displayedQuote ? `₹${(pricePaise / 100).toFixed(2)}` : 'Unavailable'}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{side === 'BUY' ? 'Total Simulated Outlay' : 'Estimated Sale Proceeds'}</div>
                <div className="font-mono" style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                  {displayedQuote ? `₹${totalCostRupees}` : 'Unavailable'}
                </div>
              </div>
            </div>
            <div style={{ fontSize: '10px', color: quoteError || quote?.is_stale ? 'var(--color-warning)' : 'var(--text-muted)' }}>
              {quoteLoading ? 'Loading provider quote…' : quoteError ? quoteError : quote ? `${quote.is_stale ? 'Stale cached ' : ''}${quote.classification === 'delayed' ? 'Delayed quote' : quote.classification === 'live' ? 'Live quote' : 'Mock quote · not live'} · ${quote.provider}${quote.is_stale ? '; preview unavailable' : ''} · ${quote.as_of}` : 'Quote unavailable'}
            </div>

            {/* Submit Button */}
            <Button
              variant="primary"
              size="lg"
              onClick={() => void handleValidateAndReview()}
              disabled={isSubmitting || quoteLoading || activeExchange !== 'NSE' || !quote || Boolean(quoteError) || Boolean(quote?.is_stale) || quote?.status !== 'available'}
              style={{ width: '100%', marginTop: '4px' }}
            >
              Review Paper Trade
            </Button>
          </div>
        </Card>

        {/* Active Positions */}
        <Card title="Active Paper Positions" subtitle="Mark-to-market positions">
          {account.open_positions && account.open_positions.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {account.open_positions.map((pos) => {
                const posPnl = pos.unrealized_pnl_paise;
                const posTrend = posPnl == null ? 'text-primary' : posPnl > 0 ? 'text-positive' : posPnl < 0 ? 'text-negative' : 'text-primary';
                return (
                  <div
                    key={pos.symbol}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '9px 12px',
                      backgroundColor: 'var(--bg-primary)',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--border-subtle)'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '12px', color: 'var(--text-primary)' }}>{pos.symbol}</div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {pos.quantity} units @ avg ₹{(pos.average_price_paise / 100).toFixed(2)} · {pos.is_stale ? 'stale mark' : pos.current_price_paise == null ? 'mark unavailable' : pos.is_mock ? 'mock mark' : pos.data_source || 'source status unknown'}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{ textAlign: 'right' }}>
                        <div className="font-mono" style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                          LTP: {pos.current_price_paise == null ? 'Mark unavailable' : `₹${(pos.current_price_paise / 100).toFixed(2)}`}
                        </div>
                        <div
                          className={`font-mono ${posTrend}`}
                          style={{ fontSize: '11px', fontWeight: 600, marginTop: '1px' }}
                        >
                          {posPnl == null ? 'P&L unavailable' : `${posPnl > 0 ? '+' : ''}₹${(posPnl / 100).toFixed(2)}`}
                        </div>
                      </div>

                      <Button
                        variant="negative"
                        size="sm"
                        onClick={() => void requestPositionClose(pos.symbol, pos.quantity)} disabled={isSubmitting || activeExchange !== 'NSE'}
                      >
                        Close
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ padding: '36px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '11px' }}>
              No open paper positions. Submit an order above to begin simulated trading.
            </div>
          )}
        </Card>
      </div>

      {/* Mandatory User Review Confirmation Modal */}
      <Modal
        isOpen={showReviewModal}
        onClose={() => { if (!isSubmitting) { setShowReviewModal(false); setClientOrderId(null); setOrderPreview(null); setStoredPendingOrder(null); localStorage.removeItem('nexustrade.pending-paper-order'); } }}
        title="Confirm Simulated Paper Order"
        footer={
          <>
            <Button variant="ghost" disabled={isSubmitting} onClick={() => { setShowReviewModal(false); setClientOrderId(null); setOrderPreview(null); setStoredPendingOrder(null); localStorage.removeItem('nexustrade.pending-paper-order'); }}>
              Cancel
            </Button>
            <Button variant="primary" disabled={isSubmitting || !orderPreview?.executable} onClick={handleConfirmOrder}>
              {isSubmitting ? 'Recording…' : 'Confirm & Record Paper Trade'}
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {validationError && (
            <div role="alert" style={{ padding: '8px 10px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--color-negative-bg)', color: 'var(--color-negative)', fontSize: '11px' }}>
              {validationError}
            </div>
          )}
          <div style={{ padding: '10px', backgroundColor: 'var(--bg-primary)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>Instrument:</span>
              <span style={{ fontWeight: 600 }}>{symbol}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>Action:</span>
              <Badge variant={side === 'BUY' ? 'positive' : 'negative'} size="sm">{side}</Badge>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>Quantity:</span>
              <span className="font-mono" style={{ fontWeight: 600 }}>{quantity}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>Estimated Price:</span>
              <span className="font-mono">₹{((orderPreview?.estimated_price_paise || 0) / 100).toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', paddingTop: '6px' }}>
              <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>{side === 'BUY' ? 'Total Simulated Outlay:' : 'Estimated Sale Proceeds:'}</span>
              <span className="font-mono" style={{ fontWeight: 700, color: 'var(--text-primary)' }}>₹{((orderPreview?.estimated_total_paise || 0) / 100).toFixed(2)}</span>
            </div>
          </div>

          {orderPreview && <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)' }}>
            <div>{orderPreview.quote.is_stale ? 'Stale cached quote' : orderPreview.quote.is_mock ? 'Mock quote · not live' : 'Quote source classification unavailable'} from {orderPreview.quote.provider} · {orderPreview.quote.is_stale ? 'STALE' : `as of ${orderPreview.quote.as_of}`}</div>
            {orderPreview.risk_checks.map(check => <div key={check.name} style={{ color: check.passed ? 'var(--color-positive)' : 'var(--color-negative)' }}>{check.passed ? '✓' : '✕'} {check.reason}</div>)}
            {!orderPreview.executable && <div style={{ color: 'var(--color-negative)' }}>Risk rejected. This order cannot be submitted.</div>}
          </div>}

          <div style={{ fontSize: '10.5px', color: 'var(--color-warning)', padding: '8px 10px', backgroundColor: 'var(--color-warning-bg)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-warning-border)' }}>
            <strong>Deterministic Rule Notice:</strong> This is paper-only, validated by backend rules, and stored in the canonical local ledger. Real orders are never sent to a broker.
          </div>
        </div>
      </Modal>
    </div>
  );
};
