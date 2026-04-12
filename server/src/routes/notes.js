import { Router } from 'express'
import { query, getOne, getMany } from '../db/index.js'

const router = Router()

// GET /api/notes — list all notes
router.get('/', async (req, res) => {
  try {
    const { repo, search, type } = req.query
    let sql = 'SELECT * FROM notes WHERE 1=1'
    const params = []
    let p = 1
    if (repo)   { sql += ` AND repo=$${p++}`;                params.push(repo) }
    if (type)   { sql += ` AND type=$${p++}`;                params.push(type) }
    if (search) { sql += ` AND (title ILIKE $${p} OR content ILIKE $${p})`; params.push('%'+search+'%'); p++ }
    sql += ' ORDER BY updated_at DESC'
    res.json(await getMany(sql, params))
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// GET /api/notes/:id
router.get('/:id', async (req, res) => {
  try {
    const note = await getOne('SELECT * FROM notes WHERE id=$1', [req.params.id])
    if (!note) return res.status(404).json({ error: 'Note not found' })
    res.json(note)
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// POST /api/notes
router.post('/', async (req, res) => {
  try {
    const { title, content, type, repo, tags } = req.body
    if (!title) return res.status(400).json({ error: 'title required' })
    const r = await query(
      `INSERT INTO notes (title, content, type, repo, tags)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [title, content||'', type||'note', repo||null,
       JSON.stringify(tags||[])]
    )
    res.status(201).json(r.rows[0])
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// PATCH /api/notes/:id
router.patch('/:id', async (req, res) => {
  try {
    const { title, content, type, repo, tags, pinned } = req.body
    await query(
      `UPDATE notes SET
        title   = COALESCE($1, title),
        content = COALESCE($2, content),
        type    = COALESCE($3, type),
        repo    = COALESCE($4, repo),
        tags    = COALESCE($5, tags),
        pinned  = COALESCE($6, pinned),
        updated_at = NOW()
       WHERE id=$7`,
      [title, content, type, repo,
       tags ? JSON.stringify(tags) : null,
       pinned !== undefined ? pinned : null,
       req.params.id]
    )
    res.json({ ok: true })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// DELETE /api/notes/:id
router.delete('/:id', async (req, res) => {
  try {
    await query('DELETE FROM notes WHERE id=$1', [req.params.id])
    res.json({ deleted: true })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

export default router
