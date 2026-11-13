import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppProvider } from '../src/context/AppContext';
import { PaperTradingProvider } from '../src/context/PaperTradingContext';
import { Sidebar } from '../src/components/layout/Sidebar';
import { MarketDataBadge } from '../src/components/common/MarketDataBadge';
import { LoadingState, ErrorState } from '../src/components/common/States';
import { DashboardPage } from '../src/pages/DashboardPage';
import { MarketWatchPage } from '../src/pages/MarketWatchPage';
import { PortfolioPage } from '../src/pages/PortfolioPage';
import { PaperTradingPage } from '../src/pages/PaperTradingPage';
import { OptionsChainPage } from '../src/pages/OptionsChainPage';
import { NewsPage } from '../src/pages/NewsPage';
import { AlertsPage } from '../src/pages/AlertsPage';
import { AiResearchPage } from '../src/pages/AiResearchPage';
import { ChartsPage } from '../src/pages/ChartsPage';
import { TradeHistoryPage } from '../src/pages/TradeHistoryPage';

const workspace = (page: React.ReactElement) => renderToStaticMarkup(
  <AppProvider><PaperTradingProvider>{page}</PaperTradingProvider></AppProvider>
);

test('navigation exposes existing workspace pages and omits nonfunctional academy/login items', () => {
  const html = workspace(<Sidebar />);
  for (const label of ['Overview', 'Explore &amp; Watchlist', 'Portfolio', 'Paper Trading', 'Trade History', 'Charts', 'Options Research', 'Market News', 'Day Trader Skill', 'Alerts', 'Settings']) {
    assert.ok(html.includes(label), `Expected navigation label ${label}`);
  }
  assert.ok(!html.includes('Academy'));
  assert.ok(!html.includes('Sign in'));
});

test('market status badges distinguish simulated and unavailable data', () => {
  const html = renderToStaticMarkup(<><MarketDataBadge status="mock" source="NexusTrade Mock Provider" />
    <MarketDataBadge status="delayed" /><MarketDataBadge status="stale" /><MarketDataBadge status="unavailable" />
    <MarketDataBadge status="unknown" /></>);
  for (const label of ['Mock · not live', 'Delayed', 'Stale cached', 'Unavailable', 'Status unknown']) assert.ok(html.includes(label));
  assert.ok(!html.includes('>Live<'));
});

test('dashboard shows unavailable account state without inventing balances', () => {
  const html = workspace(<DashboardPage />);
  assert.ok(html.includes('Paper account unavailable'));
  assert.ok(html.includes('Account data is unavailable'));
  assert.ok(!html.includes('₹1,000.00'));
});

test('watchlist starts with an explicit loading state and does not render fixture prices', () => {
  const html = workspace(<MarketWatchPage />);
  assert.ok(html.includes('Loading provider quotes'));
  assert.ok(!html.includes('₹2,985.40'));
});

test('portfolio unavailable state does not fabricate position rows', () => {
  const html = workspace(<PortfolioPage />);
  assert.ok(html.includes('Portfolio unavailable'));
  assert.ok(!html.includes('TATAMOTORS'));
});

test('paper trading identifies simulation and requires an account before order controls render', () => {
  const html = workspace(<PaperTradingPage />);
  assert.ok(html.includes('Paper account unavailable'));
  assert.ok(!html.includes('Confirm &amp; Record Paper Trade'));
});

test('shared loading and error states expose accessible status roles', () => {
  const html = renderToStaticMarkup(<><LoadingState label="Loading account" /><ErrorState detail="No data available" /></>);
  assert.ok(html.includes('role="status"'));
  assert.ok(html.includes('role="alert"'));
});

test('all remaining screens render without crashing in the offline initial state', () => {
  for (const [name, element] of [
    ['options', <OptionsChainPage />], ['news', <NewsPage />], ['alerts', <AlertsPage />],
    ['research', <AiResearchPage />], ['charts', <ChartsPage />], ['trade history', <TradeHistoryPage />]
  ] as const) {
    assert.doesNotThrow(() => workspace(element), `${name} screen should render`);
  }
});
