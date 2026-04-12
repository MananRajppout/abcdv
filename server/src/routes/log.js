import { Router } from 'express'
import { getMany } from '../db/index.js'

const router = Router()

// GET /api/log — all commits across all repos
router.get('/', async (req, res) => {
  try {
    const { limit = 50 } = req.query
    const commits = await getMany(
      `SELECT * FROM commits ORDER BY created_at DESC LIMIT $1`,
      [parseInt(limit)]
    )
    res.json(commits)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/log/:repo — commits for one repo
router.get('/:repo', async (req, res) => {
  try {
    const commits = await getMany(
      `SELECT * FROM commits WHERE repo = $1 ORDER BY created_at DESC`,
      [req.params.repo]
    )
    res.json({ commits })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

export default router
