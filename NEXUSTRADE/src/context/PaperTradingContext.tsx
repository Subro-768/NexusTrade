import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { TradeRecord, AccountSummary, PaperOrderRequest } from '../api/types';
import { apiClient } from '../api/client';

interface PaperTradingContextValue {
  account: AccountSummary | null;
  trades: TradeRecord[];
  isLoading: boolean;
  error: string | null;
  submitOrder: (order: PaperOrderRequest, reviewed: boolean) => Promise<{ success: boolean; message?: string; trade?: TradeRecord }>;
  resetPortfolio: () => Promise<{ success: boolean; message?: string }>;
  refreshAccount: () => Promise<void>;
}

const PaperTradingContext = createContext<PaperTradingContextValue | null>(null);

export const PaperTradingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [trades, setTrades] = useState<TradeRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const refreshAccount = useCallback(async () => {
    setIsLoading(true);
    try {
      const [acc, trs] = await Promise.all([
        apiClient.getAccountSummary(),
        apiClient.getTrades()
      ]);
      setAccount(acc);
      setTrades(trs);
      setError(null);
    } catch (e: any) {
      setAccount(null);
      setTrades([]);
      setError(e?.message || 'Failed to sync account');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAccount();
  }, [refreshAccount]);

  const submitOrder = async (order: PaperOrderRequest, reviewed: boolean): Promise<{ success: boolean; message?: string; trade?: TradeRecord }> => {
    if (!reviewed) {
      return { success: false, message: 'Review and confirm the order before submitting it.' };
    }
    try {
      const record = await apiClient.createPaperOrder(order);

      // Sync from backend source of truth
      await refreshAccount();

      return {
        success: true,
        message: `Paper ${order.side} order for ${order.quantity} x ${order.symbol} filled at ₹${(record.price_paise / 100).toFixed(2)}.`,
        trade: record
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Order recording failed.'
      };
    }
  };

  const resetPortfolio = async (): Promise<{ success: boolean; message?: string }> => {
    try {
      await apiClient.resetPaperAccount(true);
      await refreshAccount();
      return { success: true };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Paper account reset failed.' };
    }
  };

  return (
    <PaperTradingContext.Provider
      value={{
        account,
        trades,
        isLoading,
        error,
        submitOrder,
        resetPortfolio,
        refreshAccount
      }}
    >
      {children}
    </PaperTradingContext.Provider>
  );
};

export const usePaperTrading = () => {
  const ctx = useContext(PaperTradingContext);
  if (!ctx) throw new Error('usePaperTrading must be used within PaperTradingProvider');
  return ctx;
};
