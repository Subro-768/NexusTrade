import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { OperatingMode, MarketStatusInfo } from '../api/types';
import { apiClient } from '../api/client';

export type PageId =
  | 'dashboard'
  | 'market-watch'
  | 'portfolio'
  | 'charts'
  | 'options-chain'
  | 'news'
  | 'ai-research'
  | 'paper-trading'
  | 'trade-history'
  | 'alerts'
  | 'settings';

interface AppContextValue {
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  operatingMode: OperatingMode;
  setOperatingMode: (mode: OperatingMode) => void;
  aiEnabled: boolean;
  setAiEnabled: (enabled: boolean) => void;
  marketStatus: MarketStatusInfo;
  backendOnline: boolean;
  backendLatency: number;
  dataFreshnessStamp: string;
  isStale: boolean;
  activeSymbol: string;
  setActiveSymbol: (sym: string) => void;
  activeExchange: 'NSE' | 'BSE';
  setActiveExchange: (exchange: 'NSE' | 'BSE') => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (c: boolean) => void;
  unreadAlertsCount: number;
  setUnreadAlertsCount: (count: number) => void;
  refreshMarketData: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [operatingMode, setOperatingMode] = useState<OperatingMode>('HYBRID');
  const [aiEnabled, setAiEnabled] = useState<boolean>(false); // AI disabled by default
  const [marketStatus, setMarketStatus] = useState<MarketStatusInfo>({
    session: 'UNAVAILABLE', exchange: 'NSE', timezone: 'Asia/Kolkata (IST)',
    currentTimeIst: '', isTradingDay: false, marketOpenTime: '09:15:00 IST', marketCloseTime: '15:30:00 IST'
  });
  const [backendOnline, setBackendOnline] = useState<boolean>(false);
  const [backendLatency, setBackendLatency] = useState<number>(0);
  const [dataFreshnessStamp, setDataFreshnessStamp] = useState<string>(new Date().toISOString());
  const [isStale, setIsStale] = useState<boolean>(false);
  const [activeSymbol, setActiveSymbol] = useState<string>('NIFTY 50');
  const [activeExchange, setActiveExchange] = useState<'NSE' | 'BSE'>('NSE');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [unreadAlertsCount, setUnreadAlertsCount] = useState<number>(0);

  const checkBackend = useCallback(async () => {
    const health = await apiClient.checkHealth();
    setBackendOnline(health.isOnline);
    setBackendLatency(health.latencyMs);
  }, []);

  const updateMarketStatus = useCallback(async (invalidateCache: boolean) => {
    try {
      if (invalidateCache) await apiClient.invalidateMarketDataCache();
      const status = await apiClient.getMarketStatus();
      setMarketStatus(status);
      setDataFreshnessStamp(status.asOf || new Date().toISOString());
      setIsStale(false);
    } catch {
      setMarketStatus({
        session: 'UNAVAILABLE', exchange: 'NSE', timezone: 'Asia/Kolkata (IST)',
        currentTimeIst: '', isTradingDay: false, marketOpenTime: '09:15:00 IST', marketCloseTime: '15:30:00 IST'
      });
      setIsStale(true);
    }
    await checkBackend();
  }, [checkBackend]);

  const refreshMarketData = useCallback(() => updateMarketStatus(true), [updateMarketStatus]);

  // Periodic health check without heavy polling (every 15s when active)
  useEffect(() => {
    updateMarketStatus(false);
    const timer = setInterval(() => {
      // Respect low-memory rule: do not poll when tab hidden
      if (!document.hidden) {
        updateMarketStatus(false);
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [updateMarketStatus]);

  return (
    <AppContext.Provider
      value={{
        activePage,
        setActivePage,
        operatingMode,
        setOperatingMode,
        aiEnabled,
        setAiEnabled,
        marketStatus,
        backendOnline,
        backendLatency,
        dataFreshnessStamp,
        isStale,
        activeSymbol,
        setActiveSymbol,
        activeExchange,
        setActiveExchange,
        sidebarCollapsed,
        setSidebarCollapsed,
        unreadAlertsCount,
        setUnreadAlertsCount,
        refreshMarketData
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
};
