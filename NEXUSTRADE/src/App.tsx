import React, { Suspense, lazy } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { PaperTradingProvider } from './context/PaperTradingContext';
import { Layout } from './components/layout/Layout';

// Low-memory rule: lazy-load all pages to avoid bloating initial memory
const DashboardPage = lazy(() => import('./pages/DashboardPage').then(m => ({ default: m.DashboardPage })));
const MarketWatchPage = lazy(() => import('./pages/MarketWatchPage').then(m => ({ default: m.MarketWatchPage })));
const PortfolioPage = lazy(() => import('./pages/PortfolioPage').then(m => ({ default: m.PortfolioPage })));
const ChartsPage = lazy(() => import('./pages/ChartsPage').then(m => ({ default: m.ChartsPage })));
const OptionsChainPage = lazy(() => import('./pages/OptionsChainPage').then(m => ({ default: m.OptionsChainPage })));
const NewsPage = lazy(() => import('./pages/NewsPage').then(m => ({ default: m.NewsPage })));
const AiResearchPage = lazy(() => import('./pages/AiResearchPage').then(m => ({ default: m.AiResearchPage })));
const PaperTradingPage = lazy(() => import('./pages/PaperTradingPage').then(m => ({ default: m.PaperTradingPage })));
const TradeHistoryPage = lazy(() => import('./pages/TradeHistoryPage').then(m => ({ default: m.TradeHistoryPage })));
const AlertsPage = lazy(() => import('./pages/AlertsPage').then(m => ({ default: m.AlertsPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then(m => ({ default: m.SettingsPage })));

const PageRenderer: React.FC = () => {
  const { activePage } = useApp();

  const renderCurrentPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'market-watch':
        return <MarketWatchPage />;
      case 'portfolio':
        return <PortfolioPage />;
      case 'charts':
        return <ChartsPage />;
      case 'options-chain':
        return <OptionsChainPage />;
      case 'news':
        return <NewsPage />;
      case 'ai-research':
        return <AiResearchPage />;
      case 'paper-trading':
        return <PaperTradingPage />;
      case 'trade-history':
        return <TradeHistoryPage />;
      case 'alerts':
        return <AlertsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <Suspense
      fallback={
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            color: 'var(--text-muted)',
            fontSize: '12px',
            fontFamily: 'var(--font-mono)'
          }}
        >
          Loading Terminal View...
        </div>
      }
    >
      {renderCurrentPage()}
    </Suspense>
  );
};

export const App: React.FC = () => {
  return (
    <AppProvider>
      <PaperTradingProvider>
        <Layout>
          <PageRenderer />
        </Layout>
      </PaperTradingProvider>
    </AppProvider>
  );
};

export default App;
