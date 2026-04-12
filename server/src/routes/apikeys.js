import { Router } from 'express'
import { query, getOne, getMany } from '../db/index.js'
import crypto from 'crypto'

const router = Router()

// Generate a readable API key: pom_live_sk_xxxxx
function generateKey() {
  const random = crypto.randomBytes(32).toString('hex')
  return 'pom_live_sk_' + random
}

// Hash the key for storage (never store plain)
function hashKey(key) {
  return crypto.createHash('sha256').update(key).digest('hex')
}

// GET /api/keys — list all keys (owner only)
router.get('/', async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ error: 'Owner only' })
    const keys = await getMany(
      `SELECT k.*, u.name as owner_name, u.email as owner_email
       FROM dev_api_keys k JOIN users u ON u.id = k.owner_id
       WHERE k.revoked = false ORDER BY k.created_at DESC`,
      []
    )
    // Never return key_hash
    res.json(keys.map(k => ({ ...k, key_hash: undefined })))
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// POST /api/keys — create new API key
router.post('/', async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ error: 'Owner only' })
    const { name, repos, perms, ip_lock, expires_days } = req.body
    if (!name) return res.status(400).json({ error: 'name required' })

    const plainKey = generateKey()
    const hashed   = hashKey(plainKey)
    const prefix   = plainKey.slice(0, 20) + '...'

    const expiresAt = expires_days
      ? new Date(Date.now() + expires_days * 86400000)
      : null

    const r = await query(
      `INSERT INTO dev_api_keys (owner_id, name, key_hash, key_prefix, repos, perms, ip_lock, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        req.user.id, name, hashed, prefix,
        JSON.stringify(repos || []),
        JSON.stringify(perms || ['read', 'push']),
        JSON.stringify(ip_lock || []),
        expiresAt
      ]
    )

    await query(
      'INSERT INTO audit_log (event, user_id, user_email, detail) VALUES ($1,$2,$3,$4)',
      ['API_KEY_CREATED', req.user.id, req.user.email, 'Created key: ' + name]
    )

    // Return the plain key ONCE — never shown again
    res.status(201).json({
      ...r.rows[0],
      key_hash: undefined,
      plain_key: plainKey,
      warning: 'Copy this key now — it will never be shown again'
    })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// PATCH /api/keys/:id — update key (repos, perms, ip_lock)
router.patch('/:id', async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ error: 'Owner only' })
    const { repos, perms, ip_lock, name } = req.body
    await query(
      `UPDATE dev_api_keys SET
        name=COALESCE($1,name),
        repos=COALESCE($2,repos),
        perms=COALESCE($3,perms),
        ip_lock=COALESCE($4,ip_lock)
       WHERE id=$5`,
      [name, repos ? JSON.stringify(repos) : null,
       perms ? JSON.stringify(perms) : null,
       ip_lock ? JSON.stringify(ip_lock) : null,
       req.params.id]
    )
    res.json({ ok: true })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// DELETE /api/keys/:id — revoke key
router.delete('/:id', async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ error: 'Owner only' })
    await query('UPDATE dev_api_keys SET revoked=true WHERE id=$1', [req.params.id])
    await query(
      'INSERT INTO audit_log (event, user_id, user_email, detail) VALUES ($1,$2,$3,$4)',
      ['API_KEY_REVOKED', req.user.id, req.user.email, 'Revoked key: ' + req.params.id]
    )
    res.json({ revoked: true })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// GET /api/keys/usage — usage log
router.get('/usage', async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ error: 'Owner only' })
    const logs = await getMany(
      `SELECT l.*, k.name as key_name, k.key_prefix
       FROM key_usage_log l JOIN dev_api_keys k ON k.id = l.key_id
       ORDER BY l.created_at DESC LIMIT 100`,
      []
    )
    res.json(logs)
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// POST /api/keys/verify — verify an API key (used by external programs)
router.post('/verify', async (req, res) => {
  try {
    const { key, repo, action } = req.body
    if (!key) return res.status(400).json({ error: 'key required' })

    const hashed = hashKey(key)
    const record = await getOne(
      'SELECT * FROM dev_api_keys WHERE key_hash=$1 AND revoked=false',
      [hashed]
    )

    if (!record) return res.status(401).json({ valid: false, error: 'Invalid or revoked key' })
    if (record.expires_at && new Date(record.expires_at) < new Date()) {
      return res.status(401).json({ valid: false, error: 'Key expired' })
    }

    // Check repo scope
    const repos = Array.isArray(record.repos) ? record.repos : JSON.parse(record.repos || '[]')
    if (repo && repos.length > 0 && !repos.includes(repo)) {
      return res.status(403).json({ valid: false, error: 'Repo not in key scope' })
    }

    // Check IP lock
    const ipLock = Array.isArray(record.ip_lock) ? record.ip_lock : JSON.parse(record.ip_lock || '[]')
    if (ipLock.length > 0) {
      const clientIp = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip
      if (!ipLock.some(ip => clientIp.startsWith(ip.replace('/24','').replace('/8','')))) {
        return res.status(403).json({ valid: false, error: 'IP not allowed' })
      }
    }

    // Update usage stats
    await query(
      'UPDATE dev_api_keys SET last_used=NOW(), use_count=use_count+1 WHERE id=$1',
      [record.id]
    )
    await query(
      'INSERT INTO key_usage_log (key_id, action, repo, ip) VALUES ($1,$2,$3,$4)',
      [record.id, action || 'verify', repo || null,
       req.headers['x-forwarded-for'] || req.ip]
    )

    const perms = Array.isArray(record.perms) ? record.perms : JSON.parse(record.perms || '[]')
    res.json({
      valid: true,
      key_id: record.id,
      name: record.name,
      repos: repos,
      perms: perms,
      expires_at: record.expires_at
    })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

export default router
