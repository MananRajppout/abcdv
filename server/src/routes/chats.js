import { Router } from 'express'
import { query, getOne, getMany } from '../db/index.js'

const router = Router()

// GET /api/chats — list with filters
router.get('/', async (req, res) => {
  try {
    const { source, repo, search, starred, limit } = req.query
    let sql = `SELECT c.id, c.title, c.source, c.repo, c.starred, c.pinned,
               c.created_at, c.updated_at, c.external_id,
               COUNT(m.id)::int as message_count
               FROM chats c
               LEFT JOIN chat_messages m ON m.chat_id = c.id
               WHERE 1=1`
    const params = []
    let p = 1
    if (source)  { sql += ` AND c.source=$${p++}`;         params.push(source) }
    if (repo)    { sql += ` AND c.repo=$${p++}`;           params.push(repo) }
    if (starred === 'true') { sql += ` AND c.starred=true` }
    if (search)  {
      sql += ` AND (c.title ILIKE $${p} OR EXISTS(
        SELECT 1 FROM chat_messages cm WHERE cm.chat_id=c.id AND cm.content ILIKE $${p}
      ))`
      params.push('%' + search + '%'); p++
    }
    sql += ' GROUP BY c.id ORDER BY c.starred DESC, c.updated_at DESC'
    sql += ` LIMIT $${p++}`; params.push(parseInt(limit) || 500)
    res.json(await getMany(sql, params))
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// GET /api/chats/:id — single chat with messages
router.get('/:id', async (req, res) => {
  try {
    const chat = await getOne('SELECT * FROM chats WHERE id=$1', [req.params.id])
    if (!chat) return res.status(404).json({ error: 'Chat not found' })
    const messages = await getMany(
      'SELECT * FROM chat_messages WHERE chat_id=$1 ORDER BY created_at ASC',
      [req.params.id]
    )
    res.json({ ...chat, messages })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// POST /api/chats — create chat (with optional messages)
router.post('/', async (req, res) => {
  try {
    const { title, source, repo, messages, external_id } = req.body
    if (!title) return res.status(400).json({ error: 'title required' })

    const r = await query(
      `INSERT INTO chats (title, source, repo, external_id, starred, sort_order)
       VALUES ($1,$2,$3,$4,false,0) RETURNING *`,
      [title.slice(0,200), source||'vault', repo||null, external_id||null]
    )
    const chat = r.rows[0]

    if (messages?.length) {
      for (const msg of messages) {
        await query(
          `INSERT INTO chat_messages (chat_id, role, content, source, created_at)
           VALUES ($1,$2,$3,$4,$5)`,
          [chat.id, msg.role, msg.content, msg.source||msg.role, msg.created_at||new Date()]
        )
      }
      await query('UPDATE chats SET updated_at=NOW() WHERE id=$1', [chat.id])

      // Auto-extract concepts
      try {
        const { extractConcepts, extractHighlights } = await import('../services/conceptExtractor.js')
        const repos = await getMany('SELECT name FROM repos', [])
        const repoNames = repos.map(r => r.name)
        const concepts = extractConcepts(messages, title, chat.id, repoNames)
        for (const c of concepts) {
          await query(
            `INSERT INTO concepts (title,source_type,source_id,source_chat,projects,tags)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [c.title, 'chat', chat.id, title, JSON.stringify(c.projects), JSON.stringify(c.tags)]
          ).catch(() => {})
        }
        const highlights = extractHighlights(messages.map(m=>m.content).join(' '), repoNames)
        if (highlights.length) {
          await query('UPDATE chats SET highlights=$1 WHERE id=$2',
            [JSON.stringify(highlights), chat.id]).catch(() => {})
        }
      } catch(e) {}
    }

    res.status(201).json({ ...chat, messages: messages?.length || 0 })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// PATCH /api/chats/:id — update title, repo, starred, pinned
router.patch('/:id', async (req, res) => {
  try {
    const { title, repo, tags, pinned, starred } = req.body
    await query(
      `UPDATE chats SET
        title   = COALESCE($1, title),
        repo    = COALESCE($2, repo),
        tags    = COALESCE($3, tags),
        pinned  = COALESCE($4, pinned),
        starred = COALESCE($5, starred),
        updated_at = NOW()
       WHERE id=$6`,
      [title, repo, tags,
       pinned  !== undefined ? pinned  : null,
       starred !== undefined ? starred : null,
       req.params.id]
    )
    res.json({ ok: true })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// DELETE /api/chats/:id
router.delete('/:id', async (req, res) => {
  try {
    await query('DELETE FROM chats WHERE id=$1', [req.params.id])
    res.json({ deleted: true })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// POST /api/chats/:id/messages — add a message
router.post('/:id/messages', async (req, res) => {
  try {
    const { role, content, source } = req.body
    if (!content) return res.status(400).json({ error: 'content required' })
    const r = await query(
      'INSERT INTO chat_messages (chat_id,role,content,source) VALUES ($1,$2,$3,$4) RETURNING *',
      [req.params.id, role||'user', content, source||role||'user']
    )
    await query('UPDATE chats SET updated_at=NOW() WHERE id=$1', [req.params.id])
    res.json(r.rows[0])
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// POST /api/chats/:id/extract-to-notes
router.post('/:id/extract-to-notes', async (req, res) => {
  try {
    const chat = await getOne('SELECT * FROM chats WHERE id=$1', [req.params.id])
    if (!chat) return res.status(404).json({ error: 'Chat not found' })
    const messages = await getMany(
      'SELECT * FROM chat_messages WHERE chat_id=$1 ORDER BY created_at ASC', [req.params.id]
    )
    const fullText = messages.map(m => m.content).join('\n\n')
    const repo = chat.repo
    if (!repo) return res.status(400).json({ error: 'Chat has no repo — assign it first' })

    const DOC_PATTERNS = {
      'tech-brief':      [/stack|framework|node|react|postgres|express|vite/gi],
      'api-docs':        [/endpoint|route|GET |POST |PUT |DELETE |api\./gi],
      'db-schema':       [/table|column|CREATE TABLE|schema|database|migration/gi],
      'security-doc':    [/auth|jwt|bcrypt|security|encrypt|password/gi],
      'deployment-guide':[/deploy|server|pm2|nginx|docker|hosting/gi],
      'discussion-brief':[/purpose|objective|goal|problem|decided|decision/gi],
    }

    const created = [], updated = []
    const existing = {}
    const existingNotes = await getMany('SELECT type,content FROM notes WHERE repo=$1', [repo])
    existingNotes.forEach(n => { existing[n.type] = n.content })

    for (const [docType, patterns] of Object.entries(DOC_PATTERNS)) {
      const relevant = patterns.some(p => { p.lastIndex=0; return p.test(fullText) })
      if (!relevant) continue
      const sentences = fullText.split(/[.!?\n]/).filter(s => {
        return patterns.some(p => { p.lastIndex=0; return p.test(s) }) && s.trim().length > 20
      }).slice(0, 8).map(s => s.trim()).join('\n')
      if (!sentences) continue
      const attribution = `\n\n---\n*From: "${chat.title}" — ${new Date().toLocaleDateString()}*`
      if (!existing[docType]) {
        await query(
          'INSERT INTO notes (title,content,repo,type,tags) VALUES ($1,$2,$3,$4,$5)',
          [`${repo} — ${docType}`, sentences + attribution, repo, docType,
           JSON.stringify(['auto-extracted'])]
        )
        created.push(docType)
      } else if (!existing[docType].includes(sentences.slice(0,40))) {
        await query(
          'UPDATE notes SET content=content||$1,updated_at=NOW() WHERE repo=$2 AND type=$3',
          ['\n\n' + sentences + attribution, repo, docType]
        )
        updated.push(docType)
      }
    }
    res.json({ created, updated, message: `Created ${created.length}, updated ${updated.length} docs` })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

export default router
