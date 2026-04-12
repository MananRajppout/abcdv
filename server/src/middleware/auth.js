import jwt from 'jsonwebtoken'

const SECRET = process.env.JWT_SECRET || 'pom-vault-dev-secret-change-in-prod'

export function authenticate(req, res, next) {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer '))
    return res.status(401).json({ error: 'Not authenticated — run: pom login' })
  try {
    req.user = jwt.verify(header.slice(7), SECRET)
    next()
  } catch {
    res.status(401).json({ error: 'Token expired — run: pom login' })
  }
}

export function signToken(payload) {
  return jwt.sign(payload, SECRET, { expiresIn: '30d' })
}
