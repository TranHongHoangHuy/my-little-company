/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'system-ui', 'sans-serif'],
      },
      colors: {
        income: '#16A34A',
        expense: '#F43F5E',
        transfer: '#2563EB',
        coin: '#F59E0B',
        room: {
          reception: '#DBEAFE',
          accounting: '#FEF3C7',
          treasury: '#FFEDD5',
          vault: '#DCFCE7',
        },
      },
    },
  },
  plugins: [],
};
