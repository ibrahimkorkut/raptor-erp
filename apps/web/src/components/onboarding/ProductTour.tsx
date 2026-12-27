'use client';

import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Sparkles, X } from 'lucide-react';
import { useRaptor } from '@/lib/store';
import { Button } from '@/components/ui/primitives';

export const TOUR_STORAGE_KEY = 'raptor_tour_done_v1';

export function hasCompletedTour(): boolean {
  if (typeof window === 'undefined') return true;
  return localStorage.getItem(TOUR_STORAGE_KEY) === 'true';
}

export function markTourCompleted(): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(TOUR_STORAGE_KEY, 'true');
  }
}

interface TourStep {
  key: string;
  selector?: string;
  titleTr: string;
  titleEn: string;
  bodyTr: string;
  bodyEn: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    key: 'welcome',
    titleTr: "RAPTOR ERP'ye Hoş Geldiniz!",
    titleEn: 'Welcome to RAPTOR ERP!',
    bodyTr:
      'Bursa OSB sanayisine özel geliştirilen, Rust + PostgreSQL RLS altyapılı 24 modüllü Odoo & SAP birleşik ERP platformunu 1 dakikada tanıyalım. İstediğiniz an Atla diyebilir veya üst bardaki ? simgesiyle tekrar açabilirsiniz.',
    bodyEn:
      'Let’s take a 1-minute tour of the 24-module Odoo & SAP-inspired ERP engineered in Bursa with Rust and PostgreSQL FORCE RLS. Skip anytime or replay from the ? icon in the top bar.',
  },
  {
    key: 'sidebar',
    selector: '[data-tour="sidebar"]',
    titleTr: 'Kurumsal Modül Menüsü (24 Modül)',
    titleEn: 'Enterprise Module Navigation (24 Modules)',
    bodyTr:
      'Finans, Satış, Stok, Üretim, Kalite, POS, Discuss, Takvim, Pazarlama, B2B e-Ticaret ve İK dahil tüm modüllere buradan ulaşırsınız. Mobilde sol üstteki menü ikonu açılır.',
    bodyEn:
      'Jump between Finance, Sales, Inventory, Manufacturing, Quality, POS, Discuss, Calendar, Marketing, B2B e-Commerce, and HR. On mobile, tap the top-left menu button.',
  },
  {
    key: 'search',
    selector: '[data-tour="search"]',
    titleTr: 'SAP T-Code Hızlı Geçiş (⌘K)',
    titleEn: 'SAP T-Code Quick Command (⌘K)',
    bodyTr:
      'Klavyeden Ctrl+K / ⌘K tuşlayın veya bu butona basın. FI01, MM01, POS01, DIS01, CAL01, ECO01 gibi işlem kodlarıyla saniyeler içinde istediğiniz ekrana geçin.',
    bodyEn:
      'Press Ctrl+K / ⌘K or click this button. Jump instantly using SAP-style T-Codes like FI01, MM01, POS01, DIS01, CAL01, and ECO01.',
  },
  {
    key: 'controls',
    selector: '[data-tour="controls"]',
    titleTr: 'Şirket, Döviz, Dil & Tema',
    titleEn: 'Company, Currency, Language & Theme',
    bodyTr:
      'Çoklu şirket/şube geçişi, anlık TRY/EUR/USD para birimi, TR/EN dil değiştirme, Karanlık/Aydınlık mod ve sistem bildirimleri burada bulunur.',
    bodyEn:
      'Switch companies/branches, currency (TRY/EUR/USD), language (TR/EN), dark/light theme, and view live notifications right here.',
  },
  {
    key: 'kpis',
    selector: '[data-tour="overview-kpis"]',
    titleTr: "Canlı Finans & Operasyon KPI'ları",
    titleEn: 'Live Finance & Operations KPIs',
    bodyTr:
      'Toplam gelir, gider, net kâr/zarar, stok değeri, TCMB döviz kurları ve kritik stok uyarıları tek ekranda gerçek zamanlı güncellenir.',
    bodyEn:
      'Track revenue, expenses, net profit, inventory value, TCMB exchange rates, and low-stock alerts in real time.',
  },
  {
    key: 'odoo',
    selector: '[data-tour="nav-odoo"]',
    titleTr: 'Tam Odoo Ekosistemi',
    titleEn: 'Complete Odoo Ecosystem',
    bodyTr:
      'Discuss sohbet kanalları, Takvim, Pazarlama & Sadakat Kuponları, Anketler, B2B e-Ticaret & Müşteri Portalı, Etkinlik/eLearning ve Odoo Studio ile uçtan uca ekip çalışması.',
    bodyEn:
      'Collaborate across Discuss channels, Calendar, Marketing & Loyalty, Surveys, B2B e-Commerce & Portal, Events/eLearning, and Odoo Studio.',
  },
  {
    key: 'osb',
    selector: '[data-tour="nav-osb"]',
    titleTr: 'Bursa OSB Üretim, Kalite & Servis',
    titleEn: 'Bursa OSB Production, Quality & Service',
    bodyTr:
      'BOSB/DOSAB uyumlu MRP/BOM ürün ağaçları, IATF 16949 CMM kalite kontrol, makine bakım & filo, garanti/RMA onarım ve fason üretim takibi.',
    bodyEn:
      'Manage BOSB/DOSAB MRP & BOM, IATF 16949 CMM quality checks, maintenance & fleet, RMA repairs, and subcontracting.',
  },
  {
    key: 'finish',
    titleTr: 'Hazırsınız! 🚀',
    titleEn: 'You Are Ready! 🚀',
    bodyTr:
      'Tüm demo verileri tarayıcınızda güvenle saklanır ve istediğiniz gibi deneyebilirsiniz. Turu dilediğiniz zaman üst bardaki ? (Ürün Turu) simgesinden tekrar başlatabilirsiniz.',
    bodyEn:
      'All demo data is safely stored in your browser so feel free to explore. Replay this tour anytime via the ? (Product Tour) button in the top bar.',
  },
];

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function ProductTour({
  open,
  onClose,
  onComplete,
}: {
  open: boolean;
  onClose: () => void;
  onComplete: () => void;
}) {
  const { locale } = useRaptor();
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState({ w: 1280, h: 800 });

  const step = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  const isTr = locale === 'tr-TR';
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  useEffect(() => {
    if (open) setStepIndex(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewport({ w: vw, h: vh });

      if (!step.selector) {
        setTargetRect(null);
        return;
      }

      const el = document.querySelector(step.selector) as HTMLElement | null;
      if (!el) {
        setTargetRect(null);
        return;
      }

      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        setTargetRect(null);
        return;
      }

      setTargetRect({
        top: Math.max(4, rect.top - 6),
        left: Math.max(4, rect.left - 6),
        width: Math.min(vw - 8, rect.width + 12),
        height: Math.min(vh - 8, rect.height + 12),
      });
    };

    if (step.selector) {
      const el = document.querySelector(step.selector) as HTMLElement | null;
      if (el && el.getBoundingClientRect().width > 0) {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }

    const timer = window.setTimeout(measure, 80);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        markTourCompleted();
        onClose();
      } else if (e.key === 'ArrowRight') {
        if (isLast) {
          markTourCompleted();
          onComplete();
        } else {
          setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
        }
      } else if (e.key === 'ArrowLeft' && !isFirst) {
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isFirst, isLast, onClose, onComplete]);

  if (!open) return null;

  const handleSkip = () => {
    markTourCompleted();
    onClose();
  };

  const handleNext = () => {
    if (isLast) {
      markTourCompleted();
      onComplete();
    } else {
      setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
    }
  };

  const handleBack = () => {
    setStepIndex((i) => Math.max(0, i - 1));
  };

  const cardWidth = Math.min(400, Math.max(280, viewport.w - 32));
  const estCardHeight = 250;
  let cardStyle: React.CSSProperties;

  if (!targetRect) {
    cardStyle = {
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: cardWidth,
    };
  } else {
    const spaceBelow = viewport.h - (targetRect.top + targetRect.height);
    const spaceRight = viewport.w - (targetRect.left + targetRect.width);
    let top = targetRect.top + targetRect.height + 14;
    let left = targetRect.left;

    if (targetRect.width < 320 && spaceRight > cardWidth + 24) {
      left = targetRect.left + targetRect.width + 14;
      top = Math.min(Math.max(12, targetRect.top), viewport.h - estCardHeight - 12);
    } else if (spaceBelow < estCardHeight + 16 && targetRect.top > estCardHeight + 16) {
      top = targetRect.top - estCardHeight - 14;
    } else if (spaceBelow < estCardHeight + 16) {
      top = Math.max(12, Math.min(viewport.h - estCardHeight - 12, targetRect.top + 20));
    }

    left = Math.max(12, Math.min(viewport.w - cardWidth - 12, left));
    top = Math.max(12, Math.min(viewport.h - estCardHeight - 12, top));
    cardStyle = { top, left, width: cardWidth };
  }

  const progressPct = Math.round(((stepIndex + 1) / TOUR_STEPS.length) * 100);

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label={isTr ? 'Ürün Turu' : 'Product Tour'}>
      {/* Dark backdrop or spotlight cutout */}
      {!targetRect ? (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-[2px]" onClick={handleSkip} />
      ) : (
        <>
          <div className="fixed inset-0" onClick={handleSkip} />
          <div
            className="fixed rounded-2xl border-2 border-[#a3e635] pointer-events-none transition-all duration-200"
            style={{
              top: targetRect.top,
              left: targetRect.left,
              width: targetRect.width,
              height: targetRect.height,
              boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.68), 0 0 24px rgba(163, 230, 53, 0.35)',
            }}
          />
        </>
      )}

      {/* Tour Card */}
      <div
        style={cardStyle}
        className="fixed z-[75] bg-[#111612] text-slate-100 border border-[#2c4d31] rounded-2xl shadow-2xl p-5 space-y-4 transition-all duration-200"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-xl bg-[#1b2f1e] text-[#a3e635] border border-[#2c4d31] shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <span className="text-[11px] font-mono font-bold text-[#a3e635] uppercase tracking-wider">
              {isTr ? `Adım ${stepIndex + 1} / ${TOUR_STEPS.length}` : `Step ${stepIndex + 1} / ${TOUR_STEPS.length}`}
            </span>
          </div>
          <button
            onClick={handleSkip}
            aria-label={isTr ? 'Turu kapat' : 'Close tour'}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-[#1b2f1e] transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="h-1.5 w-full rounded-full bg-[#1c261e] overflow-hidden">
          <div
            className="h-full bg-[#a3e635] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="space-y-1.5">
          <h3 className="text-base font-extrabold tracking-tight text-white">
            {isTr ? step.titleTr : step.titleEn}
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            {isTr ? step.bodyTr : step.bodyEn}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            onClick={handleSkip}
            className="text-xs font-semibold text-slate-400 hover:text-white px-2.5 py-1.5 rounded-lg hover:bg-[#1b2f1e] transition whitespace-nowrap"
          >
            {isTr ? 'Atla' : 'Skip'}
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <Button size="sm" variant="secondary" onClick={handleBack} className="bg-[#162017] text-slate-200 border-[#2c4d31] hover:bg-[#1b2f1e]">
                <ArrowLeft className="w-3.5 h-3.5" />
                {isTr ? 'Geri' : 'Back'}
              </Button>
            )}
            <Button size="sm" variant="lime" onClick={handleNext}>
              {isLast ? (
                <>
                  {isTr ? 'Turu Bitir' : 'Finish'}
                  <Check className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  {isTr ? 'Devam' : 'Next'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
