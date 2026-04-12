import { Router } from 'express'
import { query, getOne, getMany } from '../db/index.js'

const router = Router()

// ── PARSERS ───────────────────────────────────────────────────────────

function parseClaudeExport(raw) {
  // Claude exports conversations.json as array of conversations
  const convs = Array.isArray(raw) ? raw : [raw]
  const results = []

  for (const conv of convs) {
    try {
      const messages = []
      const chatMsgs = conv.chat_messages || conv.messages || []

      for (const msg of chatMsgs) {
        // Extract text content
        let content = ''
        if (typeof msg.text === 'string') {
          content = msg.text
        } else if (typeof msg.content === 'string') {
          content = msg.content
        } else if (Array.isArray(msg.content)) {
          content = msg.content.map(c => typeof c === 'string' ? c : c.text || '').join('\n')
        }

        // Extract attachments/files
        const attachments = []
        if (msg.attachments?.length) {
          msg.attachments.forEach(a => {
            attachments.push({
              filename: a.file_name || a.filename || 'attachment',
              type: a.file_type || a.content_type || 'file',
              size: a.file_size || a.size || 0,
              content: a.extracted_content || a.content || null
            })
          })
        }
        if (msg.files?.length) {
          msg.files.forEach(f => {
            attachments.push({
              filename: f.file_name || f.name || 'file',
              type: f.file_type || 'file',
              size: f.file_size || 0,
              content: null
            })
          })
        }

        messages.push({
          role: msg.sender === 'human' ? 'user' : 'assistant',
          content: content.trim(),
          created_at: msg.created_at || new Date().toISOString(),
          attachments,
          source: msg.sender === 'human' ? 'user' : 'claude'
        })
      }

      results.push({
        title: conv.name || conv.title || 'Claude Chat',
        source: 'claude',
        created_at: conv.created_at || new Date().toISOString(),
        updated_at: conv.updated_at || new Date().toISOString(),
        external_id: conv.uuid || conv.id || null,
        messages: messages.filter(m => m.content.trim())
      })
    } catch(e) { continue }
  }

  return results
}

function parseChatGPTExport(raw) {
  const convs = Array.isArray(raw) ? raw : [raw]
  const results = []

  for (const conv of convs) {
    try {
      const messages = []

      // ChatGPT uses a tree mapping - traverse from root to leaves
      const mapping = conv.mapping || {}

      // Find root nodes (no parent or parent not in mapping)
      const allIds = new Set(Object.keys(mapping))

      // Build ordered list by traversing the tree
      const visited = new Set()
      function traverse(nodeId) {
        if (!nodeId || visited.has(nodeId)) return
        visited.add(nodeId)
        const node = mapping[nodeId]
        if (!node) return

        const msg = node.message
        if (msg && msg.content) {
          let content = ''
          const ct = msg.content.content_type
          if (ct === 'text' || ct === 'code') {
            const parts = msg.content.parts || []
            content = parts.map(p => typeof p === 'string' ? p : (p?.text || '')).join('')
          } else if (ct === 'multimodal_text') {
            const parts = msg.content.parts || []
            content = parts.map(p => typeof p === 'string' ? p : (p?.text || '')).join('')
          } else if (ct === 'tether_browsing_display') {
            content = '[Web browsing result]'
          } else if (ct === 'execution_output') {
            content = msg.content.text || ''
          }

          const role = msg.author?.role
          if (content.trim() && (role === 'user' || role === 'assistant')) {
            const ts = msg.create_time
              ? new Date(msg.create_time * 1000).toISOString()
              : new Date().toISOString()
            messages.push({
              role: role,
              content: content.trim(),
              created_at: ts,
              attachments: [],
              source: role === 'user' ? 'user' : 'chatgpt'
            })
          }
        }

        // Visit children in order
        const children = node.children || []
        children.forEach(childId => traverse(childId))
      }

      // Find root: node whose parent is null or not in mapping
      const roots = Object.values(mapping).filter(n => !n.parent || !allIds.has(n.parent))
      roots.forEach(r => traverse(r.id))

      const ct = conv.create_time
        ? new Date(conv.create_time * 1000).toISOString()
        : new Date().toISOString()
      const ut = conv.update_time
        ? new Date(conv.update_time * 1000).toISOString()
        : ct

      results.push({
        title: conv.title || 'ChatGPT Conversation',
        source: 'chatgpt',
        created_at: ct,
        updated_at: ut,
        external_id: conv.id || null,
        messages: messages.filter(m => m.content.trim())
      })
    } catch(e) { continue }
  }

  return results
}

function parseGeminiExport(raw) {
  // Gemini Takeout is very limited - just activity logs
  // Format varies: could be array of activity items or conversations
  const results = []

  const items = Array.isArray(raw) ? raw : (raw.items || raw.conversations || [raw])

  for (const item of items) {
    try {
      // Try to extract any conversation data
      const messages = []
      const convMessages = item.conversations || item.messages || item.chat_messages || []

      if (convMessages.length) {
        convMessages.forEach(msg => {
          const role = msg.role || (msg.author === 'user' ? 'user' : 'assistant')
          const content = msg.content || msg.text || msg.parts?.join('\n') || ''
          if (content.trim()) {
            messages.push({
              role: role === 'user' || role === 'human' ? 'user' : 'assistant',
              content: content.trim(),
              created_at: msg.timestamp || msg.created_at || item.time || new Date().toISOString(),
              attachments: [],
              source: role === 'user' ? 'user' : 'gemini'
            })
          }
        })
      }

      const title = item.title || item.name || item.details?.[0]?.name || 'Gemini Chat'
      const time = item.time || item.created_at || new Date().toISOString()

      if (messages.length || title !== 'Gemini Chat') {
        results.push({
          title,
          source: 'gemini',
          created_at: time,
          updated_at: item.updated_at || time,
          external_id: item.id || null,
          messages
        })
      }
    } catch(e) { continue }
  }

  return results
}

function parseCursorExport(raw) {
  // Cursor doesn't have official export - handle pasted JSON from cursor conversations
  const convs = Array.isArray(raw) ? raw : [raw]
  const results = []

  for (const conv of convs) {
    try {
      const messages = []
      const msgs = conv.messages || conv.chat_messages || conv.conversation || []

      msgs.forEach(msg => {
        const role = msg.role || msg.sender || msg.type
        const content = msg.content || msg.text || msg.message || ''
        if (content.trim()) {
          messages.push({
            role: role === 'user' || role === 'human' ? 'user' : 'assistant',
            content: content.trim(),
            created_at: msg.timestamp || msg.created_at || new Date().toISOString(),
            attachments: [],
            source: role === 'user' ? 'user' : 'cursor'
          })
        }
      })

      results.push({
        title: conv.title || conv.name || 'Cursor Chat',
        source: 'cursor',
        created_at: conv.created_at || conv.timestamp || new Date().toISOString(),
        updated_at: conv.updated_at || new Date().toISOString(),
        external_id: conv.id || null,
        messages
      })
    } catch(e) { continue }
  }

  return results
}

async function saveConversations(conversations, userId, repo) {
  let saved = 0, skipped = 0, totalMessages = 0

  for (const conv of conversations) {
    try {
      // Check duplicate by external_id
      if (conv.external_id) {
        const existing = await getOne(
          'SELECT id FROM chats WHERE external_id=$1', [conv.external_id]
        )
        if (existing) { skipped++; continue }
      }

      // Save chat
      const r = await query(
        `INSERT INTO chats
          (title, source, repo, created_at, updated_at, external_id, starred, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,false,0) RETURNING id`,
        [conv.title.slice(0, 200), conv.source, repo || null,
         conv.created_at, conv.updated_at, conv.external_id || null]
      )
      const chatId = r.rows[0].id

      // Save messages
      for (const msg of conv.messages) {
        await query(
          `INSERT INTO chat_messages
            (chat_id, role, content, source, created_at)
           VALUES ($1,$2,$3,$4,$5)`,
          [chatId, msg.role, msg.content, msg.source, msg.created_at]
        )
        totalMessages++

        // Save attachments if any
        for (const att of (msg.attachments || [])) {
          await query(
            `INSERT INTO chat_artifacts
              (chat_id, filename, type, content)
             VALUES ($1,$2,$3,$4)`,
            [chatId, att.filename, att.type, att.content?.slice(0, 100000) || null]
          )
        }
      }

      saved++
    } catch(e) { skipped++ }
  }

  return { saved, skipped, totalMessages }
}

// ── ROUTES ─────────────────────────────────────────────────────────────

// POST /api/import/platform — import JSON export from any platform
router.post('/platform', async (req, res) => {
  try {
    const { platform, json_data, repo } = req.body
    if (!platform || !json_data) {
      return res.status(400).json({ error: 'platform and json_data required' })
    }

    let raw
    try {
      raw = typeof json_data === 'string' ? JSON.parse(json_data) : json_data
    } catch(e) {
      return res.status(400).json({ error: 'Invalid JSON: ' + e.message })
    }

    let conversations = []

    switch (platform) {
      case 'claude':
        conversations = parseClaudeExport(raw)
        break
      case 'chatgpt':
        conversations = parseChatGPTExport(raw)
        break
      case 'gemini':
        conversations = parseGeminiExport(raw)
        break
      case 'cursor':
        conversations = parseCursorExport(raw)
        break
      default:
        return res.status(400).json({ error: 'Unknown platform: ' + platform })
    }

    if (!conversations.length) {
      return res.status(400).json({
        error: 'No conversations found in the JSON. Make sure you exported the correct file.',
        hint: platform === 'claude'
          ? 'Claude: Settings → Privacy → Export Data → download conversations.json'
          : platform === 'chatgpt'
          ? 'ChatGPT: Settings → Data Controls → Export Data → conversations.json'
          : platform === 'gemini'
          ? 'Gemini: takeout.google.com → select Gemini Apps → export'
          : 'Cursor: no official export — paste conversation JSON manually'
      })
    }

    const result = await saveConversations(conversations, req.user.id, repo)

    await query(
      'INSERT INTO audit_log (event,user_id,user_email,detail) VALUES ($1,$2,$3,$4)',
      ['IMPORT_CHATS', req.user.id, req.user.email,
       `Imported ${result.saved} ${platform} chats (${result.skipped} skipped as duplicates)`]
    )

    res.json({
      ok: true,
      platform,
      found: conversations.length,
      saved: result.saved,
      skipped: result.skipped,
      messages: result.totalMessages
    })
  } catch(err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/import/status — check what's been imported
router.get('/status', async (req, res) => {
  try {
    const counts = await getMany(
      `SELECT source, COUNT(*) as count,
        MAX(created_at) as latest,
        SUM((SELECT COUNT(*) FROM chat_messages WHERE chat_id=c.id)) as messages
       FROM chats c GROUP BY source ORDER BY count DESC`
    )
    res.json(counts)
  } catch(err) { res.status(500).json({ error: err.message }) }
})

export default router
