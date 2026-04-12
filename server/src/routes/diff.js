import { Router } from 'express'
import { readFileSync, existsSync, readdirSync } from 'fs'
import { join } from 'path'
import { getMany, getOne } from '../db/index.js'

const router = Router()
const STORAGE = process.env.STORAGE_PATH || './storage'

// GET /api/diff/:repo — list all versions (commits) for a repo
router.get('/:repo', async (req, res) => {
  try {
    const commits = await getMany(
      'SELECT id, message, author, file_count, created_at FROM commits WHERE repo=$1 ORDER BY created_at DESC',
      [req.params.repo]
    )
    res.json({ repo: req.params.repo, commits })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// GET /api/diff/:repo/:v1/:v2 — compare two versions
router.get('/:repo/:v1/:v2', async (req, res) => {
  try {
    const { repo, v1, v2 } = req.params
    const base = join(STORAGE, 'repos', repo, 'versions')
    const p1 = join(base, v1)
    const p2 = join(base, v2)

    // Get commit info
    const c1 = await getOne('SELECT * FROM commits WHERE id=$1', [v1])
    const c2 = await getOne('SELECT * FROM commits WHERE id=$1', [v2])

    const readVersion = (vPath) => {
      if (!existsSync(vPath)) return {}
      const files = {}
      try {
        readdirSync(vPath).forEach(fname => {
          try { files[fname] = readFileSync(join(vPath, fname), 'utf8') } catch(e) {}
        })
      } catch(e) {}
      return files
    }

    const files1 = readVersion(p1)
    const files2 = readVersion(p2)

    const allFiles = new Set([...Object.keys(files1), ...Object.keys(files2)])
    const comparison = []

    allFiles.forEach(fname => {
      const content1 = files1[fname] || ''
      const content2 = files2[fname] || ''

      if (!files1[fname]) {
        comparison.push({ file: fname, status: 'added', lines_added: content2.split('\n').length, lines_removed: 0, diff: buildDiff('', content2) })
      } else if (!files2[fname]) {
        comparison.push({ file: fname, status: 'deleted', lines_added: 0, lines_removed: content1.split('\n').length, diff: buildDiff(content1, '') })
      } else if (content1 === content2) {
        comparison.push({ file: fname, status: 'unchanged', lines_added: 0, lines_removed: 0, diff: [] })
      } else {
        const diff = buildDiff(content1, content2)
        const added = diff.filter(l => l.type === 'added').length
        const removed = diff.filter(l => l.type === 'removed').length
        comparison.push({ file: fname, status: 'modified', lines_added: added, lines_removed: removed, diff })
      }
    })

    // HTML section comparison (for HTML files)
    const htmlFiles = comparison.filter(f => f.file.endsWith('.html'))
    const sectionDiff = []
    htmlFiles.forEach(f => {
      const sections1 = extractSections(files1[f.file] || '')
      const sections2 = extractSections(files2[f.file] || '')
      const allSections = new Set([...sections1, ...sections2])
      allSections.forEach(s => {
        if (!sections1.includes(s)) sectionDiff.push({ section: s, status: 'added', file: f.file })
        else if (!sections2.includes(s)) sectionDiff.push({ section: s, status: 'removed', file: f.file })
      })
    })

    res.json({
      repo, v1, v2,
      commit1: c1,
      commit2: c2,
      summary: {
        files_changed: comparison.filter(f => f.status !== 'unchanged').length,
        files_added: comparison.filter(f => f.status === 'added').length,
        files_deleted: comparison.filter(f => f.status === 'deleted').length,
        files_modified: comparison.filter(f => f.status === 'modified').length,
        lines_added: comparison.reduce((a, f) => a + f.lines_added, 0),
        lines_removed: comparison.reduce((a, f) => a + f.lines_removed, 0)
      },
      files: comparison,
      section_diff: sectionDiff
    })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

function buildDiff(old, new_) {
  const oldLines = old.split('\n')
  const newLines = new_.split('\n')
  const result = []
  // Simple line diff — LCS-based
  const maxLines = Math.max(oldLines.length, newLines.length)
  let i = 0, j = 0
  while (i < oldLines.length || j < newLines.length) {
    if (i >= oldLines.length) {
      result.push({ type: 'added', line: j + 1, content: newLines[j] }); j++
    } else if (j >= newLines.length) {
      result.push({ type: 'removed', line: i + 1, content: oldLines[i] }); i++
    } else if (oldLines[i] === newLines[j]) {
      result.push({ type: 'context', line: i + 1, content: oldLines[i] }); i++; j++
    } else {
      // Look ahead to find match
      const lookahead = 5
      let foundInNew = -1, foundInOld = -1
      for (let k = 1; k <= lookahead; k++) {
        if (j + k < newLines.length && oldLines[i] === newLines[j + k]) { foundInNew = k; break }
      }
      for (let k = 1; k <= lookahead; k++) {
        if (i + k < oldLines.length && newLines[j] === oldLines[i + k]) { foundInOld = k; break }
      }
      if (foundInNew !== -1 && (foundInOld === -1 || foundInNew <= foundInOld)) {
        for (let k = 0; k < foundInNew; k++) { result.push({ type: 'added', line: j + k + 1, content: newLines[j + k] }); j++ }
      } else if (foundInOld !== -1) {
        for (let k = 0; k < foundInOld; k++) { result.push({ type: 'removed', line: i + k + 1, content: oldLines[i + k] }); i++ }
      } else {
        result.push({ type: 'removed', line: i + 1, content: oldLines[i] }); i++
        result.push({ type: 'added', line: j + 1, content: newLines[j] }); j++
      }
    }
    if (result.length > 5000) { result.push({ type: 'truncated', content: '... diff truncated (too large)' }); break }
  }
  return result
}

function extractSections(html) {
  const sections = []
  const re = /(?:id|data-section)="([^"]+)"/g
  let m
  while ((m = re.exec(html)) !== null) {
    if (m[1].length > 2) sections.push(m[1])
  }
  return [...new Set(sections)]
}

export default router
