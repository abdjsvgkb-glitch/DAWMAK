/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // DAWMAK Design System
        // brand   = deep navy base (sidebar, primary chrome)
        // accent  = DAWMAK cobalt blue primary actions / links / active states
        // success = emerald positive / health states
        // warning = amber attention (limited accent)
        brand: {
          50: '#eef3fb', 100: '#d9e6f7', 200: '#b3ccef', 300: '#86abdf',
          400: '#4f83c4', 500: '#2f5d99', 600: '#1d4373', 700: '#163554',
          800: '#0f2740', 900: '#0a1b30', 950: '#060f1d',
        },
        accent: {
          50: '#eff4ff', 100: '#dde8ff', 200: '#c2d5ff', 300: '#9bb9ff',
          400: '#7199f4', 500: '#5278e2', 600: '#3159c9', 700: '#2949ad',
          800: '#243c8a', 900: '#1f326f',
        },
        success: {
          50: '#ecfdf5', 100: '#d1fae5', 200: '#a7f3d0', 300: '#6ee7b7',
          400: '#34d399', 500: '#10b981', 600: '#059669', 700: '#047857',
          800: '#065f46', 900: '#064e3b',
        },
      },
      fontFamily: {
        sans: ['IBM Plex Sans Arabic', 'Cairo', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        'xl2': '1rem',
      },
      boxShadow: {
        soft: '0 1px 2px 0 rgb(16 41 92 / 0.06), 0 1px 6px -1px rgb(16 41 92 / 0.06)',
        card: '0 1px 3px 0 rgb(16 41 92 / 0.08), 0 1px 2px -1px rgb(16 41 92 / 0.05)',
        elevated: '0 10px 30px -6px rgb(16 41 92 / 0.15)',
      },
    },
  },
  plugins: [],
}
