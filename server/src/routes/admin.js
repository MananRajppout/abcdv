import { Router } from 'express'
import { query, getOne, getMany } from '../db/index.js'
import crypto from 'crypto'

const router = Router()

// ── MIDDLEWARE — admin or owner only ─────────────────────────────────
function adminOnly(req, res, next) {
  if (!['owner','admin'].includes(req.user.role))
    return res.status(403).json({ error: 'Admin only' })
  next()
}

// ── PENDING USERS ─────────────────────────────────────────────────────
router.get('/users/pending', adminOnly, async (req, res) => {
  try {
    const users = await getMany(
      `SELECT id,email,name,role,status,activation_key_used,created_at
       FROM users WHERE status='pending' ORDER BY created_at DESC`
    )
    res.json(users)
  } catch(e) { res.status(500).json({ error: e.message }) }
})

router.get('/users', adminOnly, async (req, res) => {
  try {
    const users = await getMany(
      `SELECT id,email,name,role,status,features,last_login,created_at,approved_at
       FROM users ORDER BY created_at DESC`
    )
    res.json(users)
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// Approve user
router.post('/users/:id/approve', adminOnly, async (req, res) => {
  try {
    const { role, features } = req.body
    await query(
      `UPDATE users SET status='active', role=COALESCE($1,role),
       features=COALESCE($2,features), approved_by=$3, approved_at=NOW()
       WHERE id=$4`,
      [role, features ? JSON.stringify(features) : null, req.user.id, req.params.id]
    )
    const user = await getOne('SELECT * FROM users WHERE id=$1', [req.params.id])
    await query(
      'INSERT INTO audit_log (event,user_id,user_email,detail) VALUES ($1,$2,$3,$4)',
      ['USER_APPROVED', req.user.id, req.user.email, 'Approved: ' + user.email]
    )
    res.json({ ok: true })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// Reject user
router.post('/users/:id/reject', adminOnly, async (req, res) => {
  try {
    const { reason } = req.body
    await query(`UPDATE users SET status='rejected' WHERE id=$1`, [req.params.id])
    const user = await getOne('SELECT email FROM users WHERE id=$1', [req.params.id])
    await query(
      'INSERT INTO audit_log (event,user_id,user_email,detail) VALUES ($1,$2,$3,$4)',
      ['USER_REJECTED', req.user.id, req.user.email, 'Rejected: ' + user?.email + (reason?' — '+reason:'')]
    )
    res.json({ ok: true })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// Update user features/role
router.patch('/users/:id', adminOnly, async (req, res) => {
  try {
    const { role, features, status } = req.body
    await query(
      `UPDATE users SET role=COALESCE($1,role), features=COALESCE($2,features),
       status=COALESCE($3,status) WHERE id=$4`,
      [role, features ? JSON.stringify(features) : null, status, req.params.id]
    )
    res.json({ ok: true })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// ── ACTIVATION KEYS ───────────────────────────────────────────────────
router.get('/activation-keys', adminOnly, async (req, res) => {
  try {
    res.json(await getMany('SELECT * FROM activation_keys ORDER BY created_at DESC'))
  } catch(e) { res.status(500).json({ error: e.message }) }
})

router.post('/activation-keys', adminOnly, async (req, res) => {
  try {
    const { label, role, features, max_uses, expires_days } = req.body
    // Generate readable key: POM-XXXX-XXXX-XXXX
    const key = 'POM-' + crypto.randomBytes(2).toString('hex').toUpperCase() + '-'
      + crypto.randomBytes(2).toString('hex').toUpperCase() + '-'
      + crypto.randomBytes(2).toString('hex').toUpperCase()
    const expiresAt = expires_days ? new Date(Date.now() + expires_days*86400000) : null
    const r = await query(
      `INSERT INTO activation_keys (key,label,role,features,max_uses,expires_at,created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [key, label||'', role||'developer',
       JSON.stringify(features||[]), max_uses||1, expiresAt, req.user.id]
    )
    res.status(201).json(r.rows[0])
  } catch(e) { res.status(500).json({ error: e.message }) }
})

router.delete('/activation-keys/:id', adminOnly, async (req, res) => {
  try {
    await query('UPDATE activation_keys SET revoked=true WHERE id=$1', [req.params.id])
    res.json({ revoked: true })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// ── PUSH APPROVALS ────────────────────────────────────────────────────
router.get('/push-approvals', adminOnly, async (req, res) => {
  try {
    const { status } = req.query
    let sql = 'SELECT * FROM push_approvals WHERE 1=1'
    const params = []
    if (status) { sql += ' AND status=$1'; params.push(status) }
    sql += ' ORDER BY created_at DESC LIMIT 100'
    res.json(await getMany(sql, params))
  } catch(e) { res.status(500).json({ error: e.message }) }
})

router.post('/push-approvals/:id/approve', adminOnly, async (req, res) => {
  try {
    const { note } = req.body
    const pa = await getOne('SELECT * FROM push_approvals WHERE id=$1', [req.params.id])
    if (!pa) return res.status(404).json({ error: 'Not found' })
    await query(
      `UPDATE push_approvals SET status='approved', reviewed_by=$1,
       reviewed_at=NOW(), review_note=$2 WHERE id=$3`,
      [req.user.id, note||'', req.params.id]
    )
    await query(
      `UPDATE commits SET status='approved' WHERE id=$1`, [pa.commit_id]
    )
    await query(
      `UPDATE repos SET commits=commits+1, last_push=NOW() WHERE name=$1`, [pa.repo]
    )
    await query(
      'INSERT INTO audit_log (event,user_id,user_email,repo,detail) VALUES ($1,$2,$3,$4,$5)',
      ['PUSH_APPROVED', req.user.id, req.user.email, pa.repo, 'Approved: ' + pa.message]
    )
    res.json({ ok: true })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

router.post('/push-approvals/:id/reject', adminOnly, async (req, res) => {
  try {
    const { note } = req.body
    const pa = await getOne('SELECT * FROM push_approvals WHERE id=$1', [req.params.id])
    if (!pa) return res.status(404).json({ error: 'Not found' })
    await query(
      `UPDATE push_approvals SET status='rejected', reviewed_by=$1,
       reviewed_at=NOW(), review_note=$2 WHERE id=$3`,
      [req.user.id, note||'', req.params.id]
    )
    await query(`UPDATE commits SET status='rejected' WHERE id=$1`, [pa.commit_id])
    await query(
      'INSERT INTO audit_log (event,user_id,user_email,repo,detail) VALUES ($1,$2,$3,$4,$5)',
      ['PUSH_REJECTED', req.user.id, req.user.email, pa.repo, 'Rejected: ' + pa.message + (note?' — '+note:'')]
    )
    res.json({ ok: true })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// ── MERGE APPROVALS ───────────────────────────────────────────────────
router.get('/merge-approvals', adminOnly, async (req, res) => {
  try {
    const sessions = await getMany(
      `SELECT * FROM merge_sessions WHERE status='pending_approval' ORDER BY created_at DESC`
    )
    res.json(sessions)
  } catch(e) { res.status(500).json({ error: e.message }) }
})

router.post('/merge-approvals/:id/approve', adminOnly, async (req, res) => {
  try {
    const { note } = req.body
    await query(
      `UPDATE merge_sessions SET status='approved', approved_by=$1, approved_at=NOW(), review_note=$2 WHERE id=$3`,
      [req.user.id, note||'', req.params.id]
    )
    res.json({ ok: true })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

router.post('/merge-approvals/:id/reject', adminOnly, async (req, res) => {
  try {
    const { note } = req.body
    await query(
      `UPDATE merge_sessions SET status='rejected', approved_by=$1, approved_at=NOW(), review_note=$2 WHERE id=$3`,
      [req.user.id, note||'', req.params.id]
    )
    res.json({ ok: true })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// ── DOWNLOAD LOG ──────────────────────────────────────────────────────
router.get('/downloads', adminOnly, async (req, res) => {
  try {
    res.json(await getMany(
      `SELECT * FROM download_log ORDER BY created_at DESC LIMIT 200`
    ))
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// ── CONCEPTS / IDEAS BOARD ────────────────────────────────────────────
router.get('/concepts', async (req, res) => {
  try {
    const { status, project, search } = req.query
    let sql = 'SELECT * FROM concepts WHERE 1=1'
    const params = []
    let p = 1
    if (status) { sql += ` AND status=$${p++}`; params.push(status) }
    if (project) { sql += ` AND projects @> $${p++}::jsonb`; params.push(JSON.stringify([project])) }
    if (search) { sql += ` AND (title ILIKE $${p} OR description ILIKE $${p})`; params.push('%'+search+'%'); p++ }
    sql += ' ORDER BY number DESC'
    res.json(await getMany(sql, params))
  } catch(e) { res.status(500).json({ error: e.message }) }
})

router.post('/concepts', async (req, res) => {
  try {
    const { title, description, source_type, source_id, source_chat, projects, tags, priority } = req.body
    if (!title) return res.status(400).json({ error: 'title required' })
    const r = await query(
      `INSERT INTO concepts (title,description,source_type,source_id,source_chat,projects,tags,priority)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [title, description||'', source_type||'manual', source_id||null, source_chat||null,
       JSON.stringify(projects||[]), JSON.stringify(tags||[]), priority||'medium']
    )
    res.status(201).json(r.rows[0])
  } catch(e) { res.status(500).json({ error: e.message }) }
})

router.patch('/concepts/:id', async (req, res) => {
  try {
    const { title, description, status, priority, projects, tags, assigned_to } = req.body
    await query(
      `UPDATE concepts SET
        title=COALESCE($1,title), description=COALESCE($2,description),
        status=COALESCE($3,status), priority=COALESCE($4,priority),
        projects=COALESCE($5,projects), tags=COALESCE($6,tags),
        assigned_to=COALESCE($7,assigned_to), updated_at=NOW()
       WHERE id=$8`,
      [title, description, status, priority,
       projects?JSON.stringify(projects):null,
       tags?JSON.stringify(tags):null,
       assigned_to, req.params.id]
    )
    res.json({ ok: true })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

router.delete('/concepts/:id', async (req, res) => {
  try {
    await query('DELETE FROM concepts WHERE id=$1', [req.params.id])
    res.json({ deleted: true })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

export default router
