/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#101e2d',
        muted: '#6d7b89',
        line: '#e5ebee',
        canvas: '#f5f8f7',
        mint: '#d9f7e8',
        forest: '#176b4a',
        lime: '#b7ed67',
        coral: '#f47762',
      },
      boxShadow: {
        card: '0 12px 36px rgba(16, 30, 45, 0.06)',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
