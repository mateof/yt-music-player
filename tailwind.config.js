/** @type {import('tailwindcss').Config} */

// Los colores salen de tokens CSS (src/styles/tokens.css) que ya se adaptan a
// claro/oscuro con light-dark() y al tema elegido. `<alpha-value>` permite los
// modificadores de opacidad de Tailwind (p. ej. `bg-surface/70`).
const token = (name) => `color-mix(in oklab, var(--c-${name}) calc(<alpha-value> * 100%), transparent)`

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: token('bg'),
        surface: token('surface'),
        surface2: token('surface-2'),
        elevated: token('elevated'),
        line: token('line'),
        fg: token('fg'),
        muted: token('muted'),
        subtle: token('subtle'),
        accent: token('accent'),
        'accent-strong': token('accent-strong'),
        'on-accent': token('on-accent'),
        danger: token('danger'),
        success: token('success'),
        warning: token('warning'),
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', 'sans-serif'],
        display: ['"Plus Jakarta Sans Variable"', '"Inter Variable"', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        xl: 'var(--radius-md)',
        '2xl': 'var(--radius-lg)',
        '3xl': 'var(--radius-xl)',
      },
      boxShadow: {
        soft: 'var(--shadow-soft)',
        lift: 'var(--shadow-lift)',
        glow: '0 0 0 1px var(--c-line), 0 12px 40px -12px color-mix(in oklab, var(--c-accent) 45%, transparent)',
      },
      transitionTimingFunction: {
        spring: 'cubic-bezier(.2,.9,.3,1.2)',
        out: 'cubic-bezier(.2,.8,.2,1)',
      },
    },
  },
  plugins: [],
}
