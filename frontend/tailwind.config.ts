import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cream: '#FAF8F5',
        parchment: '#F3EFE8',
        espresso: '#1E1B18',
        cocoa: '#5C5248',
        caramel: '#C87D32',
        pistachio: {
          50: '#F1F7F1',
          100: '#DCECDC',
          600: '#3D7A47',
          700: '#2E6137',
          800: '#234B2A',
        },
        amberwarm: {
          50: '#FEF7E6',
          100: '#FDEAC0',
          600: '#B86B11',
          700: '#92510A',
        },
        berry: {
          50: '#FDF0F2',
          100: '#FADCE1',
          600: '#B3354A',
          700: '#8E2537',
        },
      },
      fontFamily: {
        display: ['"Fraunces"', 'Georgia', 'serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        parlor: '0 2px 12px -2px rgba(30, 27, 24, 0.06), 0 1px 3px 0 rgba(30, 27, 24, 0.04)',
      },
    },
  },
  plugins: [],
} satisfies Config
