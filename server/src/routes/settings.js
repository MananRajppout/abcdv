import { Router } from 'express'
import { query, getOne, getMany } from '../db/index.js'
import bcrypt from 'bcryptjs'

const router = Router()

// GET /api/settings — user's own settings
router.get('/', async (req, res) => {
  try {
    const user = await getOne('SELECT id, email, name, role, created_at FROM users WHERE id = $1', [req.user.id])
    if (!user) return res.status(404).json({ error: 'User not found' })
    res.json(user)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// PATCH /api/settings — update name or password
router.patch('/', async (req, res) => {
  try {
    const { name, password, new_password } = req.body
    const user = await getOne('SELECT * FROM users WHERE id = $1', [req.user.id])
    if (!user) return res.status(404).json({ error: 'User not found' })

    if (new_password) {
      if (!password) return res.status(400).json({ error: 'Current password required' })
      const valid = user.password.startsWith('$2')
        ? await bcrypt.compare(password, user.password)
        : user.password === password
      if (!valid) return res.status(401).json({ error: 'Wrong current password' })
      if (new_password.length < 6) return res.status(400).json({ error: 'New password min 6 chars' })
      const hashed = await bcrypt.hash(new_password, 10)
      await query('UPDATE users SET password=$1 WHERE id=$2', [hashed, req.user.id])
    }

    if (name) await query('UPDATE users SET name=$1 WHERE id=$2', [name, req.user.id])

    await query('INSERT INTO audit_log (event,user_id,user_email,detail) VALUES ($1,$2,$3,$4)',
      ['SETTINGS_UPDATE', req.user.id, req.user.email, 'User updated settings'])

    const updated = await getOne('SELECT id,email,name,role,created_at FROM users WHERE id=$1', [req.user.id])
    res.json(updated)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// GET /api/settings/audit — activity log for current user (or all if owner)
router.get('/audit', async (req, res) => {
  try {
    let sql, params
    if (req.user.role === 'owner') {
      sql = 'SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 200'
      params = []
    } else {
      sql = 'SELECT * FROM audit_log WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100'
      params = [req.user.id]
    }
    res.json(await getMany(sql, params))
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// POST /api/settings/audit — log a frontend action
router.post('/audit', async (req, res) => {
  try {
    const { event, detail, repo } = req.body
    if (!event) return res.status(400).json({ error: 'event required' })
    await query('INSERT INTO audit_log (event,user_id,user_email,repo,detail) VALUES ($1,$2,$3,$4,$5)',
      [event, req.user.id, req.user.email, repo || null, detail || null])
    res.json({ ok: true })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// GET /api/settings/rate-status — current rate limit info
router.get('/rate-status', async (req, res) => {
  try {
    const since = new Date(Date.now() - 60000).toISOString()
    const r = await getOne(
      'SELECT COUNT(*) as count FROM audit_log WHERE user_id=$1 AND created_at > $2',
      [req.user.id, since]
    )
    res.json({ requests_last_minute: parseInt(r.count), limit: 500, ok: parseInt(r.count) < 500 })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

export default router
