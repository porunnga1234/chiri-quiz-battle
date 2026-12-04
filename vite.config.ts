import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // GitHub Pages (https://porunnga1234.github.io/chiri-quiz-battle/) 用のベースパス
  base: '/chiri-quiz-battle/',
})
