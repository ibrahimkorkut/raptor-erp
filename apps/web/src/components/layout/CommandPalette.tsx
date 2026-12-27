'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { RAPTOR_TCODES } from '@raptor/shared';
import { Command, CornerDownLeft, Search, Database } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useRaptor } from '@/lib/store';

interface SearchHit {
  category: string;
  id: string;
  title: string;
  subtitle: string;
  route: string;
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { locale } = useRaptor();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    if (open) {
      setQuery('');
      setDebounced('');
    }
  }, [open]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 180);
    return () => clearTimeout(t);
  }, [query]);

  const { data: liveHits = [] } = useQuery({
    queryKey: ['global-search', debounced],
    queryFn: () => apiFetch<SearchHit[]>(`/search?q=${encodeURIComponent(debounced)}`),
    enabled: open && debounced.length >= 2,
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return RAPTOR_TCODES;
    return RAPTOR_TCODES.filter(
      (item) =>
        item.code.toLowerCase().includes(q) ||
        item.labelTr.toLowerCase().includes(q) ||
        item.labelEn.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q))
    );
  }, [query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-4 sm:pt-[12vh] bg-black/55 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-[#111612] border border-slate-200 dark:border-[#243227] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-100 dark:border-[#1c261e]">
          <Search className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter') {
                if (filtered[0]) {
                  router.push(filtered[0].route);
                  onClose();
                } else if (liveHits[0]) {
                  router.push(liveHits[0].route);
                  onClose();
                }
              }
            }}
            placeholder={
              locale === 'tr-TR'
                ? 'SAP T-Code (FI01, APR01) veya kayıt arayın (ürün, fatura, cari)...'
                : 'Search SAP T-Code (FI01, APR01) or ERP records...'
            }
            className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
          />
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#1b241d] text-slate-500 border border-slate-200 dark:border-[#29382c]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] sm:max-h-96 overflow-y-auto p-2 space-y-2">
          {liveHits.length > 0 && (
            <div className="space-y-0.5">
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Database className="w-3 h-3 text-[#a3e635]" />
                {locale === 'tr-TR' ? 'Canlı Kayıt Sonuçları' : 'Live Record Matches'}
              </div>
              {liveHits.map((hit) => (
                <button
                  key={`${hit.category}-${hit.id}`}
                  onClick={() => {
                    router.push(hit.route);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-left hover:bg-slate-100 dark:hover:bg-[#1b2f1e] group transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-[#1b2f1e] text-[#1b4327] dark:text-[#4ade80]">
                        {hit.category}
                      </span>
                      <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">{hit.title}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">{hit.subtitle}</div>
                  </div>
                  <CornerDownLeft className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-100 transition shrink-0" />
                </button>
              ))}
            </div>
          )}

          <div className="space-y-0.5">
            {filtered.length === 0 && liveHits.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                {locale === 'tr-TR' ? 'Eşleşen işlem kodu veya kayıt bulunamadı.' : 'No matching T-Code or record found.'}
              </div>
            ) : (
              filtered.map((item) => (
                <button
                  key={item.code}
                  onClick={() => {
                    router.push(item.route);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left hover:bg-slate-100 dark:hover:bg-[#1b2f1e] group transition"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#111612] text-[#a3e635] dark:bg-[#1e2d12] border border-[#253b27]">
                      {item.code}
                    </span>
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-100">
                      {locale === 'tr-TR' ? item.labelTr : item.labelEn}
                    </span>
                  </div>
                  <CornerDownLeft className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-100 transition" />
                </button>
              ))
            )}
          </div>
        </div>

        <div className="px-4 py-2 bg-slate-50 dark:bg-[#0d120e] border-t border-slate-100 dark:border-[#1c261e] flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5">
            <Command className="w-3 h-3" />
            <span>RAPTOR Global Search &amp; T-Code</span>
          </div>
          <span>Enter → Open</span>
        </div>
      </div>
    </div>
  );
}
