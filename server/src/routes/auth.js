import { Router } from 'express'
import { query, getOne, getMany } from '../db/index.js'
import { signToken } from '../middleware/auth.js'
import bcrypt from 'bcryptjs'

const router = Router()

// All features list
const ALL_FEATURES = [
  'repos','commits','files','preview','docs','chats','notes',
  'merge','diff','email','apikeys','settings','activity','programs','admin'
]

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' })

    const user = await getOne('SELECT * FROM users WHERE email=$1', [email])
    if (!user) return res.status(401).json({ error: 'Wrong email or password' })

    // Check account status
    if (user.status === 'pending') return res.status(403).json({ error: 'Account pending approval — contact admin', code: 'PENDING' })
    if (user.status === 'rejected') return res.status(403).json({ error: 'Account rejected — contact admin', code: 'REJECTED' })
    if (user.status === 'suspended') return res.status(403).json({ error: 'Account suspended — contact admin', code: 'SUSPENDED' })

    // Verify password
    let valid = false
    if (user.password.startsWith('$2')) {
      valid = await bcrypt.compare(password, user.password)
    } else {
      valid = user.password === password
      if (valid) {
        const hashed = await bcrypt.hash(password, 10)
        await query('UPDATE users SET password=$1 WHERE id=$2', [hashed, user.id])
      }
    }
    if (!valid) return res.status(401).json({ error: 'Wrong email or password' })

    // Update last login
    await query('UPDATE users SET last_login=NOW() WHERE id=$1', [user.id])

    await query('INSERT INTO audit_log (event,user_id,user_email,detail) VALUES ($1,$2,$3,$4)',
      ['LOGIN', user.id, user.email, 'Login from ' + (req.ip||'unknown')])

    const features = user.role === 'owner'
      ? ALL_FEATURES
      : (Array.isArray(user.features) ? user.features : JSON.parse(user.features||'[]'))

    const token = signToken({
      id: user.id, email: user.email, role: user.role,
      name: user.name, features
    })
    res.json({ token, user: { id: user.id, email: user.email, role: user.role, name: user.name, features } })
  } catch(err) { res.status(500).json({ error: 'Login failed — ' + err.message }) }
})

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { email, password, name, role, activation_key } = req.body
    if (!email || !password || !name) return res.status(400).json({ error: 'Name, email and password required' })
    if (password.length < 6) return res.status(400).json({ error: 'Password min 6 chars' })

    // Check if activation keys are required
    const keyRequired = process.env.REQUIRE_ACTIVATION_KEY === 'true'
    let keyRecord = null
    let assignedRole = role || 'developer'
    let assignedFeatures = []

    if (keyRequired || activation_key) {
      if (!activation_key) return res.status(400).json({ error: 'Activation key required to register', code: 'KEY_REQUIRED' })
      keyRecord = await getOne(
        `SELECT * FROM activation_keys WHERE key=$1 AND revoked=false`, [activation_key]
      )
      if (!keyRecord) return res.status(400).json({ error: 'Invalid or revoked activation key', code: 'INVALID_KEY' })
      if (keyRecord.expires_at && new Date(keyRecord.expires_at) < new Date())
        return res.status(400).json({ error: 'Activation key expired', code: 'KEY_EXPIRED' })
      if (keyRecord.max_uses > 0 && keyRecord.uses >= keyRecord.max_uses)
        return res.status(400).json({ error: 'Activation key already used', code: 'KEY_USED' })
      assignedRole = keyRecord.role || 'developer'
      assignedFeatures = Array.isArray(keyRecord.features) ? keyRecord.features : JSON.parse(keyRecord.features||'[]')
    }

    const existing = await getOne('SELECT id FROM users WHERE email=$1', [email])
    if (existing) return res.status(409).json({ error: 'Email already registered' })

    const hashed = await bcrypt.hash(password, 10)

    // New users start as pending (need admin approval)
    // Owner and accounts created by admin are active immediately
    const requireApproval = process.env.REQUIRE_ACCOUNT_APPROVAL !== 'false'
    const status = requireApproval ? 'pending' : 'active'

    const r = await query(
      `INSERT INTO users (email,password,name,role,status,features,activation_key_used)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [email, hashed, name, assignedRole, status,
       JSON.stringify(assignedFeatures), activation_key||null]
    )
    const user = r.rows[0]

    // Use up activation key
    if (keyRecord) {
      await query('UPDATE activation_keys SET uses=uses+1 WHERE id=$1', [keyRecord.id])
    }

    await query('INSERT INTO audit_log (event,user_id,user_email,detail) VALUES ($1,$2,$3,$4)',
      ['REGISTER', user.id, user.email, 'New registration — status: ' + status])

    if (status === 'pending') {
      return res.status(201).json({
        pending: true,
        message: 'Account created — waiting for admin approval'
      })
    }

    const token = signToken({ id: user.id, email: user.email, role: user.role, name: user.name, features: assignedFeatures })
    res.status(201).json({ token, user: { id: user.id, email: user.email, role: user.role, name: user.name, features: assignedFeatures } })
  } catch(err) { res.status(500).json({ error: 'Registration failed — ' + err.message }) }
})

// GET /api/auth/users
router.get('/users', async (req, res) => {
  try {
    const users = await getMany(
      'SELECT id,email,name,role,status,features,last_login,created_at FROM users ORDER BY created_at DESC'
    )
    res.json(users)
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// GET /api/auth/users/:id/stats — detailed stats for one user
router.get('/users/:id/stats', async (req, res) => {
  try {
    const user = await getOne(
      'SELECT id,email,name,role,status,features,last_login,created_at,approved_at FROM users WHERE id=$1',
      [req.params.id]
    )
    if (!user) return res.status(404).json({ error: 'User not found' })

    // Commits by this user
    const commits = await getMany(
      `SELECT repo, message, status, created_at FROM commits
       WHERE author_id=$1 ORDER BY created_at DESC LIMIT 50`,
      [req.params.id]
    )

    // Repos they touched
    const repos = [...new Set(commits.map(c => c.repo))]

    // Last activity from audit log
    const activity = await getMany(
      `SELECT event, detail, repo, created_at FROM audit_log
       WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30`,
      [req.params.id]
    )

    // Push approvals for this user
    const pushes = await getMany(
      `SELECT repo, message, status, file_count, created_at FROM push_approvals
       WHERE author_id=$1 ORDER BY created_at DESC LIMIT 20`,
      [req.params.id]
    ).catch(() => [])

    res.json({
      user,
      stats: {
        total_commits: commits.length,
        repos_count:   repos.length,
        repos,
        last_commit:   commits[0] || null,
        approved_pushes:  pushes.filter(p => p.status === 'approved').length,
        pending_pushes:   pushes.filter(p => p.status === 'pending').length,
        rejected_pushes:  pushes.filter(p => p.status === 'rejected').length,
      },
      commits,
      activity,
      pushes
    })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

export default router
