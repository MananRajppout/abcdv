import { Router } from 'express'
import { getMany, getOne } from '../db/index.js'

const router = Router()

function toCSV(rows) {
  if (!rows.length) return ''
  const headers = Object.keys(rows[0])
  const lines = [headers.join(',')]
  rows.forEach(row => {
    lines.push(headers.map(h => {
      const v = row[h] == null ? '' : String(row[h])
      return v.includes(',') || v.includes('"') || v.includes('\n')
        ? '"' + v.replace(/"/g, '""') + '"' : v
    }).join(','))
  })
  return lines.join('\n')
}

// GET /api/export/:type?format=csv|json&repo=x
router.get('/:type', async (req, res) => {
  try {
    const { type } = req.params
    const { format = 'csv', repo } = req.query
    let rows = [], filename = type

    if (type === 'repos') {
      rows = await getMany('SELECT name,description,visibility,commits,last_push,created_at FROM repos ORDER BY created_at DESC')
      filename = 'pom-vault-repos'
    } else if (type === 'commits') {
      let sql = 'SELECT id,repo,message,author,file_count,created_at FROM commits WHERE 1=1'
      const p = []
      if (repo) { sql += ' AND repo=$1'; p.push(repo) }
      sql += ' ORDER BY created_at DESC'
      rows = await getMany(sql, p)
      filename = repo ? `${repo}-commits` : 'pom-vault-commits'
    } else if (type === 'audit') {
      if (req.user.role !== 'owner') return res.status(403).json({ error: 'Owner only' })
      rows = await getMany('SELECT event,user_email,repo,detail,ip,created_at FROM audit_log ORDER BY created_at DESC LIMIT 1000')
      filename = 'pom-vault-audit-log'
    } else if (type === 'chats') {
      rows = await getMany('SELECT title,source,repo,message_count,created_at FROM chats ORDER BY created_at DESC')
      filename = 'pom-vault-chats'
    } else if (type === 'notes') {
      let sql = 'SELECT title,type,repo,created_at,updated_at FROM notes WHERE 1=1'
      const p = []
      if (repo) { sql += ' AND repo=$1'; p.push(repo) }
      sql += ' ORDER BY updated_at DESC'
      rows = await getMany(sql, p)
      filename = repo ? `${repo}-notes` : 'pom-vault-notes'
    } else {
      return res.status(400).json({ error: 'Unknown export type: ' + type })
    }

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json')
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.json"`)
      return res.send(JSON.stringify(rows, null, 2))
    }

    res.setHeader('Content-Type', 'text/csv')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`)
    res.send(toCSV(rows))
  } catch (err) { res.status(500).json({ error: err.message }) }
})

export default router
