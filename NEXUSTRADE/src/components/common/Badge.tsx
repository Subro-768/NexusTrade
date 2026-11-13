import React from 'react';

export interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'positive' | 'negative' | 'warning' | 'info' | 'mock' | 'mode';
  size?: 'sm' | 'md';
  className?: string;
  title?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'default',
  size = 'sm',
  className = '',
  title
}) => {
  const getStyles = (): React.CSSProperties => {
    const base: React.CSSProperties = {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '4px',
      borderRadius: 'var(--radius-xs)',
      fontWeight: 500,
      lineHeight: 1.1,
      letterSpacing: '0.03em',
      textTransform: 'uppercase',
      fontSize: size === 'sm' ? '9.5px' : '10.5px',
      padding: size === 'sm' ? '2px 5px' : '3px 7px',
      border: '1px solid transparent',
      whiteSpace: 'nowrap'
    };

    switch (variant) {
      case 'positive':
        return {
          ...base,
          backgroundColor: 'var(--color-positive-bg)',
          color: 'var(--color-positive)',
          borderColor: 'var(--color-positive-border)'
        };
      case 'negative':
        return {
          ...base,
          backgroundColor: 'var(--color-negative-bg)',
          color: 'var(--color-negative)',
          borderColor: 'var(--color-negative-border)'
        };
      case 'warning':
        return {
          ...base,
          backgroundColor: 'var(--color-warning-bg)',
          color: 'var(--color-warning)',
          borderColor: 'var(--color-warning-border)'
        };
      case 'info':
        return {
          ...base,
          backgroundColor: 'var(--color-info-bg)',
          color: 'var(--color-info)',
          borderColor: 'var(--color-info-border)'
        };
      case 'mock':
        return {
          ...base,
          backgroundColor: 'rgba(234, 179, 8, 0.08)',
          color: '#eab308',
          borderColor: 'rgba(234, 179, 8, 0.22)',
          fontFamily: 'var(--font-mono)'
        };
      case 'mode':
        return {
          ...base,
          backgroundColor: 'rgba(167, 139, 250, 0.1)',
          color: '#c084fc',
          borderColor: 'rgba(167, 139, 250, 0.25)'
        };
      case 'default':
      default:
        return {
          ...base,
          backgroundColor: 'var(--bg-surface-elevated)',
          color: 'var(--text-secondary)',
          borderColor: 'var(--border-default)'
        };
    }
  };

  return (
    <span style={getStyles()} className={className} title={title}>
      {children}
    </span>
  );
};
