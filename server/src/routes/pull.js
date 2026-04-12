import { Router } from 'express'
import { readFileSync, existsSync, readdirSync, statSync } from 'fs'
import { join } from 'path'
import { query } from '../db/index.js'

const router = Router()
const STORAGE = process.env.STORAGE_PATH || './storage'

function readDirRecursive(dir, base) {
  const files = {}
  if (!existsSync(dir)) return files
  try {
    readdirSync(dir).forEach(name => {
      const full = join(dir, name)
      const rel  = base ? base + '/' + name : name
      try {
        const stat = statSync(full)
        if (stat.isDirectory()) {
          Object.assign(files, readDirRecursive(full, rel))
        } else {
          try { files[rel] = readFileSync(full, 'utf8') } catch(e) {}
        }
      } catch(e) {}
    })
  } catch(e) {}
  return files
}

router.get('/:repo', async (req, res) => {
  try {
    const { repo } = req.params
    const repoPath = join(STORAGE, 'repos', repo, 'latest')
    const files = readDirRecursive(repoPath, '')

    // Log the pull/download
    await query(
      `INSERT INTO download_log (user_id,user_email,repo,file_path,action,ip)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [req.user.id, req.user.email, repo, 'latest', 'pull',
       req.headers['x-forwarded-for'] || req.ip || '']
    ).catch(() => {}) // non-fatal

    res.json({ repo, files, fileCount: Object.keys(files).length })
  } catch(err) {
    res.status(500).json({ error: err.message })
  }
})

export default router
