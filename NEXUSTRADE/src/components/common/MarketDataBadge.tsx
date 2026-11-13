import React from 'react';
import { Badge } from './Badge';

export type MarketDataStatus = 'mock' | 'live' | 'delayed' | 'stale' | 'unavailable' | 'unknown' | 'error';

const labels: Record<MarketDataStatus, string> = {
  mock: 'Mock · not live', live: 'Live', delayed: 'Delayed', stale: 'Stale cached',
  unavailable: 'Unavailable', unknown: 'Status unknown', error: 'Provider error'
};

const variants: Record<MarketDataStatus, 'mock' | 'positive' | 'info' | 'warning' | 'default' | 'negative'> = {
  mock: 'mock', live: 'positive', delayed: 'info', stale: 'warning', unavailable: 'default', unknown: 'default', error: 'negative'
};

export const MarketDataBadge: React.FC<{ status: MarketDataStatus; source?: string; className?: string }> = ({ status, source, className }) => (
  <Badge variant={variants[status]} className={`market-data-badge${className ? ` ${className}` : ''}`} title={source ? `Source: ${source}` : labels[status]}>
    {labels[status]}
  </Badge>
);
