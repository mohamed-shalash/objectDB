import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const proxyFor = (target: string, prefix: string) => ({
  target,
  changeOrigin: true,
  secure: false,
  rewrite: (path: string) => path.replace(new RegExp(`^${prefix}`), '') || '/',
})

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const s3Target = env.S3_TARGET || 'http://localhost:8080'
  const adminTarget = env.ADMIN_TARGET || 'http://localhost:8081'

  const proxy = {
    '/s3': proxyFor(s3Target, '/s3'),
    '/admin': proxyFor(adminTarget, '/admin'),
  }

  return {
    plugins: [react()],
    server: {
      port: 5173,
      host: true,
      proxy,
    },
    preview: {
      port: 4173,
      host: true,
      proxy,
    },
  }
})
