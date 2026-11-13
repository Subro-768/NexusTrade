import React from 'react';
import { Card } from './Card';

export interface StatCardProps {
  label: string;
  value: React.ReactNode;
  subValue?: string;
  trend?: 'positive' | 'negative' | 'neutral';
  isMonospace?: boolean;
  badge?: React.ReactNode;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  subValue,
  trend = 'neutral',
  isMonospace = true,
  badge
}) => {
  const getValueColor = () => {
    if (trend === 'positive') return 'var(--color-positive)';
    if (trend === 'negative') return 'var(--color-negative)';
    return 'var(--text-primary)';
  };

  return (
    <Card compact>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
        <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          {label}
        </span>
        {badge}
      </div>
      <div
        className={isMonospace ? 'font-mono' : ''}
        style={{
          fontSize: '17px',
          fontWeight: 600,
          color: getValueColor(),
          lineHeight: 1.2
        }}
      >
        {value}
      </div>
      {subValue && (
        <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)', marginTop: '4px' }}>
          {subValue}
        </div>
      )}
    </Card>
  );
};
