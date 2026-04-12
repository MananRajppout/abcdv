import { Router } from 'express'
import https from 'https'
import http from 'http'
import { query } from '../db/index.js'

const router = Router()

// ── AI ROUTING ────────────────────────────────────────────────────────
// POM AI Hub (Rule 18): Qwen2.5-VL-7B local → Claude fallback
// Hub URL: AI_HUB_URL (default http://localhost:5000)
// Mode: AI_HUB_MODE = 'local' | 'claude' | 'hybrid' (default)

async function callAI(messages, system) {
  const mode    = process.env.AI_HUB_MODE || 'hybrid'
  const hubUrl  = process.env.AI_HUB_URL  || 'http://localhost:5000'
  const apiKey  = process.env.ANTHROPIC_API_KEY

  // ── LOCAL (Qwen via OpenAI-compatible API) ──────────────────────────
  if (mode === 'local') {
    return callLocal(hubUrl, messages, system)
  }

  // ── CLAUDE DIRECT ───────────────────────────────────────────────────
  if (mode === 'claude') {
    if (!apiKey) throw new Error('ANTHROPIC_API_KEY not set in .env')
    return callClaude(apiKey, messages, system)
  }

  // ── HYBRID (default): try local first, fallback to Claude ───────────
  try {
    const result = await callLocal(hubUrl, messages, system)
    return { ...result, source: 'local-qwen' }
  } catch(e) {
    if (!apiKey) throw new Error('Local AI Hub unreachable and no ANTHROPIC_API_KEY fallback set')
    console.log('[AI] Local failed, falling back to Claude:', e.message)
    const result = await callClaude(apiKey, messages, system)
    return { ...result, source: 'claude-fallback' }
  }
}

// Call local Qwen via OpenAI-compatible API
function callLocal(baseUrl, messages, system) {
  return new Promise((resolve, reject) => {
    const url = new URL('/v1/chat/completions', baseUrl)
    const body = JSON.stringify({
      model: process.env.LOCAL_MODEL || 'qwen2.5-vl-7b',
      messages: system
        ? [{ role: 'system', content: system }, ...messages]
        : messages,
      max_tokens: 4096,
      temperature: 0.7
    })

    const isHttps = url.protocol === 'https:'
    const lib = isHttps ? https : http
    const opts = {
      hostname: url.hostname,
      port: url.port || (isHttps ? 443 : 80),
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'Authorization': 'Bearer ' + (process.env.LOCAL_API_KEY || 'sk-local')
      }
    }

    const req = lib.request(opts, res => {
      let data = ''
      res.on('data', chunk => data += chunk)
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data)
          if (parsed.error) return reject(new Error(parsed.error.message || parsed.error))
          const text = parsed.choices?.[0]?.message?.content
          if (!text) return reject(new Error('Empty response from local AI'))
          resolve({ text, model: parsed.model || 'qwen-local', source: 'local-qwen' })
        } catch(e) { reject(new Error('Invalid response from local AI')) }
      })
    })
    req.setTimeout(30000, () => { req.destroy(); reject(new Error('Local AI timeout')) })
    req.on('error', reject)
    req.write(body)
    req.end()
  })
}

// Call Claude via Anthropic API
function callClaude(apiKey, messages, system) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
      max_tokens: 4096,
      system: system || 'You are connected to POM Vault — a private code vault and program management system for the POM Ecosystem. Be direct and thorough.',
      messages
    })

    const opts = {
      hostname: 'api.anthropic.com',
      path: '/v1/messages',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Length': Buffer.byteLength(body)
      }
    }

    const req = https.request(opts, res => {
      let data = ''
      res.on('data', chunk => data += chunk)
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data)
          if (parsed.error) return reject(new Error(parsed.error.message))
          resolve({ text: parsed.content[0].text, model: parsed.model, source: 'claude' })
        } catch(e) { reject(new Error('Invalid response from Claude')) }
      })
    })
    req.on('error', reject)
    req.write(body)
    req.end()
  })
}

// ── ROUTES ─────────────────────────────────────────────────────────────

// POST /api/chat — floating panel (no persistence)
router.post('/', async (req, res) => {
  try {
    const { messages, system } = req.body
    if (!messages?.length) return res.status(400).json({ error: 'messages required' })
    const result = await callAI(messages, system)
    res.json({ reply: result.text, model: result.model, source: result.source })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// POST /api/chat/send/:chatId — live chat in a saved session
router.post('/send/:chatId', async (req, res) => {
  try {
    const { content, system } = req.body
    if (!content?.trim()) return res.status(400).json({ error: 'content required' })

    // Get full history for context
    const chatRow = await query('SELECT * FROM chats WHERE id=$1', [req.params.chatId])
    if (!chatRow.rows.length) return res.status(404).json({ error: 'Chat not found' })

    const history = await query(
      'SELECT role, content FROM chat_messages WHERE chat_id=$1 ORDER BY created_at ASC',
      [req.params.chatId]
    )

    const messages = history.rows.map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content
    }))
    messages.push({ role: 'user', content: content.trim() })

    // Save user message
    await query(
      'INSERT INTO chat_messages (chat_id, role, content, source) VALUES ($1,$2,$3,$4)',
      [req.params.chatId, 'user', content.trim(), 'vault']
    )

    // Call AI Hub
    const result = await callAI(messages, system)

    // Save AI response
    await query(
      'INSERT INTO chat_messages (chat_id, role, content, model, source) VALUES ($1,$2,$3,$4,$5)',
      [req.params.chatId, 'assistant', result.text, result.model || null, result.source || 'ai']
    )

    await query('UPDATE chats SET updated_at=NOW() WHERE id=$1', [req.params.chatId])

    res.json({ reply: result.text, model: result.model, source: result.source })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// POST /api/chat/new — create new chat and send first message
router.post('/new', async (req, res) => {
  try {
    const { content, title, repo, system } = req.body
    if (!content?.trim()) return res.status(400).json({ error: 'content required' })

    const chatTitle = title || content.trim().slice(0, 60) + (content.length > 60 ? '...' : '')
    const chatRow = await query(
      'INSERT INTO chats (title, repo, source) VALUES ($1,$2,$3) RETURNING *',
      [chatTitle, repo || null, 'vault']
    )
    const chatId = chatRow.rows[0].id

    // Save user message
    await query(
      'INSERT INTO chat_messages (chat_id, role, content, source) VALUES ($1,$2,$3,$4)',
      [chatId, 'user', content.trim(), 'vault']
    )

    // Call AI Hub
    const result = await callAI([{ role: 'user', content: content.trim() }], system)

    // Save response
    await query(
      'INSERT INTO chat_messages (chat_id, role, content, model, source) VALUES ($1,$2,$3,$4,$5)',
      [chatId, 'assistant', result.text, result.model || null, result.source || 'ai']
    )

    await query('UPDATE chats SET updated_at=NOW() WHERE id=$1', [chatId])

    res.status(201).json({ chat_id: chatId, reply: result.text, model: result.model, source: result.source })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// POST /api/chat/mirror-json — import Claude.ai JSON export
router.post('/mirror-json', async (req, res) => {
  try {
    const { json_data, repo } = req.body
    if (!json_data) return res.status(400).json({ error: 'json_data required' })

    let parsed
    try { parsed = JSON.parse(json_data) } catch(e) {
      return res.status(400).json({ error: 'Invalid JSON — paste the full file content' })
    }

    const conversations = Array.isArray(parsed) ? parsed : [parsed]
    let imported = 0, skipped = 0

    for (const conv of conversations) {
      try {
        const title = conv.name || conv.title || 'Imported Chat'
        const chatRow = await query(
          'INSERT INTO chats (title, repo, source, created_at, updated_at) VALUES ($1,$2,$3,$4,$5) RETURNING *',
          [title.slice(0,200), repo||null, 'claude',
           conv.created_at || new Date(), conv.updated_at || new Date()]
        )
        const chatId = chatRow.rows[0].id

        const msgs = conv.chat_messages || conv.messages || []
        for (const msg of msgs) {
          const role = (msg.sender==='human' || msg.role==='user') ? 'user' : 'assistant'
          const content = msg.text || msg.content || ''
          if (!content) continue
          await query(
            'INSERT INTO chat_messages (chat_id, role, content, source, created_at) VALUES ($1,$2,$3,$4,$5)',
            [chatId, role, content, role==='user'?'vault':'claude', msg.created_at||new Date()]
          )
        }
        imported++
      } catch(e) { skipped++ }
    }

    res.json({ imported, skipped, total: conversations.length })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

export default router
