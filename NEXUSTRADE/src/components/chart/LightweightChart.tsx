import React, { useEffect, useRef } from 'react';
import {
  createChart,
  IChartApi,
  ISeriesApi,
  ColorType,
  UTCTimestamp,
  CandlestickSeries,
  HistogramSeries
} from 'lightweight-charts';
import { OhlcBar } from '../../api/types';

export interface LightweightChartProps {
  candles: OhlcBar[];
  symbol: string;
  height?: number;
  showVolume?: boolean;
}

export const LightweightChart: React.FC<LightweightChartProps> = ({
  candles,
  symbol,
  height = 420,
  showVolume = true
}) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candlestickSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    // Create chart instance
    const chart = createChart(chartContainerRef.current, {
      width: chartContainerRef.current.clientWidth,
      height,
      layout: {
        background: { type: ColorType.Solid, color: '#11141a' },
        textColor: '#94a3b8',
        fontFamily: "'JetBrains Mono', 'Roboto Mono', monospace",
        fontSize: 11
      },
      grid: {
        vertLines: { color: 'rgba(30, 36, 48, 0.6)' },
        horzLines: { color: 'rgba(30, 36, 48, 0.6)' }
      },
      crosshair: {
        vertLine: {
          color: '#38bdf8',
          width: 1,
          style: 3,
          labelBackgroundColor: '#1e2430'
        },
        horzLine: {
          color: '#38bdf8',
          width: 1,
          style: 3,
          labelBackgroundColor: '#1e2430'
        }
      },
      rightPriceScale: {
        borderColor: '#2a3344',
        scaleMargins: {
          top: 0.1,
          bottom: showVolume ? 0.25 : 0.1
        }
      },
      timeScale: {
        borderColor: '#2a3344',
        timeVisible: true,
        secondsVisible: false
      }
    });

    // Candlestick series (v5 addSeries API)
    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#2dd4bf',        // Muted Teal
      downColor: '#fb7185',      // Muted Coral
      borderUpColor: '#2dd4bf',
      borderDownColor: '#fb7185',
      wickUpColor: '#2dd4bf',
      wickDownColor: '#fb7185'
    });

    candlestickSeriesRef.current = candlestickSeries;

    // Volume series
    let volumeSeries: ISeriesApi<'Histogram'> | null = null;
    if (showVolume) {
      volumeSeries = chart.addSeries(HistogramSeries, {
        color: '#38bdf8',
        priceFormat: {
          type: 'volume'
        },
        priceScaleId: '', // Overlay on the main area
      });
      volumeSeries.priceScale().applyOptions({
        scaleMargins: {
          top: 0.8,
          bottom: 0
        }
      });
      volumeSeriesRef.current = volumeSeries;
    }

    chartRef.current = chart;

    // Resize observer for responsive layout
    const resizeObserver = new ResizeObserver((entries) => {
      if (entries.length === 0 || !entries[0].contentRect) return;
      const { width } = entries[0].contentRect;
      chart.applyOptions({ width });
    });

    resizeObserver.observe(chartContainerRef.current);

    // Clean up to prevent memory leaks as per low-memory guidelines
    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      candlestickSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, [height, showVolume]);

  // Update data whenever candles change
  useEffect(() => {
    if (!candlestickSeriesRef.current || candles.length === 0) return;

    const formattedCandles = candles.map((c) => ({
      time: (typeof c.time === 'number' ? c.time : Math.floor(new Date(c.time).getTime() / 1000)) as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close
    }));

    candlestickSeriesRef.current.setData(formattedCandles);

    if (volumeSeriesRef.current && showVolume) {
      const formattedVolumes = candles.map((c) => ({
        time: (typeof c.time === 'number' ? c.time : Math.floor(new Date(c.time).getTime() / 1000)) as UTCTimestamp,
        value: c.volume || 0,
        color: c.close >= c.open ? 'rgba(45, 212, 191, 0.35)' : 'rgba(251, 113, 133, 0.35)'
      }));
      volumeSeriesRef.current.setData(formattedVolumes);
    }

    chartRef.current?.timeScale().fitContent();
  }, [candles, showVolume]);

  return (
    <div style={{ position: 'relative', width: '100%', height }}>
      <div
        ref={chartContainerRef}
        style={{
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          borderRadius: 'var(--radius-sm)'
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 10,
          left: 12,
          pointerEvents: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          zIndex: 10
        }}
      >
        <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
          {symbol}
        </span>
        <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
          5m Candlesticks
        </span>
      </div>
    </div>
  );
};
