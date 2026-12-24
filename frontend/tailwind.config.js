/** @type {import('tailwindcss').Config} */
// The published scale (src/styles/ag-tokens.css). A step that upstream markup uses and the scale does not have goes to
// its neighbour, so `p-2.5` and `gap-5` cannot leave the scale. Widths and heights keep Tailwind's own steps.
const step = { 0: '0px', px: '1px', 0.5: '01', 1: '02', 1.5: '03', 2: '03', 2.5: '03', 3: '04', 3.5: '04', 4: '05', 5: '05', 6: '06', 7: '06', 8: '07', 9: '08', 10: '08', 11: '09', 12: '09', 14: '10', 16: '10', 20: '11', 24: '12', 40: '13' }
const space = Object.fromEntries(Object.entries(step).map(([name, value]) => [name, value.endsWith('px') ? value : `var(--ag-space-${value})`]))
const type = role => [`var(--ag-type-${role})`, { lineHeight: `var(--ag-lead-${role})` }]
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    padding: space,
    // 64 is the index: the page stands beside it (components/layout/AppLayout.vue).
    margin: { auto: 'auto', ...space, 64: '16rem' },
    gap: space,
    space,
    fontSize: { xs: type('caption'), sm: type('body'), base: type('body'), lg: type('title'), xl: type('title'), '2xl': type('heading'), '3xl': type('figure'), '4xl': type('hero'), '5xl': type('display'), '6xl': type('display') },
    // Two weights: 400 reads, 600 names (Carbon productive type).
    fontWeight: { thin: '400', extralight: '400', light: '400', normal: '400', medium: '400', semibold: '600', bold: '600', extrabold: '600', black: '600' },
    extend: {
      colors: {
        // A.G. primary controls: monochrome in either theme.
        primary: Object.fromEntries([50,100,200,300,400,500,600,700,800,900,950].map(n => [n, n < 500 ? 'rgb(var(--ag-paper-rgb) / <alpha-value>)' : 'rgb(var(--ag-ink-rgb) / <alpha-value>)'])),
        // 辅助色 - 深蓝灰
        accent: {
          50: '#f8fafc',
          100: '#f1f5f9',
          200: '#e2e8f0',
          300: '#cbd5e1',
          400: '#94a3b8',
          500: '#64748b',
          600: '#475569',
          700: '#334155',
          800: '#1e293b',
          900: '#0f172a',
          950: '#020617'
        },
        // 深色模式背景
        dark: {
          50: '#f8fafc',
          100: '#f1f5f9',
          200: '#e2e8f0',
          300: '#cbd5e1',
          400: '#94a3b8',
          500: '#64748b',
          600: '#475569',
          700: '#334155',
          800: '#1e293b',
          900: '#0f172a',
          950: '#020617'
        }
      },
      fontFamily: {
        // One family everywhere, monospace (owner, 6 December 2026: a hacker industry-standard font): JetBrains Mono.
        sans: ['JetBrains Mono', 'Noto Sans SC Variable', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', 'ui-monospace', 'SF Mono', 'Menlo', 'Consolas', 'monospace'],
        mono: ['JetBrains Mono', 'Noto Sans SC Variable', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', 'ui-monospace', 'SF Mono', 'Menlo', 'Consolas', 'monospace']
      },
      boxShadow: {
        glass: '0 8px 32px rgba(0, 0, 0, 0.08)',
        'glass-sm': '0 4px 16px rgba(0, 0, 0, 0.06)',
        glow: '0 0 20px rgba(20, 184, 166, 0.25)',
        'glow-lg': '0 0 40px rgba(20, 184, 166, 0.35)',
        card: '0 1px 3px rgba(0, 0, 0, 0.04), 0 1px 2px rgba(0, 0, 0, 0.06)',
        'card-hover': '0 10px 40px rgba(0, 0, 0, 0.08)',
        'inner-glow': 'inset 0 1px 0 rgba(255, 255, 255, 0.1)'
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'gradient-primary': 'none',
        'gradient-dark': 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
        'gradient-glass':
          'linear-gradient(135deg, rgba(255,255,255,0.1) 0%, rgba(255,255,255,0.05) 100%)',
        'mesh-gradient':
          'radial-gradient(at 40% 20%, rgba(20, 184, 166, 0.12) 0px, transparent 50%), radial-gradient(at 80% 0%, rgba(6, 182, 212, 0.08) 0px, transparent 50%), radial-gradient(at 0% 50%, rgba(20, 184, 166, 0.08) 0px, transparent 50%)'
      },
      animation: {
        'fade-in': 'fadeIn 0.3s ease-out',
        'slide-up': 'slideUp 0.3s ease-out',
        'slide-down': 'slideDown 0.3s ease-out',
        'slide-in-right': 'slideInRight 0.3s ease-out',
        'scale-in': 'scaleIn 0.2s ease-out',
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        shimmer: 'shimmer 2s linear infinite',
        glow: 'glow 2s ease-in-out infinite alternate'
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' }
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        },
        slideDown: {
          '0%': { opacity: '0', transform: 'translateY(-10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        },
        slideInRight: {
          '0%': { opacity: '0', transform: 'translateX(20px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' }
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.95)' },
          '100%': { opacity: '1', transform: 'scale(1)' }
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' }
        },
        glow: {
          '0%': { boxShadow: '0 0 20px rgba(20, 184, 166, 0.25)' },
          '100%': { boxShadow: '0 0 30px rgba(20, 184, 166, 0.4)' }
        }
      },
      backdropBlur: {
        xs: '2px'
      },
      borderRadius: { none: '0px', sm: '0px', DEFAULT: '0px', md: '0px', lg: '0px', xl: '0px', '2xl': '0px', '3xl': '0px', '4xl': '0px', full: '0px' }
    }
  },
  plugins: []
}
