/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        saka: {
          primary: '#00A1FF',
          primaryHover: '#008EE6',
          secondary: '#8965E5',
          odoo: '#714B67',
          canvas: '#F8FAFD',
          dark: '#111C2D',
          darkCard: '#1A2537',
          body: '#5A6A85',
          border: '#E0E6EB',
          muted: '#EFF4FA',
          success: '#00CEB6',
          warning: '#FFB900',
          danger: '#FF6692'
        }
      },
      boxShadow: {
        materialm: '0px 1px 4px 0px rgba(133, 146, 173, 0.2)',
        materialmLg: '0px 12px 24px -4px rgba(145, 158, 171, 0.16), 0px 0px 2px 0px rgba(145, 158, 171, 0.3)'
      },
      fontFamily: {
        sans: ['Inter', 'Manrope', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace']
      }
    }
  },
  plugins: []
}
