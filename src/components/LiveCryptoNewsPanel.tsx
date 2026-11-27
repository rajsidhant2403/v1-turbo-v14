import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Newspaper,
  RefreshCw,
  ExternalLink,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Clock,
  Flame,
} from 'lucide-react';
import { utcToIstString } from '../engine/v14Engine';

export interface CryptoNewsItem {
  id: string;
  title: string;
  body: string;
  url: string;
  source: string;
  publishedAtMs: number;
  categories: string[];
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  isHighImpact: boolean;
  matchedCoins: string[];
}

type CoinFilter = 'ALL' | 'BTC' | 'ETH' | 'SOL' | 'XRP' | 'SUI' | 'MACRO';

const BEARISH_KEYWORDS = [
  'crash',
  'dump',
  'plunge',
  'drop',
  'fall',
  'liquidat',
  'hack',
  'exploit',
  'sec ',
  'lawsuit',
  'ban',
  'bear',
  'sell-off',
  'selloff',
  'outflow',
  'slump',
  'fear',
  'warning',
  'downside',
  'decline',
  'tank',
  'bleed',
];

const BULLISH_KEYWORDS = [
  'surge',
  'rally',
  'soar',
  'jump',
  'gain',
  'bull',
  'breakout',
  'inflow',
  'approval',
  'adopt',
  'accumulate',
  'all-time high',
  'ath',
  'pump',
  'recover',
  'rebound',
  'upgrade',
  'buy',
];

const HIGH_IMPACT_KEYWORDS = [
  'crash',
  'liquidat',
  'fed',
  'fomc',
  'cpi',
  'inflation',
  'sec',
  'etf',
  'hack',
  'billion',
  'whale',
  'emergency',
  'breaking',
  'plunge',
  'surge',
  'trump',
  'tariff',
  'rate cut',
];

function classifyNewsItem(
  title: string,
  body: string,
  categoriesStr: string
): {
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  isHighImpact: boolean;
  matchedCoins: string[];
} {
  const combined = `${title} ${body} ${categoriesStr}`.toLowerCase();

  let bearScore = 0;
  let bullScore = 0;

  for (const kw of BEARISH_KEYWORDS) {
    if (combined.includes(kw)) bearScore += title.toLowerCase().includes(kw) ? 2 : 1;
  }
  for (const kw of BULLISH_KEYWORDS) {
    if (combined.includes(kw)) bullScore += title.toLowerCase().includes(kw) ? 2 : 1;
  }

  let sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
  if (bearScore > bullScore && bearScore >= 1) {
    sentiment = 'BEARISH';
  } else if (bullScore > bearScore && bullScore >= 1) {
    sentiment = 'BULLISH';
  }

  const isHighImpact = HIGH_IMPACT_KEYWORDS.some((kw) => combined.includes(kw));

  const matchedCoins: string[] = [];
  if (combined.includes('btc') || combined.includes('bitcoin')) matchedCoins.push('BTC');
  if (combined.includes('eth') || combined.includes('ethereum')) matchedCoins.push('ETH');
  if (combined.includes('sol') || combined.includes('solana')) matchedCoins.push('SOL');
  if (combined.includes('xrp') || combined.includes('ripple')) matchedCoins.push('XRP');
  if (combined.includes('sui')) matchedCoins.push('SUI');
  if (
    combined.includes('fed') ||
    combined.includes('cpi') ||
    combined.includes('macro') ||
    combined.includes('sec') ||
    combined.includes('etf') ||
    combined.includes('market') ||
    combined.includes('liquidat')
  ) {
    matchedCoins.push('MACRO');
  }

  return { sentiment, isHighImpact, matchedCoins };
}

function formatRelativeTime(publishedAtMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - publishedAtMs) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs < 24) return remMins > 0 ? `${hrs}h ${remMins}m ago` : `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

interface LiveCryptoNewsPanelProps {
  compact?: boolean;
  selectedCoinSymbol?: string;
}

export const LiveCryptoNewsPanel: React.FC<LiveCryptoNewsPanelProps> = ({
  compact = false,
}) => {
  const [news, setNews] = useState<CryptoNewsItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [lastUpdatedIst, setLastUpdatedIst] = useState<string>(() =>
    utcToIstString(Date.now(), true)
  );
  const [activeFilter, setActiveFilter] = useState<CoinFilter>('ALL');
  const [onlyHighImpact, setOnlyHighImpact] = useState<boolean>(false);
  const [feedSourceName, setFeedSourceName] = useState<string>('CryptoCompare Live Stream');

  const fetchLiveNews = useCallback(async () => {
    setLoading(true);
    try {
      // Primary Live Feed: CoinTelegraph RSS via CORS-enabled rss2json
      const rssRes = await fetch(
        'https://api.rss2json.com/v1/api.json?rss_url=https://cointelegraph.com/rss'
      );
      if (rssRes.ok) {
        const rssJson = await rssRes.json();
        const items = Array.isArray(rssJson?.items) ? rssJson.items : [];
        if (items.length > 0) {
          const parsed: CryptoNewsItem[] = items.slice(0, 35).map((item: any, idx: number) => {
            const title = String(item.title || '').trim();
            const cleanDesc = String(item.description || '')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
            const catStr = Array.isArray(item.categories) ? item.categories.join('|') : '';
            const { sentiment, isHighImpact, matchedCoins } = classifyNewsItem(
              title,
              cleanDesc,
              catStr
            );
            const pubMs = item.pubDate ? new Date(item.pubDate).getTime() : Date.now() - idx * 300000;

            return {
              id: String(item.guid || item.link || idx),
              title,
              body: cleanDesc.length > 220 ? `${cleanDesc.slice(0, 220)}...` : cleanDesc,
              url: String(item.link || 'https://cointelegraph.com'),
              source: 'CoinTelegraph Live',
              publishedAtMs: pubMs,
              categories: Array.isArray(item.categories) ? item.categories.slice(0, 3) : [],
              sentiment,
              isHighImpact,
              matchedCoins,
            };
          });

          setNews(parsed);
          setFeedSourceName('CoinTelegraph Live RSS');
          setLastUpdatedIst(utcToIstString(Date.now(), true));
        }
      }
    } catch {
      // Keep existing news items if transient network hiccup occurs
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLiveNews();
    const timer = window.setInterval(fetchLiveNews, 30000);
    return () => window.clearInterval(timer);
  }, [fetchLiveNews]);

  // Overall Market News Sentiment Meter (Bearish vs Bullish ratio in last 25 articles)
  const sentimentStats = useMemo(() => {
    const recent = news.slice(0, 25);
    const bearCount = recent.filter((n) => n.sentiment === 'BEARISH').length;
    const bullCount = recent.filter((n) => n.sentiment === 'BULLISH').length;
    const highImpactCount = recent.filter((n) => n.isHighImpact).length;

    let overallLabel = 'NEUTRAL MARKET NEWS';
    let overallColor = 'text-slate-300 bg-slate-800/80 border-slate-700';
    if (bearCount >= bullCount + 3) {
      overallLabel = 'BEARISH / CRASH ALERT NEWS FLOW';
      overallColor = 'text-rose-300 bg-rose-950/70 border-rose-700/70';
    } else if (bullCount >= bearCount + 3) {
      overallLabel = 'BULLISH MOMENTUM NEWS FLOW';
      overallColor = 'text-emerald-300 bg-emerald-950/70 border-emerald-700/70';
    }

    return { bearCount, bullCount, highImpactCount, overallLabel, overallColor };
  }, [news]);

  const filteredNews = useMemo(() => {
    return news.filter((item) => {
      if (onlyHighImpact && !item.isHighImpact) return false;
      if (activeFilter === 'ALL') return true;
      return item.matchedCoins.includes(activeFilter);
    });
  }, [news, activeFilter, onlyHighImpact]);

  const filters: CoinFilter[] = ['ALL', 'BTC', 'ETH', 'SOL', 'XRP', 'SUI', 'MACRO'];

  return (
    <div className="border border-slate-800 rounded-lg bg-slate-900/50 p-4 lg:p-5 flex flex-col justify-between h-full">
      <div>
        {/* TOP HEADER */}
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                LIVE CRYPTO MARKET NEWS
              </span>
              <span>·</span>
              <span className="font-mono text-[11px] text-slate-400">{feedSourceName}</span>
            </div>
            <h2 className="text-base font-semibold text-slate-100 mt-1 flex items-center gap-2">
              <Newspaper className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Breaking Crypto & Crash Alert Feed (IST)</span>
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`text-[11px] font-mono font-semibold px-2 py-1 rounded border ${sentimentStats.overallColor}`}
            >
              {sentimentStats.overallLabel}
            </span>
            <button
              type="button"
              onClick={fetchLiveNews}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer disabled:opacity-50"
              title="Refresh Live Crypto News"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-emerald-400' : ''}`} />
              <span>{loading ? 'Syncing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {/* SENTIMENT SUMMARY BAR + FILTER BUTTONS */}
        <div className="py-3 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5">
          {/* Coin Filter Buttons */}
          <div className="flex flex-wrap items-center gap-1">
            {filters.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setActiveFilter(f)}
                className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                  activeFilter === f
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                    : 'bg-slate-950/70 text-slate-400 border border-slate-800 hover:text-slate-200'
                }`}
              >
                {f === 'ALL' ? 'ALL NEWS' : f}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setOnlyHighImpact((prev) => !prev)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                onlyHighImpact
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                  : 'bg-slate-950/70 text-slate-400 border border-slate-800 hover:text-slate-200'
              }`}
            >
              <Flame className="w-3 h-3 text-amber-400" />
              High Impact ({sentimentStats.highImpactCount})
            </button>
          </div>

          {/* Bull vs Bear Headline Count */}
          <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums">
            <span className="text-emerald-400 inline-flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5" />
              Bullish: <strong>{sentimentStats.bullCount}</strong>
            </span>
            <span className="text-rose-400 inline-flex items-center gap-1">
              <TrendingDown className="w-3.5 h-3.5" />
              Bearish/Dump: <strong>{sentimentStats.bearCount}</strong>
            </span>
          </div>
        </div>

        {/* NEWS STREAM LIST */}
        <div
          className={`divide-y divide-slate-800/70 overflow-y-auto pr-1 mt-1 ${
            compact ? 'max-h-[540px]' : 'max-h-[680px]'
          }`}
        >
          {loading && news.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 font-mono">
              Fetching live breaking crypto headlines...
            </div>
          ) : filteredNews.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No recent headlines matched filter <strong>{activeFilter}</strong>. Click{' '}
              <button
                type="button"
                onClick={() => {
                  setActiveFilter('ALL');
                  setOnlyHighImpact(false);
                }}
                className="text-emerald-400 underline cursor-pointer"
              >
                ALL NEWS
              </button>{' '}
              to view all live updates.
            </div>
          ) : (
            filteredNews.map((item) => (
              <article
                key={item.id}
                className="py-3 first:pt-2 hover:bg-slate-900/80 transition-colors rounded px-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400 mb-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-emerald-300 font-semibold">
                      {formatRelativeTime(item.publishedAtMs)}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <Clock className="w-3 h-3" />
                      {utcToIstString(item.publishedAtMs)}
                    </span>
                    <span>·</span>
                    <span className="text-slate-300">{item.source}</span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.isHighImpact && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-950/80 text-amber-300 border border-amber-700/60">
                        <AlertTriangle className="w-2.5 h-2.5" />
                        HIGH IMPACT
                      </span>
                    )}
                    {item.sentiment === 'BEARISH' && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-950/80 text-rose-300 border border-rose-700/60">
                        BEARISH
                      </span>
                    )}
                    {item.sentiment === 'BULLISH' && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-950/80 text-emerald-300 border border-emerald-700/60">
                        BULLISH
                      </span>
                    )}
                  </div>
                </div>

                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group block"
                >
                  <h3 className="text-xs sm:text-sm font-semibold text-slate-100 group-hover:text-emerald-400 transition-colors leading-snug flex items-start justify-between gap-2">
                    <span>{item.title}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-400 shrink-0 mt-0.5" />
                  </h3>
                </a>

                {item.body && (
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed line-clamp-2">
                    {item.body}
                  </p>
                )}

                {item.matchedCoins.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 mt-1.5">
                    {item.matchedCoins.map((c) => (
                      <span
                        key={c}
                        className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950 text-slate-300 border border-slate-800"
                      >
                        #{c}
                      </span>
                    ))}
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      </div>

      {/* FOOTER STATUS */}
      <div className="mt-3 pt-2.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
        <span>Auto-Refresh: Every 30s (Zero-Lag Stream)</span>
        <span>Last Sync: {lastUpdatedIst}</span>
      </div>
    </div>
  );
};
