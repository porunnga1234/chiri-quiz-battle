/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#F7F5F0',
        grid: '#E5E0D5',
        cardline: '#D6D0C4',
        ink: '#1C1F1D',
        sub: '#5C635E',
        primary: '#1B4332',
        primaryhover: '#2D6A4F',
        accent: '#D62828',
        correct: '#2A9D8F',
        wrong: '#E76F51',
      },
      fontFamily: {
        sans: ['"Noto Sans JP"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      borderRadius: {
        card: '6px',
      },
    },
  },
  plugins: [],
};
