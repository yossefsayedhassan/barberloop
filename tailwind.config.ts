import type { Config } from 'tailwindcss';

// BarberLoop design tokens — "barber's chair": ink, bone, copper.
export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#14130F', 900: '#0C0B09', 800: '#1D1B17', 700: '#2A2722', 500: '#5B564D', 300: '#A39D91' },
        bone: { DEFAULT: '#F5F0E6', 100: '#FBF8F2', 200: '#ECE5D6', 300: '#DED4C0' },
        copper: { DEFAULT: '#C8743A', 600: '#AE5F2A', 300: '#E3A877', 100: '#F6E3D2' },
        mint: { DEFAULT: '#2F8F6B', 100: '#DDF1E8' },
        rose: { DEFAULT: '#C2413A', 100: '#F8DEDC' },
      },
      fontFamily: {
        sans: ['var(--font-plex-arabic)', 'system-ui', 'sans-serif'],
        display: ['var(--font-fraunces)', 'var(--font-plex-arabic)', 'serif'],
      },
      borderRadius: { xl2: '1.25rem' },
      boxShadow: {
        card: '0 1px 0 rgba(20,19,15,.04), 0 8px 24px -12px rgba(20,19,15,.18)',
        lift: '0 18px 40px -18px rgba(20,19,15,.45)',
      },
      keyframes: {
        pop: { '0%': { transform: 'scale(.6)', opacity: '0' }, '60%': { transform: 'scale(1.08)' }, '100%': { transform: 'scale(1)', opacity: '1' } },
        sweep: { '0%': { transform: 'translateY(-100%)' }, '100%': { transform: 'translateY(100%)' } },
        rise: { '0%': { transform: 'translateY(8px)', opacity: '0' }, '100%': { transform: 'none', opacity: '1' } },
      },
      animation: { pop: 'pop .45s cubic-bezier(.2,.9,.3,1.2) both', sweep: 'sweep 2.2s ease-in-out infinite alternate', rise: 'rise .35s ease-out both' },
    },
  },
  plugins: [],
} satisfies Config;
