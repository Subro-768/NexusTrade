import React, { useState } from 'react';
import {
  Settings,
  Cpu,
  Server,
  Calendar,
  Smartphone,
  RotateCcw,
  ShieldCheck,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePaperTrading } from '../context/PaperTradingContext';
import { apiClient } from '../api/client';
import { OperatingMode } from '../api/types';
import { Card } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';

export const SettingsPage: React.FC = () => {
  const {
    operatingMode,
    setOperatingMode,
    aiEnabled,
    setAiEnabled,
    backendOnline,
    backendLatency,
    marketStatus,
    refreshMarketData
  } = useApp();

  const { resetPortfolio, account } = usePaperTrading();

  const [backendUrl, setBackendUrl] = useState<string>(apiClient.getBaseUrl());
  const [testResult, setTestResult] = useState<string | null>(null);
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [resetConfirm, setResetConfirm] = useState<boolean>(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const handleTestBackend = async () => {
    setIsTesting(true);
    setTestResult(null);
    let previousUrl: string;
    try { previousUrl = apiClient.getBaseUrl(); }
    catch { previousUrl = 'http://127.0.0.1:8765'; }
    try { apiClient.setBaseUrl(backendUrl); }
    catch (error) {
      setTestResult(error instanceof Error ? error.message : 'Backend URL is invalid.');
      setIsTesting(false);
      return;
    }
    const health = await apiClient.checkHealth();
    setIsTesting(false);
    if (health.isOnline) {
      setTestResult(`Connected successfully to ${health.service || 'nexustrade-api'} (${health.latencyMs}ms).`);
      refreshMarketData();
    } else {
      setTestResult(`Backend unreachable at ${backendUrl}. Market prices will show as unavailable; no fallback prices are used.`);
      apiClient.setBaseUrl(previousUrl);
      setBackendUrl(previousUrl);
    }
  };

  const handleResetPortfolio = async () => {
    setResetError(null);
    setResetConfirm(false);
    const initialCash = account ? `₹${(account.initial_capital_paise / 100).toFixed(2)}` : 'the initialized starting balance';
    if (!window.confirm(`Reset account cash to ${initialCash}? Trade history and reset history are preserved. All open positions must be closed first.`)) return;
    const result = await resetPortfolio();
    if (result.success) {
      setResetConfirm(true);
      setTimeout(() => setResetConfirm(false), 3000);
    } else {
      setResetError(result.message || 'Paper account reset failed.');
    }
  };

  return (
    <div className="page-wrapper">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            System & Terminal Settings
            <Badge variant="default" size="sm">Fedora 44 Native</Badge>
          </h1>
          <p className="page-subtitle">
            Configure resource modes, local Day Trader Skill, exchange schedule, and backend connections
          </p>
        </div>
      </div>

      <div className="grid-2">
        {/* Operating Modes */}
        <Card title="Operating Mode" subtitle="Controls background analysis and RAM/VRAM resource allocation">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {([
              {
                mode: 'OFF',
                name: 'Off Mode',
                desc: 'No background analysis. Local LLM remains completely unloaded. Preserves battery and system RAM.'
              },
              {
                mode: 'HYBRID',
                name: 'Hybrid Mode (Recommended)',
                desc: 'Conservative resource envelope. Pauses background analysis under memory pressure without interrupting foreground apps.'
              },
              {
                mode: 'DEDICATED',
                name: 'Dedicated AI Mode',
                desc: 'Scheduled day-trading research and paper trading simulations with local model kept warm in GPU memory.'
              }
            ] as const).map(({ mode, name, desc }) => (
              <div
                key={mode}
                onClick={() => setOperatingMode(mode)}
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: operatingMode === mode ? 'var(--bg-surface-elevated)' : 'var(--bg-primary)',
                  border: '1px solid',
                  borderColor: operatingMode === mode ? 'var(--border-focus)' : 'var(--border-subtle)',
                  cursor: 'pointer',
                  transition: 'all var(--transition-fast)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 600, fontSize: '12px', color: 'var(--text-primary)' }}>
                    {name}
                  </span>
                  {operatingMode === mode && (
                    <Badge variant="positive" size="sm">ACTIVE</Badge>
                  )}
                </div>
                <p style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                  {desc}
                </p>
              </div>
            ))}
          </div>
        </Card>

        {/* Day Trader Skill & AI Settings */}
        <Card title="Day Trader Skill & Local LLM" subtitle="Provider-independent structured reasoning">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px', backgroundColor: 'var(--bg-primary)', borderRadius: 'var(--radius-sm)' }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '12px' }}>Enable Local AI Inference</div>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  This preference controls local model inference only; it does not turn research examples into order approvals.
                </div>
              </div>
              <Button
                variant={aiEnabled ? 'positive' : 'secondary'}
                size="sm"
                onClick={() => setAiEnabled(!aiEnabled)}
              >
                {aiEnabled ? 'AI Enabled' : 'AI Disabled'}
              </Button>
            </div>

            <div style={{ padding: '10px', backgroundColor: 'var(--bg-primary)', borderRadius: 'var(--radius-sm)', fontSize: '11px' }}>
              <div style={{ color: 'var(--text-muted)', marginBottom: '4px' }}>Skill Integration Status:</div>
              <div style={{ color: 'var(--text-secondary)' }}>
                • <strong>Provider status:</strong> Checked on the Day Trader Skill page; a local provider may be unavailable.
                <br />
                • <strong>Model requirement:</strong> No model is bundled or automatically installed.
                <br />
                • <strong>Order safety:</strong> Paper orders always require a backend preview, risk checks, and your confirmation.
              </div>
            </div>
          </div>
        </Card>

        {/* Backend & Sync Configuration */}
        <Card title="Backend API Service" subtitle="FastAPI local server connection">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                FastAPI Host URL
              </label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  value={backendUrl}
                  onChange={(e) => setBackendUrl(e.target.value)}
                  style={{
                    flex: 1,
                    padding: '6px 10px',
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-default)',
                    borderRadius: 'var(--radius-sm)',
                    color: 'var(--text-primary)',
                    fontSize: '12px'
                  }}
                />
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleTestBackend}
                  disabled={isTesting}
                >
                  {isTesting ? 'Testing...' : 'Test'}
                </Button>
              </div>
            </div>

            {testResult && (
              <div style={{ padding: '8px 10px', backgroundColor: 'var(--bg-primary)', borderRadius: 'var(--radius-sm)', fontSize: '11px', color: backendOnline ? 'var(--color-positive)' : 'var(--color-warning)' }}>
                {testResult}
              </div>
            )}

            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              Status: <span style={{ color: backendOnline ? 'var(--color-positive)' : 'var(--color-negative)', fontWeight: 600 }}>{backendOnline ? 'Online' : 'Offline'}</span>
              {backendOnline && ` (${backendLatency}ms)`}
            </div>
          </div>
        </Card>

        {/* Exchange Timings & Reset */}
        <Card title="Exchange Schedule & Reset" subtitle="NSE schedule reference and protected paper-account reset">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ padding: '10px', backgroundColor: 'var(--bg-primary)', borderRadius: 'var(--radius-sm)', fontSize: '11px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Calendar status:</span>
                <span style={{ fontWeight: 600 }}>{marketStatus.isTradingDay ? 'Trading day' : marketStatus.session === 'UNAVAILABLE' ? 'Unavailable' : 'Non-trading day'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Regular Session:</span>
                <span className="font-mono">09:15 - 15:30 IST</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Pre-Market Session:</span>
                <span className="font-mono">09:00 - 09:15 IST</span>
              </div>
            </div>

            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '12px' }}>Reset Paper Wallet</div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                    Restores the canonical account's starting cash when allowed; trade history is preserved. This does not affect legacy records.
                  </div>
                </div>
                <Button
                  variant="negative"
                  size="sm"
                  icon={<RotateCcw size={12} />}
                  onClick={handleResetPortfolio}
                >
                  Reset paper account
                </Button>
              </div>
              {resetConfirm && (
                <div style={{ marginTop: '8px', fontSize: '11px', color: 'var(--color-positive)' }}>
                  Paper account reset. Trade history remains available.
                </div>
              )}
              {resetError && (
                <div style={{ marginTop: '8px', fontSize: '11px', color: 'var(--color-negative)' }}>
                  {resetError}
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};
