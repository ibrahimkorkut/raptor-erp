import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        raptor: {
          sidebar: '#111612',
          sidebarBorder: '#1c261e',
          sidebarActive: '#1b2f1e',
          sidebarHover: '#162017',
          primary: '#1b4327',
          primaryHover: '#163720',
          lime: '#a3e635',
          emerald: '#4ade80',
          live: '#22c55e',
          darkBg: '#0b0f0c',
          darkSurface: '#131a15',
          darkBorder: '#1f2b22',
        },
      },
      fontFamily: {
        sans: ['var(--font-jakarta)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-jetbrains)', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
