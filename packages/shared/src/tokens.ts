/**
 * RAPTOR ERP — Signature Design Tokens
 * Sourced from Raptor Download Manager brand identity + Linear/Vercel/Stripe enterprise polish.
 */
export const RAPTOR_TOKENS = {
  colors: {
    // Signature Dark Forest Sidebar
    sidebarBg: '#111612',
    sidebarBorder: '#1c261e',
    sidebarActive: '#1b2f1e',
    sidebarHover: '#162017',
    // Primary Brand Action
    primary: '#1b4327',
    primaryHover: '#163720',
    primarySoft: '#225431',
    // Raptor Neon Accents
    accentLime: '#a3e635',
    accentEmerald: '#4ade80',
    accentLive: '#22c55e',
    accentAmber: '#facc15',
    // Light Canvas (Default)
    lightBg: '#f8fafc',
    lightSurface: '#ffffff',
    lightBorder: '#e2e8f0',
    lightText: '#0f172a',
    lightMuted: '#64748b',
    // Dark Canvas (Toggle)
    darkBg: '#0b0f0c',
    darkSurface: '#131a15',
    darkBorder: '#1f2b22',
    darkText: '#f1f5f9',
    darkMuted: '#94a3b8',
  },
  radius: {
    sm: '0.5rem',
    md: '0.75rem',
    lg: '1rem',
  },
} as const;

export type ThemeMode = 'light' | 'dark';
export type SupportedLocale = 'tr-TR' | 'en-US';
export type SupportedCurrency = 'TRY' | 'EUR' | 'USD';
