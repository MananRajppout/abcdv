import { Router } from 'express'
import { writeFileSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { query } from '../db/index.js'

const router = Router()
const STORAGE = process.env.STORAGE_PATH || './storage'

router.post('/:repo', async (req, res) => {
  try {
    const { repo } = req.params
    const { files, message, branch } = req.body
    if (!files || !message) return res.status(400).json({ error: 'files and message required' })

    const { rows: repoRows } = await query('SELECT * FROM repos WHERE name=$1', [repo])
    if (!repoRows.length) return res.status(404).json({ error: `Repo '${repo}' not found — run: pom repo create ${repo}` })

    const versionId = `v${Date.now()}`
    const repoPath  = join(STORAGE, 'repos', repo, 'latest')
    const verPath   = join(STORAGE, 'repos', repo, 'versions', versionId)

    mkdirSync(repoPath, { recursive: true })
    mkdirSync(verPath,  { recursive: true })

    const VAULT_PATTERNS = [/\.env$/, /private-/, /\.key$/, /\.pem$/, /secret/i]
    const fileRecords = []

    for (const [filePath, content] of Object.entries(files)) {
      const isVault = VAULT_PATTERNS.some(p => p.test(filePath))
      if (isVault) {
        const vaultPath = join(STORAGE, 'vault', repo, filePath)
        mkdirSync(dirname(vaultPath), { recursive: true })
        writeFileSync(vaultPath, content)
      } else {
        const fullPath = join(repoPath, filePath)
        mkdirSync(dirname(fullPath), { recursive: true })
        writeFileSync(fullPath, content)
        const snapPath = join(verPath, filePath)
        mkdirSync(dirname(snapPath), { recursive: true })
        writeFileSync(snapPath, content)
      }
      fileRecords.push({ path: filePath, size: Buffer.byteLength(content||''), isVault })
    }

    const fileCount = fileRecords.length
    const requireApproval = process.env.REQUIRE_PUSH_APPROVAL !== 'false'
    const isOwner = req.user.role === 'owner'
    const commitStatus = (!requireApproval || isOwner) ? 'approved' : 'pending'

    // Insert commit
    await query(
      `INSERT INTO commits (id,repo,message,branch,author,author_id,file_count,status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [versionId, repo, message, branch||'main',
       req.user.name||req.user.email, req.user.id, fileCount, commitStatus]
    )

    for (const f of fileRecords) {
      await query(
        `INSERT INTO files (repo,commit_id,path,size,is_vault) VALUES ($1,$2,$3,$4,$5)`,
        [repo, versionId, f.path, f.size, f.isVault]
      )
    }

    // If owner or no approval required → approve immediately
    if (commitStatus === 'approved') {
      await query(`UPDATE repos SET commits=commits+1, last_push=NOW() WHERE name=$1`, [repo])
    } else {
      // Create pending approval record
      await query(
        `INSERT INTO push_approvals (commit_id,repo,author_id,author_email,message,file_count,diff_summary)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [versionId, repo, req.user.id, req.user.email, message, fileCount,
         JSON.stringify({ files: fileRecords.map(f => f.path) })]
      )
    }

    await query(
      `INSERT INTO audit_log (event,user_id,user_email,repo,detail) VALUES ($1,$2,$3,$4,$5)`,
      ['PUSH', req.user.id, req.user.email, repo,
       `${fileCount} files — "${message}" — ${versionId} — status:${commitStatus}`]
    )

    try {
      const { broadcast } = await import('../events/broadcast.js')
      broadcast('push', { repo, message, author: req.user.name||req.user.email, files: fileCount, versionId, status: commitStatus })
    } catch(e) {}

    if (commitStatus === 'pending') {
      return res.json({
        ok: true, versionId, filesStored: fileCount,
        status: 'pending_approval',
        message: `✅ Push received — waiting for admin approval (${fileCount} files in ${repo})`
      })
    }

    res.json({ ok: true, versionId, filesStored: fileCount, status: 'approved',
      message: `✅ Pushed ${fileCount} files to ${repo}` })

  } catch(err) {
    console.error(err)
    res.status(500).json({ error: err.message })
  }
})

export default router
