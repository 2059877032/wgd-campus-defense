import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  base: process.env.GITHUB_ACTIONS ? '/wgd-campus-defense/' : '/',
  plugins: [react()],
  server: {
    allowedHosts: true,
  },
})
