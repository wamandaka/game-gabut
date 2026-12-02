/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#0D0B09',
          900: '#14110E',
          800: '#1D1915',
          700: '#2A241E',
          600: '#3A322A',
        },
        felt: {
          700: '#17493A',
          600: '#1F5C46',
          500: '#2B7A5C',
          400: '#3E9B75',
        },
        brass: {
          600: '#B57F2E',
          500: '#D9A24B',
          400: '#E8BC6B',
          300: '#F2D499',
        },
        cream: {
          100: '#FBF6EC',
          200: '#F4EDE2',
          300: '#E4D9C6',
          400: '#C9BBA3',
        },
        ember: {
          600: '#A93A2A',
          500: '#C8503C',
          400: '#E06A54',
        },
        slateblue: {
          500: '#4E6C8E',
          400: '#6D8FB3',
        },
      },
      fontFamily: {
        display: ['Fraunces', 'Georgia', 'serif'],
        sans: ['"Instrument Sans"', 'Helvetica Neue', 'sans-serif'],
        mono: ['"Space Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 0 rgba(255,255,255,0.06) inset, 0 18px 40px -22px rgba(0,0,0,0.85)',
        lamp: '0 0 0 1px rgba(217,162,75,0.28), 0 22px 60px -28px rgba(217,162,75,0.5)',
        chip: '0 2px 0 rgba(0,0,0,0.35), 0 8px 18px -8px rgba(0,0,0,0.6)',
      },
      backgroundImage: {
        grain:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.32'/%3E%3C/svg%3E\")",
        felt: 'radial-gradient(ellipse at 50% 0%, rgba(255,255,255,0.08), transparent 60%), linear-gradient(160deg, #1F5C46, #17493A 55%, #123A2D)',
        lamplight:
          'radial-gradient(1200px 520px at 50% -10%, rgba(232,188,107,0.18), transparent 70%)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(14px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'pop-in': {
          '0%': { opacity: '0', transform: 'scale(0.94)' },
          '60%': { transform: 'scale(1.015)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        'die-tumble': {
          '0%': { transform: 'rotate(0deg) scale(1)' },
          '40%': { transform: 'rotate(190deg) scale(1.12)' },
          '100%': { transform: 'rotate(360deg) scale(1)' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
        sway: {
          '0%, 100%': { transform: 'rotate(-1.2deg)' },
          '50%': { transform: 'rotate(1.2deg)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.5s cubic-bezier(0.22,1,0.36,1) both',
        'pop-in': 'pop-in 0.35s cubic-bezier(0.22,1,0.36,1) both',
        'die-tumble': 'die-tumble 0.55s cubic-bezier(0.3,1.2,0.4,1) both',
        'pulse-soft': 'pulse-soft 2.4s ease-in-out infinite',
        sway: 'sway 3.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
