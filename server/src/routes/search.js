import { Router } from 'express'
import { query, getMany } from '../db/index.js'
import https from 'https'

const router = Router()

// ── INTERNAL SEARCH ───────────────────────────────────────────────────
router.get('/internal', async (req, res) => {
  try {
    const { q, types } = req.query
    if (!q || q.trim().length < 2) return res.status(400).json({ error: 'Query too short' })

    const search = '%' + q.trim() + '%'
    const results = { repos: [], commits: [], chats: [], notes: [], concepts: [] }

    // Search repos
    if (!types || types.includes('repos')) {
      results.repos = await getMany(
        `SELECT name, description, 'repo' as type FROM repos
         WHERE name ILIKE $1 OR description ILIKE $1 ORDER BY name LIMIT 10`,
        [search]
      )
    }

    // Search commits
    if (!types || types.includes('commits')) {
      results.commits = await getMany(
        `SELECT id, repo, message, author, created_at, 'commit' as type FROM commits
         WHERE message ILIKE $1 OR author ILIKE $1 ORDER BY created_at DESC LIMIT 10`,
        [search]
      )
    }

    // Search chats
    if (!types || types.includes('chats')) {
      results.chats = await getMany(
        `SELECT c.id, c.title, c.source, c.repo, c.updated_at, 'chat' as type
         FROM chats c WHERE c.title ILIKE $1
         OR EXISTS (SELECT 1 FROM chat_messages m WHERE m.chat_id=c.id AND m.content ILIKE $1)
         ORDER BY c.updated_at DESC LIMIT 10`,
        [search]
      )
    }

    // Search notes
    if (!types || types.includes('notes')) {
      results.notes = await getMany(
        `SELECT id, title, type, repo, updated_at, LEFT(content,200) as snippet, 'note' as item_type
         FROM notes WHERE title ILIKE $1 OR content ILIKE $1 ORDER BY updated_at DESC LIMIT 10`,
        [search]
      )
    }

    // Search concepts
    if (!types || types.includes('concepts')) {
      results.concepts = await getMany(
        `SELECT id, number, title, description, status, 'concept' as type
         FROM concepts WHERE title ILIKE $1 OR description ILIKE $1 ORDER BY number DESC LIMIT 10`,
        [search]
      )
    }

    const total = Object.values(results).reduce((a, r) => a + r.length, 0)
    res.json({ query: q, total, results })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// ── WEB SEARCH (via DuckDuckGo Instant Answer API — no key needed) ────
router.get('/web', async (req, res) => {
  try {
    const { q } = req.query
    if (!q) return res.status(400).json({ error: 'q required' })

    const result = await webSearch(q)
    // Save to search history
    await query(
      'INSERT INTO audit_log (event,user_id,user_email,detail) VALUES ($1,$2,$3,$4)',
      ['WEB_SEARCH', req.user.id, req.user.email, q.slice(0,200)]
    ).catch(() => {})

    res.json(result)
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// ── COMPETITOR SEARCH ─────────────────────────────────────────────────
router.post('/competitors', async (req, res) => {
  try {
    const { project, description } = req.body
    if (!project) return res.status(400).json({ error: 'project required' })

    // Build smart search queries based on project description
    const queries = [
      project + ' alternative',
      project + ' competitor',
      (description || project) + ' software tool'
    ]

    const allResults = []
    for (const q of queries) {
      try {
        const r = await webSearch(q)
        if (r.results) allResults.push(...r.results.map(item => ({ ...item, query: q })))
      } catch(e) {}
    }

    // Deduplicate by URL
    const seen = new Set()
    const deduped = allResults.filter(r => {
      if (!r.url || seen.has(r.url)) return false
      seen.add(r.url)
      return true
    })

    res.json({ project, competitors: deduped.slice(0, 15) })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// ── WEB SEARCH ENGINE (DuckDuckGo + fallback) ─────────────────────────
function webSearch(query) {
  return new Promise((resolve, reject) => {
    // Use DuckDuckGo Lite (no API key, no tracking)
    const encoded = encodeURIComponent(query)
    const options = {
      hostname: 'api.duckduckgo.com',
      path: '/?q=' + encoded + '&format=json&no_html=1&skip_disambig=1&no_redirect=1',
      method: 'GET',
      headers: { 'User-Agent': 'POM-Vault/2.0' }
    }

    const req = https.request(options, response => {
      let data = ''
      response.on('data', chunk => data += chunk)
      response.on('end', () => {
        try {
          const parsed = JSON.parse(data)
          const results = []

          // Abstract (main answer)
          if (parsed.AbstractText) {
            results.push({
              title: parsed.Heading || query,
              snippet: parsed.AbstractText,
              url: parsed.AbstractURL,
              source: parsed.AbstractSource,
              type: 'abstract'
            })
          }

          // Related topics
          if (parsed.RelatedTopics) {
            parsed.RelatedTopics.slice(0, 8).forEach(t => {
              if (t.Text && t.FirstURL) {
                results.push({
                  title: t.Text.split(' - ')[0] || t.Text.slice(0, 80),
                  snippet: t.Text,
                  url: t.FirstURL,
                  source: 'DuckDuckGo',
                  type: 'related'
                })
              }
            })
          }

          // Answer box
          if (parsed.Answer) {
            results.unshift({
              title: 'Quick Answer',
              snippet: parsed.Answer,
              url: null,
              source: 'DuckDuckGo',
              type: 'answer'
            })
          }

          resolve({
            query,
            results,
            definition: parsed.Definition || null,
            image: parsed.Image || null
          })
        } catch(e) { reject(new Error('Search parse error: ' + e.message)) }
      })
    })

    req.setTimeout(10000, () => { req.destroy(); reject(new Error('Search timeout')) })
    req.on('error', reject)
    req.end()
  })
}

export default router
