'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { X } from 'lucide-react';

const cn = (...inputs: Parameters<typeof clsx>) => twMerge(clsx(inputs));

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'lime';
  size?: 'sm' | 'md';
}) {
  const styles = {
    primary: 'bg-[#1b4327] hover:bg-[#163720] text-white border border-transparent shadow-sm',
    secondary: 'bg-white dark:bg-[#131a15] hover:bg-slate-50 dark:hover:bg-[#1b241d] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-[#1f2b22]',
    ghost: 'hover:bg-slate-100 dark:hover:bg-[#1a241d] text-slate-600 dark:text-slate-300 border border-transparent',
    danger: 'bg-red-600 hover:bg-red-700 text-white border border-transparent',
    lime: 'bg-[#a3e635] hover:bg-[#93d625] text-[#0f1710] font-bold border border-transparent',
  }[variant];
  const sz = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs';
  return (
    <button
      {...props}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 font-semibold rounded-xl transition active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap',
        styles,
        sz,
        className
      )}
    >
      {children}
    </button>
  );
}

export function Card({
  children,
  className,
  id,
}: {
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <div
      id={id}
      className={cn(
        'bg-white dark:bg-[#131a15] border border-slate-200/80 dark:border-[#1f2b22] rounded-2xl shadow-sm',
        className
      )}
    >
      {children}
    </div>
  );
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode;
  tone?: 'green' | 'lime' | 'amber' | 'red' | 'blue' | 'neutral';
}) {
  const cls = {
    green: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
    lime: 'bg-lime-50 text-lime-800 border-lime-200 dark:bg-[#1e2d12] dark:text-[#a3e635] dark:border-[#365314]',
    amber: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
    red: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800/70',
    blue: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
    neutral: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-[#1a241d] dark:text-slate-300 dark:border-[#263529]',
  }[tone];
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap', cls)}>
      {children}
    </span>
  );
}

export function statusTone(status: string): 'green' | 'amber' | 'red' | 'blue' | 'neutral' | 'lime' {
  const s = status.toUpperCase();
  if (['PAID', 'COMPLETED', 'APPROVED', 'ACTIVE', 'WON', 'DELIVERED', 'RECEIVED', 'POSTED'].includes(s)) return 'green';
  if (['CONFIRMED', 'IN_PROGRESS', 'PROPOSAL', 'NEGOTIATION', 'QUALIFIED', 'QC'].includes(s)) return 'blue';
  if (['PENDING', 'DRAFT', 'PARTIAL', 'PLANNED', 'NEW', 'TRIAL', 'ON_LEAVE'].includes(s)) return 'amber';
  if (['REJECTED', 'CANCELED', 'LOST', 'TERMINATED'].includes(s)) return 'red';
  return 'neutral';
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        'w-full bg-white dark:bg-[#0e140f] border border-slate-200 dark:border-[#253328] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#1b4327] dark:focus:border-[#a3e635] focus:ring-1 focus:ring-[#1b4327] dark:focus:ring-[#a3e635] transition',
        className
      )}
    />
  );
}

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn(
        'w-full bg-white dark:bg-[#0e140f] border border-slate-200 dark:border-[#253328] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#1b4327] dark:focus:border-[#a3e635] transition',
        className
      )}
    >
      {children}
    </select>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-2 sm:p-4">
      <div className="w-full max-w-lg bg-white dark:bg-[#131a15] border border-slate-200 dark:border-[#243227] rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-[#1f2b22]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1d2820] text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 sm:p-5 max-h-[82vh] overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function Tabs({
  items,
  active,
  onChange,
}: {
  items: { key: string; label: string }[];
  active: string;
  onChange: (key: string) => void;
}) {
  return (
    <div className="flex items-center gap-1 p-1 bg-slate-100/80 dark:bg-[#111612] border border-slate-200/70 dark:border-[#1f2b22] rounded-xl w-fit max-w-full overflow-x-auto flex-nowrap">
      {items.map((item) => (
        <button
          key={item.key}
          onClick={() => onChange(item.key)}
          className={cn(
            'px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0',
            active === item.key
              ? 'bg-white dark:bg-[#1b2f1e] text-[#1b4327] dark:text-[#a3e635] shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white break-words">{title}</h1>
        {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap no-print">{actions}</div>}
    </div>
  );
}
