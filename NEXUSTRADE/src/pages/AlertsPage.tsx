import React, { useState, useEffect } from 'react';
import {
  Bell,
  Check,
  Clock,
  X,
  Plus,
  AlertTriangle,
  Info,
  ShieldAlert
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiClient } from '../api/client';
import { MarketAlert } from '../api/types';
import { Card } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';
import { EmptyState } from '../components/common/States';
import { MarketDataBadge } from '../components/common/MarketDataBadge';

export const AlertsPage: React.FC = () => {
  const { setUnreadAlertsCount } = useApp();
  const [alerts, setAlerts] = useState<MarketAlert[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'ACTIVE' | 'REVIEWED' | 'DISMISSED'>('ALL');
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // New Alert Form state
  const [newSymbol, setNewSymbol] = useState<string>('NIFTY 50');
  const [newType, setNewType] = useState<string>('PRICE_ABOVE');
  const [newTarget, setNewTarget] = useState<string>('24500');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAlerts = async () => {
    setLoading(true);
    try {
      const data = await apiClient.getAlerts();
      setAlerts(data);
      setLoadError(null);
      setUnreadAlertsCount(data.filter((alert) => alert.status === 'ACTIVE').length);
    } catch (error) {
      setAlerts([]);
      setLoadError(error instanceof Error ? error.message : 'Alerts are unavailable.');
    } finally { setLoading(false); }
  };

  useEffect(() => {
    void loadAlerts();
  }, [setUnreadAlertsCount]);

  const updateAlertStatus = (id: string, status: MarketAlert['status']) => {
    setAlerts(prev => {
      const updated = prev.map(a => a.id === id ? { ...a, status } : a);
      const activeCount = updated.filter(a => a.status === 'ACTIVE').length;
      setUnreadAlertsCount(activeCount);
      return updated;
    });
  };

  const snoozeAlert = (id: string) => {
    updateAlertStatus(id, 'SNOOZED');
    window.setTimeout(() => {
      setAlerts((previous) => {
        const updated = previous.map((alert) => alert.id === id && alert.status === 'SNOOZED' ? { ...alert, status: 'ACTIVE' as const } : alert);
        setUnreadAlertsCount(updated.filter((alert) => alert.status === 'ACTIVE').length);
        return updated;
      });
    }, 15 * 60 * 1000);
  };

  const handleCreateAlert = () => {
    const target = Number(newTarget);
    if (!newSymbol.trim() || (['PRICE_ABOVE', 'PRICE_BELOW'].includes(newType) && (!Number.isFinite(target) || target <= 0))) {
      setFormError('Enter an instrument symbol and, for a price reminder, a positive target value.');
      return;
    }
    const newAlert: MarketAlert = {
      id: `alt-${Date.now()}`,
      symbol: newSymbol,
      type: newType as any,
      title: newType === 'PRICE_BELOW' ? `Price Below ${target}` : newType === 'PRICE_ABOVE' ? `Price Above ${target}` : newType === 'AI_SIGNAL' ? 'Day Trader Skill reminder' : 'Portfolio risk reminder',
      message: `Saved locally as a simulated reminder for ${newSymbol.trim()}${['PRICE_ABOVE', 'PRICE_BELOW'].includes(newType) ? ` at ₹${target}` : ''}. It will not monitor or trigger automatically.`,
      severity: 'info',
      status: 'ACTIVE',
      triggeredAt: new Date().toISOString(),
      targetValue: ['PRICE_ABOVE', 'PRICE_BELOW'].includes(newType) ? target : undefined,
      isMock: true
    };
    setAlerts(prev => [newAlert, ...prev]);
    setShowCreateModal(false);
  };

  const filteredAlerts = alerts.filter(a => {
    if (filter === 'ALL') return true;
    return a.status === filter;
  });

  const getSeverityIcon = (sev: MarketAlert['severity']) => {
    switch (sev) {
      case 'critical':
        return <ShieldAlert size={14} color="var(--color-negative)" />;
      case 'warning':
        return <AlertTriangle size={14} color="var(--color-warning)" />;
      default:
        return <Info size={14} color="var(--color-info)" />;
    }
  };

  return (
    <div className="page-wrapper">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Alerts & Notifications
            <Badge variant="mock" size="sm">Local simulated alerts</Badge>
          </h1>
          <p className="page-subtitle">
            Review sample alerts and create local reminders. Background price monitoring is not available.
          </p>
        </div>

      <Button
          variant="primary"
          size="sm"
          icon={<Plus size={12} />}
          onClick={() => setShowCreateModal(true)}
        >
          Create Alert
        </Button>
      </div>

      {/* Filter Tabs */}
      <div className="workspace-tabs" role="tablist" aria-label="Alert status filters">
        {(['ALL', 'ACTIVE', 'REVIEWED', 'DISMISSED'] as const).map((st) => (
          <button
            key={st}
            onClick={() => setFilter(st)}
            className={`workspace-tab${filter === st ? ' is-active' : ''}`}
            role="tab" aria-selected={filter === st}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Alerts List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {loading ? <div className="state-panel" role="status">Loading alerts…</div> : loadError ? <div className="error-state-panel" role="alert"><div><strong>Alerts unavailable</strong><p>{loadError}</p><Button onClick={() => void loadAlerts()}>Retry</Button></div></div> : filteredAlerts.length > 0 ? (
          filteredAlerts.map((alt) => (
            <Card key={alt.id} compact>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                  <div style={{ marginTop: '2px' }}>{getSeverityIcon(alt.severity)}</div>
        <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontWeight: 600, fontSize: '12px', color: 'var(--text-primary)' }}>
                        {alt.symbol}
                      </span>
                      <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>•</span>
                      <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-primary)' }}>
                        {alt.title}
                      </span>
                      <Badge variant={alt.status === 'ACTIVE' ? 'warning' : alt.status === 'REVIEWED' ? 'positive' : 'default'} size="sm">
                        {alt.status}
                      </Badge>
                    </div>
                    <p style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                      {alt.message}
                    </p>
                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '7px' }}>
                      Triggered: {new Date(alt.triggeredAt).toLocaleTimeString('en-IN')} IST
                      <MarketDataBadge status={alt.isMock ? 'mock' : 'unknown'} />
                    </div>
                  </div>
                </div>

                {/* Actions: Review, Snooze, Dismiss */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {alt.status === 'ACTIVE' && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<Check size={11} />}
                        onClick={() => updateAlertStatus(alt.id, 'REVIEWED')}
                        title="Mark as reviewed"
                      >
                        Review
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Clock size={11} />}
                        onClick={() => snoozeAlert(alt.id)}
                        title="Temporarily hide for 15 minutes, then restore locally"
                      >
                        Snooze
                      </Button>
                    </>
                  )}
                  {alt.status !== 'DISMISSED' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<X size={11} />}
                      onClick={() => updateAlertStatus(alt.id, 'DISMISSED')}
                      title="Dismiss alert"
                    >
                      Dismiss
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))
        ) : (
          <EmptyState title="No alerts in this view" detail={`There are no alerts matching the ${filter.toLowerCase()} filter.`} />
        )}
      </div>

      {/* Create Alert Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => { setShowCreateModal(false); setFormError(null); }}
        title="Create New Market Alert"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setShowCreateModal(false); setFormError(null); }}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleCreateAlert}>
              Save Alert
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div className="inline-info-note">This creates a local simulated reminder only. It will not watch market prices or trigger automatically.</div>
          {formError && <div role="alert" className="form-error-message">{formError}</div>}
          <div>
            <label style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
              Symbol
            </label>
            <input
              type="text"
              value={newSymbol}
              onChange={(e) => setNewSymbol(e.target.value.toUpperCase())}
              style={{
                width: '100%',
                padding: '6px 10px',
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-default)',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--text-primary)',
                fontSize: '12px'
              }}
            />
          </div>

          <div>
            <label style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
              Condition
            </label>
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
              style={{
                width: '100%',
                padding: '6px 10px',
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-default)',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--text-primary)',
                fontSize: '12px'
              }}
            >
              <option value="PRICE_ABOVE">Price Crosses Above (₹)</option>
              <option value="PRICE_BELOW">Price Crosses Below (₹)</option>
              <option value="AI_SIGNAL">Day Trader Skill reminder</option>
              <option value="RISK_LIMIT">Portfolio risk reminder</option>
            </select>
          </div>

          <div>
            <label style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
              Target Level / Threshold
            </label>
            <input
              type="number"
              min={0.01}
              step="0.01"
              value={newTarget}
              onChange={(e) => setNewTarget(e.target.value)}
              disabled={!['PRICE_ABOVE', 'PRICE_BELOW'].includes(newType)}
              style={{
                width: '100%',
                padding: '6px 10px',
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-default)',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--text-primary)',
                fontSize: '12px'
              }}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};
