import { join } from 'path'
import { existsSync } from 'fs'
import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { createServer } from 'http'
import { WebSocketServer } from 'ws'
import { rateLimit } from 'express-rate-limit'
import { authenticate } from './middleware/auth.js'
import { setBroadcast } from './events/broadcast.js'

import authRoutes     from './routes/auth.js'
import repoRoutes     from './routes/repos.js'
import pushRoutes     from './routes/push.js'
import pullRoutes     from './routes/pull.js'
import logRoutes      from './routes/log.js'
import diffRoutes     from './routes/diff.js'
import chatRoutes     from './routes/chat.js'
import chatsRoutes    from './routes/chats.js'
import mergeRoutes    from './routes/merge.js'
import settingsRoutes from './routes/settings.js'
import emailRoutes    from './routes/email.js'
import exportRoutes   from './routes/export.js'
import vaultRoutes    from './routes/vault.js'
import apiKeyRoutes   from './routes/apikeys.js'
import adminRoutes    from './routes/admin.js'
import importRoutes   from './routes/import.js'
import previewRoutes  from './routes/preview.js'
import searchRoutes   from './routes/search.js'
import notesRoutes    from './routes/notes.js'

const app = express()
const httpServer = createServer(app)

app.use(helmet({ contentSecurityPolicy: false }))
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : true,
  credentials: true
}))
app.use(express.json({ limit: '100mb' }))
app.use(express.urlencoded({ limit: '100mb', extended: true }))
app.use(rateLimit({ windowMs: 60000, max: 500 }))

app.use('/api/auth',     authRoutes)
app.use('/api/chat',     authenticate, chatRoutes)
app.use('/api/chats',    authenticate, chatsRoutes)
app.use('/api/merge',    authenticate, mergeRoutes)
app.use('/api/settings', authenticate, settingsRoutes)
app.use('/api/email',    authenticate, emailRoutes)
app.use('/api/export',   authenticate, exportRoutes)
app.use('/api/repos',    authenticate, repoRoutes)
app.use('/api/push',     authenticate, pushRoutes)
app.use('/api/pull',     authenticate, pullRoutes)
app.use('/api/log',      authenticate, logRoutes)
app.use('/api/diff',     authenticate, diffRoutes)
app.use('/api/vault',    authenticate, vaultRoutes)
app.use('/api/keys',     authenticate, apiKeyRoutes)
app.use('/api/admin',    authenticate, adminRoutes)
app.use('/api/import',   authenticate, importRoutes)
app.use('/api/preview',  authenticate, previewRoutes)
app.use('/api/search',   authenticate, searchRoutes)
app.use('/api/notes',    authenticate, notesRoutes)

// Serve built preview files directly
app.use('/preview-files', express.static(join(process.env.STORAGE_PATH||'./storage','previews')))

// Serve React/Next.js preview builds - entire dist folder served at /previews/:repo/
// This is the correct way - static files keep their relative paths
app.use('/previews/:repo', (req, res, next) => {
  const repo = req.params.repo
  const distPath = join(process.env.STORAGE_PATH || './storage', 'previews', repo, 'dist')
  if (!existsSync(distPath)) {
    return res.status(404).send('<h2>Not built yet. Go to Vault → ⚛️ React tab → Build Preview.</h2>')
  }
  express.static(distPath)(req, res, next)
})

app.get('/health', (req, res) => res.json({ ok: true, version: '2.0.0' }))
app.use(express.static('../client/public'))

// WebSocket
const wss = new WebSocketServer({ server: httpServer })
const clients = new Set()

wss.on('connection', ws => {
  clients.add(ws)
  ws.on('close', () => clients.delete(ws))
  ws.on('error', () => clients.delete(ws))
})

setBroadcast((event, data) => {
  const msg = JSON.stringify({ event, data, ts: Date.now() })
  clients.forEach(ws => {
    try { if (ws.readyState === 1) ws.send(msg) } catch(e) {}
  })
})

const PORT = process.env.PORT || 4001

import('./db/index.js').then(({ query }) => {
  return query('SELECT 1')
}).then(() => {
  console.log('✅ PostgreSQL connected')
  httpServer.listen(PORT, () => {
    console.log(`🔒 POM Vault → http://localhost:${PORT}`)
  })
}).catch(err => {
  console.error('❌ DB connection failed:', err.message)
  process.exit(1)
})
