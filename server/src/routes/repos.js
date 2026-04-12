import { Router } from 'express'
import { query, getOne, getMany } from '../db/index.js'
import { existsSync, mkdirSync, readdirSync, statSync } from 'fs'
import { join } from 'path'

const router = Router()
const STORAGE = process.env.STORAGE_PATH || './storage'

// GET all repos
router.get('/', async (req, res) => {
  try {
    const repos = await getMany(
      'SELECT * FROM repos ORDER BY created_at DESC'
    )
    res.json(repos)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET single repo + real file tree from disk
router.get('/:name', async (req, res) => {
  try {
    const repo = await getOne(
      'SELECT * FROM repos WHERE name = $1',
      [req.params.name]
    )
    if (!repo) return res.status(404).json({ error: 'Repo not found' })

    // Read real files from disk
    const repoPath = join(STORAGE, 'repos', req.params.name, 'latest')
    let files = []
    if (existsSync(repoPath)) {
      files = readdirSync(repoPath, { withFileTypes: true }).map(f => ({
        name: f.name,
        type: f.isDirectory() ? 'dir' : 'file',
        size: f.isFile() ? statSync(join(repoPath, f.name)).size : null
      }))
    }

    res.json({ ...repo, files })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST create repo
router.post('/', async (req, res) => {
  try {
    if (req.user.role !== 'owner')
      return res.status(403).json({ error: 'Owner only' })

    const { name, description, visibility } = req.body
    if (!name) return res.status(400).json({ error: 'Name required' })

    const existing = await getOne('SELECT id FROM repos WHERE name = $1', [name])
    if (existing) return res.status(409).json({ error: 'Repo already exists' })

    const result = await query(
      `INSERT INTO repos (name, description, visibility)
       VALUES ($1, $2, $3) RETURNING *`,
      [name, description || '', visibility || 'private']
    )

    // Create storage dirs
    mkdirSync(join(STORAGE, 'repos', name, 'latest'),   { recursive: true })
    mkdirSync(join(STORAGE, 'repos', name, 'versions'), { recursive: true })

    // Audit
    await query(
      'INSERT INTO audit_log (event, user_id, user_email, repo, detail) VALUES ($1,$2,$3,$4,$5)',
      ['REPO_CREATED', req.user.id, req.user.email, name, `Repo '${name}' created`]
    )

    res.status(201).json(result.rows[0])
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// DELETE repo
router.delete('/:name', async (req, res) => {
  try {
    if (req.user.role !== 'owner')
      return res.status(403).json({ error: 'Owner only' })

    await query('DELETE FROM repos WHERE name = $1', [req.params.name])

    await query(
      'INSERT INTO audit_log (event, user_id, user_email, repo, detail) VALUES ($1,$2,$3,$4,$5)',
      ['REPO_DELETED', req.user.id, req.user.email, req.params.name, `Repo deleted`]
    )

    res.json({ deleted: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

export default router
