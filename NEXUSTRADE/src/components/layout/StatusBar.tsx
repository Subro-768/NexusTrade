import React from 'react';
import { CheckCircle2, CircleAlert, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { usePaperTrading } from '../../context/PaperTradingContext';

export const StatusBar: React.FC = () => {
  const { backendOnline } = useApp();
  const { account, trades } = usePaperTrading();
  const equity = account?.equity_paise == null ? 'Unavailable' : `₹${(account.equity_paise / 100).toFixed(2)}`;

  return <footer className="app-statusbar">
    <div className="statusbar-left">
      {backendOnline ? <CheckCircle2 size={14} aria-hidden="true" /> : <CircleAlert size={14} aria-hidden="true" />}
      <span>{backendOnline ? 'Local API connected' : 'Local API unavailable'}</span>
      <span className="status-separator" />
      <span><ShieldCheck size={13} aria-hidden="true" /> Paper only · no broker connected</span>
    </div>
    <div className="statusbar-right">
      <span>{account ? `${account.open_positions.length} open positions` : 'Account unavailable'}</span>
      <span className="status-separator" />
      <span>{trades.length} completed trades</span>
      <span className="status-separator" />
      <strong>Equity {equity}</strong>
    </div>
  </footer>;
};
