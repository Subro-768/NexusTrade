import React, { useState, useEffect } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiClient } from '../api/client';
import { NewsItem } from '../api/types';
import { Card } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { EmptyState, ErrorState, LoadingState } from '../components/common/States';

export const NewsPage: React.FC = () => {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [filter, setFilter] = useState<string>('All');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const categories = ['All', 'Indices', 'Corporate', 'Macro', 'Commodities'];

  const loadNews = async () => {
    setLoading(true);
    try {
      const items = await apiClient.getNews();
      setNews(items);
      setError(null);
    } catch (failure) {
      setNews([]);
      setError(failure instanceof Error ? failure.message : 'Market news is unavailable.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNews();
  }, []);

  const filteredNews = filter === 'All'
    ? news
    : news.filter(n => n.category === filter);

  const getSentimentVariant = (sent?: string) => {
    if (sent === 'Bullish') return 'positive';
    if (sent === 'Bearish') return 'negative';
    return 'default';
  };

  return (
    <div className="page-wrapper">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Market News & Disclosures
            <Badge variant="mock" size="sm">Illustrative sample</Badge>
          </h1>
          <p className="page-subtitle">
            Sample headlines for layout preview; not current news or investment advice.
          </p>
        </div>

        <Button
          variant="ghost"
          size="sm"
          icon={<RefreshCw size={12} />}
          onClick={loadNews}
        >
          Refresh News
        </Button>
      </div>

      {/* Category Filter Tabs */}
      <div className="workspace-tabs" role="tablist" aria-label="News categories">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setFilter(cat)}
            className={`workspace-tab${filter === cat ? ' is-active' : ''}`}
            role="tab" aria-selected={filter === cat}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* News Articles List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {loading ? <LoadingState label="Loading headlines…" /> : error ? <ErrorState title="News unavailable" detail={error} action={<Button onClick={loadNews}>Retry</Button>} /> : filteredNews.length === 0 ? <EmptyState title="No headlines in this category" detail="Choose another category to see available sample headlines." /> : filteredNews.map((item) => (
          <Card key={item.id || item.title}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
                <h3 style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.4 }}>
                  {item.title}
                </h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                  {item.sentiment && (
                    <Badge variant={getSentimentVariant(item.sentiment)} size="sm">
                      {item.sentiment}
                    </Badge>
                  )}
                  {item.category && (
                    <Badge variant="default" size="sm">
                      {item.category}
                    </Badge>
                  )}
                </div>
              </div>

              {item.summary && (
                <p style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {item.summary}
                </p>
              )}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-muted)', paddingTop: '4px', borderTop: '1px solid var(--border-subtle)' }}>
                <span>Sample source: {item.source || 'Illustrative'} • Provider: {item.provider}</span>
                <span className="font-mono">
                  {item.published_at ? new Date(item.published_at).toLocaleString('en-IN') : 'Date unavailable'}
                </span>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
};
