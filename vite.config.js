import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { processSendEmail } from './api/send-email.js'

function localEmailApiPlugin(env) {
  return {
    name: 'local-email-api',
    configureServer(server) {
      server.middlewares.use('/api/send-email', async (req, res) => {
        res.setHeader('Content-Type', 'application/json')
        if (req.method === 'OPTIONS') {
          res.statusCode = 200
          res.end()
          return
        }
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end(JSON.stringify({ sent: false, error: 'Method not allowed. Use POST.' }))
          return
        }

        try {
          const chunks = []
          for await (const chunk of req) chunks.push(chunk)
          const raw = Buffer.concat(chunks).toString('utf8')
          const body = raw ? JSON.parse(raw) : {}
          const result = await processSendEmail(body, { ...process.env, ...env })
          res.statusCode = result.status
          res.end(JSON.stringify(result.payload))
        } catch (err) {
          res.statusCode = 400
          res.end(JSON.stringify({ sent: false, error: err?.message || 'Invalid JSON body.' }))
        }
      })
    }
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [react(), localEmailApiPlugin(env)],
    server: {
      port: 3000,
      proxy: {
        '/anthropic': {
          target: 'https://api.anthropic.com',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/anthropic/, ''),
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.removeHeader('origin')
              proxyReq.removeHeader('referer')
            })
          }
        }
      }
    },
    build: {
      outDir: 'dist',
      sourcemap: true
    }
  }
})
