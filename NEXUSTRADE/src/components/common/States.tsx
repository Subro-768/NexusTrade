import React from 'react';
import { AlertCircle, Inbox, LoaderCircle } from 'lucide-react';

export const EmptyState: React.FC<{ title: string; detail?: string; action?: React.ReactNode }> = ({ title, detail, action }) => (
  <div className="empty-state-panel"><span className="empty-state-icon"><Inbox size={20} /></span><strong>{title}</strong>
    {detail && <p>{detail}</p>}{action}</div>
);

export const LoadingState: React.FC<{ label?: string }> = ({ label = 'Loading…' }) => (
  <div className="state-panel" role="status"><LoaderCircle className="loading-spinner" size={17} aria-hidden="true" /><span>{label}</span></div>
);

export const ErrorState: React.FC<{ title?: string; detail: string; action?: React.ReactNode }> = ({ title = 'Could not load data', detail, action }) => (
  <div className="error-state-panel" role="alert"><AlertCircle size={18} /><div><strong>{title}</strong><p>{detail}</p>{action}</div></div>
);
