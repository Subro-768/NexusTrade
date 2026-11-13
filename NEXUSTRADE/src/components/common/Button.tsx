import React, { useState } from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'positive' | 'negative' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'secondary',
  size = 'md',
  icon,
  style,
  disabled,
  onMouseEnter,
  onMouseLeave,
  ...props
}) => {
  const [isHovered, setIsHovered] = useState(false);

  const getStyles = (): React.CSSProperties => {
    const base: React.CSSProperties = {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '6px',
      borderRadius: 'var(--radius-sm)',
      fontWeight: 500,
      cursor: disabled ? 'not-allowed' : 'pointer',
      opacity: disabled ? 0.4 : 1,
      transition: 'background var(--transition-fast), border-color var(--transition-fast), color var(--transition-fast)',
      fontFamily: 'inherit',
      border: '1px solid transparent',
      outline: 'none',
      whiteSpace: 'nowrap',
      fontSize: size === 'sm' ? '11px' : size === 'lg' ? '13px' : '12px',
      padding: size === 'sm' ? '4px 8px' : size === 'lg' ? '8px 16px' : '5px 12px',
      ...style
    };

    switch (variant) {
      case 'primary':
      case 'positive':
        return {
          ...base,
          backgroundColor: isHovered && !disabled ? 'var(--color-positive-hover)' : 'var(--color-positive)',
          color: '#04231e',
          borderColor: 'transparent',
          fontWeight: 600
        };
      case 'negative':
        return {
          ...base,
          backgroundColor: isHovered && !disabled ? 'var(--color-negative-hover)' : 'var(--color-negative)',
          color: '#3d0413',
          borderColor: 'transparent',
          fontWeight: 600
        };
      case 'ghost':
        return {
          ...base,
          backgroundColor: isHovered && !disabled ? 'var(--bg-surface-elevated)' : 'transparent',
          color: isHovered && !disabled ? 'var(--text-primary)' : 'var(--text-secondary)',
          borderColor: 'transparent'
        };
      case 'secondary':
      default:
        return {
          ...base,
          backgroundColor: isHovered && !disabled ? 'var(--bg-surface-hover)' : 'var(--bg-surface-elevated)',
          color: 'var(--text-primary)',
          borderColor: isHovered && !disabled ? 'var(--border-strong)' : 'var(--border-default)'
        };
    }
  };

  return (
    <button
      style={getStyles()}
      disabled={disabled}
      onMouseEnter={(e) => {
        setIsHovered(true);
        onMouseEnter?.(e);
      }}
      onMouseLeave={(e) => {
        setIsHovered(false);
        onMouseLeave?.(e);
      }}
      {...props}
    >
      {icon && <span style={{ display: 'inline-flex', alignItems: 'center' }}>{icon}</span>}
      {children}
    </button>
  );
};
