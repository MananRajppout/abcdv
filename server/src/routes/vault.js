import { Router } from 'express'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import { join } from 'path'
import crypto from 'crypto'

const router = Router()
const SECRET = process.env.VAULT_KEY || 'pom-vault-encryption-key-change-me'

function encrypt(text) {
  const iv  = crypto.randomBytes(12)
  const key = crypto.scryptSync(SECRET, 'salt', 32)
  const c   = crypto.createCipheriv('aes-256-gcm', key, iv)
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()])
  const tag = c.getAuthTag()
  return Buffer.concat([iv, tag, enc]).toString('base64')
}

function decrypt(data) {
  const buf = Buffer.from(data, 'base64')
  const iv  = buf.slice(0, 12)
  const tag = buf.slice(12, 28)
  const enc = buf.slice(28)
  const key = crypto.scryptSync(SECRET, 'salt', 32)
  const d   = crypto.createDecipheriv('aes-256-gcm', key, iv)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8')
}

// GET vault file — owner only
router.get('/:repo/{*filepath}', (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ error: 'Vault files — owner only' })
  const filePath = join('./storage/vault', req.params.repo, req.params.filepath || '')
  if (!existsSync(filePath)) return res.status(404).json({ error: 'File not found' })
  const content = readFileSync(filePath, 'utf8')
  res.json({ content, watermark: `VLT-${req.user.id}-${Date.now()}` })
})

export default router
