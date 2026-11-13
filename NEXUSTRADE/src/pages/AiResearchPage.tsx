import React, { useState, useEffect } from 'react';
import {
  BrainCircuit,
  ShieldCheck,
  AlertTriangle,
  Play,
  HelpCircle,
  ArrowRight
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiClient } from '../api/client';
import { AiResearchCandidate } from '../api/types';
import { Card } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { MarketDataBadge } from '../components/common/MarketDataBadge';
import { EmptyState, ErrorState, LoadingState } from '../components/common/States';

export const AiResearchPage: React.FC = () => {
  const { aiEnabled, setAiEnabled, operatingMode, setActivePage, setActiveSymbol, activeSymbol } = useApp();
  const [candidates, setCandidates] = useState<AiResearchCandidate[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<AiResearchCandidate | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiStatus, setAiStatus] = useState<'unavailable' | 'available' | 'unknown'>('unknown');

  useEffect(() => {
    const loadResearch = async () => {
      apiClient.getAiStatus().then((status) => setAiStatus(status.ai_enabled && status.ollama_running ? 'available' : 'unavailable'))
        .catch(() => setAiStatus('unavailable'));
      try {
        const data = await apiClient.getAiResearch();
        setCandidates(data);
        if (data.length > 0) setSelectedCandidate(data[0]);
        setLoadError(null);
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : 'Research data is unavailable.');
      } finally { setLoading(false); }
    };
    loadResearch();
  }, []);

  const handleRunAnalysis = async () => {
    setIsAnalyzing(true);
    setStatusMessage(`Running Day Trader Skill for ${activeSymbol}...`);
    try {
      const result = await apiClient.runDayTraderSkill(activeSymbol);
      setCandidates(prev => [result, ...prev.filter(c => c.id !== result.id)]);
      setSelectedCandidate(result);
      setStatusMessage(
        `Research status: ${result.researchStatus || 'unknown'}. Deterministic order risk has not been approved.`
      );
    } catch (e: any) {
      setStatusMessage(`Skill analysis error: ${e?.message || 'Failed'}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handlePaperTrade = (cand: AiResearchCandidate) => {
    setActiveSymbol(cand.symbol);
    setActivePage('paper-trading');
  };

  return (
    <div className="page-wrapper">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Day Trader Skill — Research & Invalidation
            <Badge variant="mock" size="sm">Research only</Badge>
          </h1>
          <p className="page-subtitle">
            Structured research output; it cannot authorize orders. Paper orders always require server risk review and your confirmation.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Button
            variant={aiEnabled ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setAiEnabled(!aiEnabled)}
          >
            {aiEnabled ? 'Disable AI Model' : 'Enable AI Model'}
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<Play size={12} />}
            disabled={isAnalyzing}
            onClick={handleRunAnalysis}
          >
            {isAnalyzing ? 'Evaluating Skill...' : `Run Skill (${activeSymbol})`}
          </Button>
        </div>
      </div>

      {/* AI Engine Status Banner */}
      {!aiEnabled ? (
        <div
          style={{
            padding: '10px 14px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-default)',
            borderRadius: 'var(--radius-sm)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '11px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <HelpCircle size={15} color="var(--color-info)" />
            <span>
              <strong>AI inference is disabled:</strong> No local model is called. The research service may return deterministic results when available.
            </span>
          </div>
          <Badge variant="default" size="sm">Local AI {aiStatus === 'unavailable' ? 'unavailable' : 'status unknown'}</Badge>
        </div>
      ) : (
        <div
          style={{
            padding: '10px 14px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--color-positive-border)',
            borderRadius: 'var(--radius-sm)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '11px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <BrainCircuit size={15} color="var(--color-positive)" />
            <span>
              <strong>AI inference enabled by preference:</strong> Availability still depends on the configured local provider. Operating mode: {operatingMode}.
            </span>
          </div>
          <Badge variant={aiStatus === 'available' ? 'positive' : 'default'} size="sm">{aiStatus === 'available' ? 'Local AI available' : aiStatus === 'unavailable' ? 'Local AI unavailable' : 'Local AI status unknown'}</Badge>
        </div>
      )}

      {statusMessage && (
        <div style={{ padding: '8px 12px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--bg-surface-elevated)', fontSize: '11px', color: 'var(--color-info)' }}>
          {statusMessage}
        </div>
      )}

      {/* Main Grid: Candidates List & Detailed Inspection */}
      <div className="grid-2">
        {/* Left: Candidates List */}
        <Card title="Skill research candidates" subtitle="Research examples and provider output; not order approvals">
          {loading ? <LoadingState label="Loading research candidates…" /> : loadError ? <ErrorState title="Research unavailable" detail={loadError} /> : candidates.length === 0 ? <EmptyState title="No research candidates" detail="Run the Day Trader Skill when the research service is available." /> : <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {candidates.map((cand) => {
              const isSelected = selectedCandidate?.id === cand.id;
              return (
                <div
                  key={cand.id}
                  onClick={() => setSelectedCandidate(cand)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: isSelected ? 'var(--bg-surface-elevated)' : 'var(--bg-primary)',
                    border: '1px solid',
                    borderColor: isSelected ? 'var(--color-info-border)' : 'var(--border-subtle)',
                    cursor: 'pointer',
                    transition: 'all var(--transition-fast)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <span style={{ fontWeight: 600, fontSize: '12px', color: 'var(--text-primary)' }}>
                      {cand.symbol}
                    </span>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <Badge variant={cand.bias === 'BULLISH' ? 'positive' : cand.bias === 'BEARISH' ? 'negative' : 'default'} size="sm">
                        {cand.bias}
                      </Badge>
                      <Badge variant={cand.deterministicStatus === 'VALIDATED' ? 'positive' : 'warning'} size="sm">
                        {cand.deterministicStatus === 'VALIDATED' ? 'RESEARCH VALIDATED' : cand.deterministicStatus.replace('_', ' ')}
                      </Badge>
                    </div>
                  </div>

                  <p style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                  {cand.title} {cand.isMock && <span className="text-warning">· sample</span>}
                  </p>

                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-muted)' }}>
                    <span>Timeframe: {cand.timeframe}</span>
                    {cand.riskRewardRatio && <span className="font-mono">R:R {cand.riskRewardRatio}</span>}
                  </div>
                </div>
              );
            })}
          </div>}
        </Card>

        {/* Right: Detailed Candidate Setup & Deterministic Invalidation */}
        {selectedCandidate ? (
          <Card
            title={selectedCandidate.title}
            subtitle={`Source: ${selectedCandidate.dataSource}`}
            action={
              <Button
                variant="secondary"
                size="sm"
                icon={<ArrowRight size={12} />}
                onClick={() => handlePaperTrade(selectedCandidate)}
              >
                Review paper order
              </Button>
            }
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {/* Status & Bias Strip */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', backgroundColor: 'var(--bg-primary)', borderRadius: 'var(--radius-sm)' }}>
                <div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Direction</div>
                  <div style={{ fontWeight: 700, fontSize: '13px', color: selectedCandidate.bias === 'BULLISH' ? 'var(--color-positive)' : selectedCandidate.bias === 'BEARISH' ? 'var(--color-negative)' : 'var(--text-secondary)' }}>
                    {selectedCandidate.bias} ({selectedCandidate.instrumentType})
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Data Freshness</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                    {selectedCandidate.isMock ? 'Mock research data · not live' : 'Freshness not supplied'}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Research validation</div>
                  <div style={{ fontWeight: 600, fontSize: '12px', color: selectedCandidate.deterministicStatus === 'VALIDATED' ? 'var(--color-positive)' : 'var(--color-warning)' }}>
                    {selectedCandidate.deterministicStatus === 'VALIDATED' ? 'Validated for research only' : 'Not validated for order risk'}
                  </div>
                </div>
              </div>
              <MarketDataBadge status={selectedCandidate.isMock ? 'mock' : 'unknown'} source={selectedCandidate.dataSource} />

              {/* Research Thesis */}
              <div>
                <h4 style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px' }}>
                  Research Thesis & Market Context
                </h4>
                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {selectedCandidate.thesis}
                </p>
              </div>

              {/* Catalysts & Evidence */}
              <div>
                <h4 style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Supporting Evidence (Skill Output)
                </h4>
                <ul style={{ paddingLeft: '16px', display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11px', color: 'var(--text-secondary)' }}>
                  {selectedCandidate.catalysts.map((cat, idx) => (
                    <li key={idx}>{cat}</li>
                  ))}
                </ul>
              </div>

              {/* Setup Numbers & Invalidation Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: '8px',
                  padding: '10px',
                  backgroundColor: 'var(--bg-primary)',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-subtle)'
                }}
              >
                <div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Entry Condition</div>
                  <div className="font-mono" style={{ fontSize: '12px', fontWeight: 600 }}>
                    {selectedCandidate.suggestedEntry == null ? '—' : `₹${selectedCandidate.suggestedEntry.toFixed(2)}`}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Invalidation / Stop</div>
                  <div className="font-mono text-negative" style={{ fontSize: '12px', fontWeight: 600 }}>
                    {selectedCandidate.stopLoss == null ? '—' : `₹${selectedCandidate.stopLoss.toFixed(2)}`}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Target Rationale</div>
                  <div className="font-mono text-positive" style={{ fontSize: '12px', fontWeight: 600 }}>
                    {selectedCandidate.target == null ? '—' : `₹${selectedCandidate.target.toFixed(2)}`}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Max Loss (Paise)</div>
                  <div className="font-mono" style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-warning)' }}>
                    {selectedCandidate.estimatedMaxLossPaise == null ? '—' : `₹${(selectedCandidate.estimatedMaxLossPaise / 100).toFixed(2)}`}
                  </div>
                </div>
              </div>

              {/* Deterministic Validation Note */}
              <div
                style={{
                  padding: '8px 12px',
                  backgroundColor: 'var(--color-positive-bg)',
                  border: '1px solid var(--color-positive-border)',
                  borderRadius: 'var(--radius-sm)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '11px',
                  color: 'var(--color-positive)'
                }}
              >
                <ShieldCheck size={14} style={{ flexShrink: 0 }} />
                <span>{selectedCandidate.deterministicNotes} A research validation result does not approve or bypass order risk checks.</span>
              </div>

              {/* Mandatory Risk Warning Banner as required by specification */}
              <div
                style={{
                  padding: '8px 12px',
                  backgroundColor: 'rgba(251, 113, 133, 0.08)',
                  border: '1px solid var(--color-negative-border)',
                  borderRadius: 'var(--radius-sm)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '10px',
                  color: 'var(--color-negative)'
                }}
              >
                <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                <span>
                  <strong>Strict Rule:</strong> Research candidate only. Not a guaranteed signal. Never places real-money orders. Requires manual review before recording a paper trade.
                </span>
              </div>
            </div>
          </Card>
        ) : (
          <Card>
            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
              Select a research candidate to view the full Day Trader Skill setup.
            </div>
          </Card>
        )}
      </div>
    </div>
  );
};
