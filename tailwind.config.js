/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        tc: {
          primary: '#00C86B',
          'primary-dark': '#0E9F6E',
          dark: '#0A192F',
          warning: '#FFA000',
          muted: '#5A6B7C',
          bg: '#0F172A',
          card: '#1E293B',
        },
      },
    },
  },
  plugins: [],
};
