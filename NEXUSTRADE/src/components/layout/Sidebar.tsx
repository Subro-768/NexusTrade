import React from 'react';
import {
  Activity, Bell, CandlestickChart, ChevronLeft, ChevronRight, Compass,
  History, Layers3, LayoutDashboard, Newspaper, Settings, WalletCards,
  BriefcaseBusiness, BrainCircuit, type LucideIcon
} from 'lucide-react';
import { useApp, type PageId } from '../../context/AppContext';

interface NavItem { id: PageId; label: string; icon: LucideIcon }
interface NavGroup { label: string; items: NavItem[] }

const groups: NavGroup[] = [
  { label: 'WORKSPACE', items: [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'market-watch', label: 'Explore & Watchlist', icon: Compass },
    { id: 'portfolio', label: 'Portfolio', icon: BriefcaseBusiness },
  ] },
  { label: 'PAPER INVESTING', items: [
    { id: 'paper-trading', label: 'Paper Trading', icon: WalletCards },
    { id: 'trade-history', label: 'Trade History', icon: History },
  ] },
  { label: 'RESEARCH', items: [
    { id: 'charts', label: 'Charts', icon: CandlestickChart },
    { id: 'options-chain', label: 'Options Research', icon: Layers3 },
    { id: 'news', label: 'Market News', icon: Newspaper },
    { id: 'ai-research', label: 'Day Trader Skill', icon: BrainCircuit },
    { id: 'alerts', label: 'Alerts', icon: Bell },
  ] },
];

export const Sidebar: React.FC = () => {
  const { activePage, setActivePage, sidebarCollapsed, setSidebarCollapsed } = useApp();

  return (
    <aside className={`app-sidebar${sidebarCollapsed ? ' is-collapsed' : ''}`}>
      <button className="sidebar-brand" onClick={() => setActivePage('dashboard')} aria-label="NexusTrade home">
        <span className="brand-mark"><Activity size={18} strokeWidth={2.5} /></span>
        {!sidebarCollapsed && <span className="brand-copy"><strong>NexusTrade</strong><small>LEARN · RESEARCH · PRACTICE</small></span>}
      </button>

      <nav className="sidebar-nav" aria-label="Main navigation">
        {groups.map((group) => (
          <div className="nav-group" key={group.label}>
            {!sidebarCollapsed && <div className="nav-group-label">{group.label}</div>}
            {group.items.map(({ id, label, icon: Icon }) => {
              const active = activePage === id;
              return (
                <button key={id} className={`nav-link${active ? ' is-active' : ''}`}
                  onClick={() => setActivePage(id)} title={label}
                  aria-current={active ? 'page' : undefined} aria-label={label}>
                  <Icon size={17} aria-hidden="true" />
                  {!sidebarCollapsed && <span>{label}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="sidebar-bottom">
        {!sidebarCollapsed && <div className="sidebar-paper-note">
          <span className="paper-note-icon"><Activity size={15} /></span>
          <div><strong>Practice safely</strong><p>All orders are simulated. No broker is connected.</p></div>
        </div>}
        <button className="nav-link settings-link" onClick={() => setActivePage('settings')}
          aria-current={activePage === 'settings' ? 'page' : undefined}
          title="Settings" aria-label="Settings">
          <Settings size={17} aria-hidden="true" />{!sidebarCollapsed && <span>Settings</span>}
        </button>
        <button className="sidebar-collapse" onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {sidebarCollapsed ? <ChevronRight size={16} /> : <><ChevronLeft size={16} /><span>Collapse menu</span></>}
        </button>
      </div>
    </aside>
  );
};
