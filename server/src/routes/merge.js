import { Router } from 'express'
import multer from 'multer'
import { query, getOne, getMany } from '../db/index.js'
import https from 'https'


function callClaude(system, user) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
      max_tokens: 8000,
      system: system,
      messages: [{ role: 'user', content: user }]
    })
    const opts = {
      hostname: 'api.anthropic.com',
      path: '/v1/messages',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'Content-Length': Buffer.byteLength(body)
      }
    }
    const req = https.request(opts, res => {
      let data = ''
      res.on('data', d => data += d)
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data)
          if (parsed.error) return reject(new Error(parsed.error.message))
          resolve(parsed.content?.[0]?.text || '')
        } catch(e) { reject(e) }
      })
    })
    req.on('error', reject)
    req.write(body)
    req.end()
  })
}

const router = Router()
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024, files: 20 } })

// ── HTML PARSER — extracts all meaningful pieces from an HTML file ────
function parseHTML(content, filename) {
  const sections = []
  const functions = []
  const features = []
  const cssClasses = []

  // Extract sections by id/data-section
  const sectionRe = /(?:id|data-section)="([^"]+)"/g
  let m
  while ((m = sectionRe.exec(content)) !== null) {
    const id = m[1]
    if (id && !id.startsWith('_') && id.length > 2) sections.push(id)
  }

  // Extract JS function names
  const fnRe = /function\s+(\w+)\s*\(/g
  while ((m = fnRe.exec(content)) !== null) {
    functions.push(m[1])
  }
  // Arrow functions assigned to vars
  const arrowRe = /(?:var|let|const)\s+(\w+)\s*=\s*(?:async\s+)?\(/g
  while ((m = arrowRe.exec(content)) !== null) {
    functions.push(m[1])
  }
  // async functions
  const asyncRe = /async\s+function\s+(\w+)/g
  while ((m = asyncRe.exec(content)) !== null) {
    if (!functions.includes(m[1])) functions.push(m[1])
  }

  // Extract feature cards / feature titles
  const featureRe = /(?:class="[^"]*card[^"]*"[^>]*>[\s\S]{0,200}?<(?:h[1-6]|div)[^>]*>([^<]{3,80})<\/(?:h[1-6]|div)>)/g
  while ((m = featureRe.exec(content)) !== null) {
    const title = m[1].trim().replace(/\s+/g, ' ')
    if (title.length > 3 && title.length < 80 && !title.includes('{') && !features.includes(title)) {
      features.push(title)
    }
  }

  // Extract CSS class names defined in <style>
  const styleMatch = content.match(/<style[^>]*>([\s\S]*?)<\/style>/i)
  if (styleMatch) {
    const cssRe = /\.([a-zA-Z_-][a-zA-Z0-9_-]*)\s*\{/g
    while ((m = cssRe.exec(styleMatch[1])) !== null) {
      cssClasses.push(m[1])
    }
  }

  // Extract nav tabs / menu items
  const tabRe = /(?:tab|nav|menu)[^>]*>([^<]{2,40})<\//gi
  while ((m = tabRe.exec(content)) !== null) {
    const label = m[1].trim()
    if (label.length > 1 && label.length < 40 && !label.includes('{')) {
      if (!features.includes('TAB:'+label)) features.push('TAB:'+label)
    }
  }

  return {
    filename,
    size: content.length,
    sections: [...new Set(sections)],
    functions: [...new Set(functions)],
    features: [...new Set(features)],
    cssClasses: [...new Set(cssClasses)],
    lineCount: content.split('\n').length
  }
}

// ── SESSIONS ──────────────────────────────────────────────────────────

// GET all sessions for a repo
router.get('/sessions', async (req, res) => {
  try {
    const { repo } = req.query
    let sql = `SELECT ms.*, COUNT(mf.id) as file_count,
      (SELECT created_at FROM merge_outputs mo WHERE mo.session_id = ms.id ORDER BY created_at DESC LIMIT 1) as last_output
      FROM merge_sessions ms
      LEFT JOIN merge_files mf ON mf.session_id = ms.id
      WHERE 1=1`
    const params = []
    if (repo) { sql += ' AND ms.repo = $1'; params.push(repo) }
    sql += ' GROUP BY ms.id ORDER BY ms.created_at DESC LIMIT 50'
    res.json(await getMany(sql, params))
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// POST create session
router.post('/sessions', async (req, res) => {
  try {
    const { repo, program, notes } = req.body
    if (!repo || !program) return res.status(400).json({ error: 'repo and program required' })
    const r = await query(
      'INSERT INTO merge_sessions (repo, program, notes, created_by) VALUES ($1,$2,$3,$4) RETURNING *',
      [repo, program, notes || null, req.user?.name || 'owner']
    )
    res.status(201).json(r.rows[0])
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// GET single session with files and inventory
router.get('/sessions/:id', async (req, res) => {
  try {
    const session = await getOne('SELECT * FROM merge_sessions WHERE id = $1', [req.params.id])
    if (!session) return res.status(404).json({ error: 'Not found' })
    const files = await getMany('SELECT id, filename, source_label, chat_ref, size_bytes, sections, functions, features, css_classes, uploaded_at FROM merge_files WHERE session_id = $1 ORDER BY uploaded_at ASC', [req.params.id])
    const output = await getOne('SELECT * FROM merge_outputs WHERE session_id = $1 ORDER BY created_at DESC LIMIT 1', [req.params.id])
    const inventory = await getMany('SELECT * FROM program_inventory WHERE repo = $1 AND program = $2 ORDER BY item_type, item_key', [session.repo, session.program])
    res.json({ session, files, output, inventory })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── UPLOAD FILES ──────────────────────────────────────────────────────
router.post('/sessions/:id/upload', upload.array('files', 20), async (req, res) => {
  try {
    const session = await getOne('SELECT * FROM merge_sessions WHERE id = $1', [req.params.id])
    if (!session) return res.status(404).json({ error: 'Session not found' })

    const uploaded = []
    const chatRef = req.body.chat_ref || null
    const sourceLabel = req.body.source_label || null

    for (const file of req.files) {
      const content = file.buffer.toString('utf8')
      const parsed = parseHTML(content, file.originalname)

      const r = await query(
        `INSERT INTO merge_files (session_id, filename, source_label, chat_ref, content, size_bytes, sections, functions, features, css_classes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, filename, size_bytes, uploaded_at`,
        [req.params.id, file.originalname, sourceLabel, chatRef, content,
         content.length, JSON.stringify(parsed.sections), JSON.stringify(parsed.functions),
         JSON.stringify(parsed.features), JSON.stringify(parsed.cssClasses)]
      )
      uploaded.push({ ...r.rows[0], parsed })

      // Update program inventory — never forget anything
      for (const [type, items] of [['section', parsed.sections], ['function', parsed.functions], ['feature', parsed.features], ['css_class', parsed.cssClasses]]) {
        for (const item of items) {
          await query(
            `INSERT INTO program_inventory (repo, program, item_type, item_key, item_label, first_seen_in, last_seen_in, present_in, chat_ref, session_id)
             VALUES ($1,$2,$3,$4,$5,$6,$6,jsonb_build_array($6),$7,$8)
             ON CONFLICT (repo, program, item_type, item_key) DO UPDATE SET
               last_seen_in = $6,
               present_in = (
                 SELECT jsonb_agg(DISTINCT elem)
                 FROM (SELECT jsonb_array_elements_text(program_inventory.present_in) AS elem UNION SELECT $6) t
               ),
               chat_ref = COALESCE($7, program_inventory.chat_ref),
               updated_at = NOW()`,
            [session.repo, session.program, type, item, item, file.originalname, chatRef, req.params.id]
          )
        }
      }
    }

    // Update session file count
    await query('UPDATE merge_sessions SET file_count = (SELECT COUNT(*) FROM merge_files WHERE session_id = $1) WHERE id = $1', [req.params.id])

    res.json({ uploaded: uploaded.length, files: uploaded })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── ALSO add Vault DB version as a file ──────────────────────────────
router.post('/sessions/:id/add-vault', async (req, res) => {
  try {
    const session = await getOne('SELECT * FROM merge_sessions WHERE id = $1', [req.params.id])
    if (!session) return res.status(404).json({ error: 'Session not found' })

    // Get latest file from vault for this repo
    const vaultFile = await getOne(
      `SELECT f.path, f.content FROM files f
       JOIN commits c ON c.id = f.commit_id
       JOIN repos r ON r.id = c.repo_id
       WHERE r.name = $1 AND f.path LIKE '%.html'
       ORDER BY c.created_at DESC LIMIT 1`,
      [session.repo]
    )

    if (!vaultFile) return res.status(404).json({ error: 'No HTML file in Vault for ' + session.repo })

    const content = vaultFile.content
    const parsed = parseHTML(content, 'vault-current.html')

    const r = await query(
      `INSERT INTO merge_files (session_id, filename, source_label, chat_ref, content, size_bytes, sections, functions, features, css_classes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, filename, size_bytes, uploaded_at`,
      [req.params.id, 'vault-current.html', 'Vault DB (current)', 'vault', content,
       content.length, JSON.stringify(parsed.sections), JSON.stringify(parsed.functions),
       JSON.stringify(parsed.features), JSON.stringify(parsed.cssClasses)]
    )

    await query('UPDATE merge_sessions SET file_count = (SELECT COUNT(*) FROM merge_files WHERE session_id = $1) WHERE id = $1', [req.params.id])
    res.json({ ok: true, file: r.rows[0], parsed })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── DIFF — compute what each file has vs others + inventory ──────────
router.get('/sessions/:id/diff', async (req, res) => {
  try {
    const session = await getOne('SELECT * FROM merge_sessions WHERE id = $1', [req.params.id])
    if (!session) return res.status(404).json({ error: 'Not found' })
    const files = await getMany('SELECT * FROM merge_files WHERE session_id = $1 ORDER BY uploaded_at ASC', [req.params.id])
    const inventory = await getMany('SELECT * FROM program_inventory WHERE repo = $1 AND program = $2', [session.repo, session.program])

    // Build union of all items across all files
    const allItems = { section: new Set(), function: new Set(), feature: new Set(), css_class: new Set() }
    files.forEach(f => {
      ;['sections','functions','features','css_classes'].forEach((k, i) => {
        const type = ['section','function','feature','css_class'][i]
        const arr = typeof f[k] === 'string' ? JSON.parse(f[k]) : (f[k] || [])
        arr.forEach(item => allItems[type].add(item))
      })
    })

    // Also add everything from inventory (persistent memory)
    inventory.forEach(inv => { allItems[inv.item_type]?.add(inv.item_key) })

    // For each file, compute what it has and what it's missing
    const matrix = files.map(f => {
      const has = { section: new Set(), function: new Set(), feature: new Set(), css_class: new Set() }
      ;['sections','functions','features','css_classes'].forEach((k, i) => {
        const type = ['section','function','feature','css_class'][i]
        const arr = typeof f[k] === 'string' ? JSON.parse(f[k]) : (f[k] || [])
        arr.forEach(item => has[type].add(item))
      })

      const missing = {}
      const present = {}
      for (const [type, allSet] of Object.entries(allItems)) {
        missing[type] = [...allSet].filter(item => !has[type].has(item))
        present[type] = [...has[type]]
      }

      return {
        id: f.id,
        filename: f.filename,
        source_label: f.source_label,
        chat_ref: f.chat_ref,
        size_bytes: f.size_bytes,
        present,
        missing,
        totalPresent: Object.values(present).flat().length,
        totalMissing: Object.values(missing).flat().length
      }
    })

    // Summary: everything that appears in at least one file but not all files
    const onlyInSome = {}
    for (const [type, allSet] of Object.entries(allItems)) {
      onlyInSome[type] = [...allSet].filter(item => {
        const count = files.filter(f => {
          const k = {section:'sections',function:'functions',feature:'features',css_class:'css_classes'}[type]
          const arr = typeof f[k] === 'string' ? JSON.parse(f[k]) : (f[k] || [])
          return arr.includes(item)
        }).length
        return count > 0 && count < files.length
      })
    }

    res.json({ session, matrix, allItems: Object.fromEntries(Object.entries(allItems).map(([k,v])=>[k,[...v]])), onlyInSome, inventoryCount: inventory.length })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── AI MERGE — Claude reads all files and writes the combined version ─
router.post('/sessions/:id/merge', async (req, res) => {
  try {
    const session = await getOne('SELECT * FROM merge_sessions WHERE id = $1', [req.params.id])
    if (!session) return res.status(404).json({ error: 'Session not found' })
    const files = await getMany('SELECT filename, source_label, chat_ref, content, sections, functions, features FROM merge_files WHERE session_id = $1 ORDER BY uploaded_at ASC', [req.params.id])
    if (!files.length) return res.status(400).json({ error: 'No files to merge' })

    const inventory = await getMany('SELECT item_type, item_key FROM program_inventory WHERE repo = $1 AND program = $2', [session.repo, session.program])

    // Build the merge prompt — sanitized, no personal data
    const filesSummary = files.map((f, i) => {
      const secs = typeof f.sections === 'string' ? JSON.parse(f.sections) : (f.sections || [])
      const fns = typeof f.functions === 'string' ? JSON.parse(f.functions) : (f.functions || [])
      const feats = typeof f.features === 'string' ? JSON.parse(f.features) : (f.features || [])
      return `FILE ${i+1}: ${f.filename} (${f.source_label||'download'})\nSections: ${secs.join(', ')}\nFunctions: ${fns.join(', ')}\nFeatures: ${feats.slice(0,20).join(', ')}\nSize: ${f.content.length} chars`
    }).join('\n\n')

    const allInventory = inventory.map(i => `${i.item_type}:${i.item_key}`).join(', ')

    // Send all file contents to Claude for merging
    // Smart context budget: Claude Sonnet handles ~180K tokens
    // Allocate fairly across files, prioritize larger/newer files
    const TOTAL_BUDGET = 150000 // chars (~37K tokens) per file budget
    const perFileBudget = Math.floor(TOTAL_BUDGET / Math.max(files.length, 1))
    const fileContents = files.map((f, i) => {
      const content = f.content || ''
      const truncated = content.length > perFileBudget
      const preview = truncated ? content.slice(0, perFileBudget) + '\n... [truncated at ' + perFileBudget + ' chars of ' + content.length + ' total]' : content
      return `=== FILE ${i+1}: ${f.filename} (${f.source_label||'download'}${f.chat_ref ? ' · ' + f.chat_ref : ''}) ===\n${preview}`
    }).join('\n\n---\n\n')

    const systemPrompt = `You are a code merge specialist. You receive multiple versions of the same HTML program file that were generated across different sessions. Your job is to produce ONE complete merged file that includes ALL sections, functions, features, and improvements from ALL versions. Rules: 1. Never remove anything. 2. Use the most complete version of each section. 3. Keep all JS functions, CSS classes, HTML sections. 4. Output must be a complete working standalone HTML file. 5. Return ONLY the merged HTML, no explanation, no markdown, no backticks. 6. Preserve POM design system. 7. Every button functional.`

    const userPrompt = `Merge these ${files.length} versions of ${session.program} into one complete file.\n\nKNOWN INVENTORY (must all be present):\n${allInventory}\n\nFILE SUMMARIES:\n${filesSummary}\n\nFILE CONTENTS:\n${fileContents}`

    const mergedContent = await callClaude(systemPrompt, userPrompt)

    // Save merged output
    const parsed = parseHTML(mergedContent, 'merged.html')
    const r = await query(
      `INSERT INTO merge_outputs (session_id, content, size_bytes, sections_merged, functions_merged, features_merged, source_summary)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, created_at`,
      [req.params.id, mergedContent, mergedContent.length,
       parsed.sections.length, parsed.functions.length, parsed.features.length,
       JSON.stringify({ files: files.map(f => ({ filename: f.filename, source: f.source_label, chat_ref: f.chat_ref })) })]
    )

    // Mark session complete
    await query('UPDATE merge_sessions SET status = $1, completed_at = NOW() WHERE id = $2', ['completed', req.params.id])

    // Auto-update inventory with merged result
    for (const [type, items] of [['section', parsed.sections], ['function', parsed.functions], ['feature', parsed.features], ['css_class', parsed.cssClasses]]) {
      for (const item of items) {
        await query(
          `INSERT INTO program_inventory (repo, program, item_type, item_key, item_label, first_seen_in, last_seen_in, present_in, session_id)
           VALUES ($1,$2,$3,$4,$5,'merged.html','merged.html',jsonb_build_array('merged.html'),$6)
           ON CONFLICT (repo, program, item_type, item_key) DO UPDATE SET
             last_seen_in = 'merged.html',
             updated_at = NOW()`,
          [session.repo, session.program, type, item, item, req.params.id]
        )
      }
    }

    // Log doc update
    await query(
      'INSERT INTO doc_updates (session_id, repo, doc_type, change_summary) VALUES ($1,$2,$3,$4)',
      [req.params.id, session.repo, 'merge', `Merged ${files.length} files: ${files.map(f=>f.filename).join(', ')}`]
    )

    res.json({
      ok: true,
      output_id: r.rows[0].id,
      created_at: r.rows[0].created_at,
      size: mergedContent.length,
      sections: parsed.sections.length,
      functions: parsed.functions.length,
      features: parsed.features.length,
      content: mergedContent
    })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// GET merged output content
router.get('/sessions/:id/output', async (req, res) => {
  try {
    const output = await getOne('SELECT * FROM merge_outputs WHERE session_id = $1 ORDER BY created_at DESC LIMIT 1', [req.params.id])
    if (!output) return res.status(404).json({ error: 'No output yet' })
    res.json(output)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// GET inventory for a program
router.get('/inventory', async (req, res) => {
  try {
    const { repo, program, type } = req.query
    if (!repo || !program) return res.status(400).json({ error: 'repo and program required' })
    let sql = 'SELECT * FROM program_inventory WHERE repo = $1 AND program = $2'
    const params = [repo, program]
    if (type) { sql += ' AND item_type = $3'; params.push(type) }
    sql += ' ORDER BY item_type, item_key'
    res.json(await getMany(sql, params))
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// GET doc update history
router.get('/doc-updates', async (req, res) => {
  try {
    const { repo } = req.query
    let sql = 'SELECT * FROM doc_updates WHERE 1=1'
    const params = []
    if (repo) { sql += ' AND repo = $1'; params.push(repo) }
    sql += ' ORDER BY updated_at DESC LIMIT 100'
    res.json(await getMany(sql, params))
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// POST /api/merge/sessions/:id/compare-chats — compare chat code vs current program
router.post('/sessions/:id/compare-chats', async (req, res) => {
  try {
    const session = await getOne('SELECT * FROM merge_sessions WHERE id=$1', [req.params.id])
    if (!session) return res.status(404).json({ error: 'Session not found' })

    // Get current program files from disk
    const { readFileSync, existsSync, readdirSync, statSync } = await import('fs')
    const { join } = await import('path')
    const STORAGE = process.env.STORAGE_PATH || './storage'
    const latestPath = join(STORAGE, 'repos', session.repo, 'latest')

    let currentProgram = ''
    if (existsSync(latestPath)) {
      try {
        readdirSync(latestPath).forEach(f => {
          if (f.endsWith('.html')) {
            currentProgram = readFileSync(join(latestPath, f), 'utf8')
          }
        })
      } catch(e) {}
    }

    // Get code blocks from all chats linked to this repo
    const chatMessages = await getMany(
      `SELECT m.content, m.role, c.title, c.source, m.created_at
       FROM chat_messages m
       JOIN chats c ON c.id = m.chat_id
       WHERE c.repo = $1 AND m.role = 'assistant'
       ORDER BY m.created_at DESC
       LIMIT 200`,
      [session.repo]
    )

    // Extract code blocks from chat messages
    const codeBlocks = []
    chatMessages.forEach(msg => {
      const codeRe = /```(?:html|javascript|js|css)?\n([\s\S]+?)```/g
      let m
      while ((m = codeRe.exec(msg.content)) !== null) {
        const code = m[1].trim()
        if (code.length > 100) {
          codeBlocks.push({
            code: code.slice(0, 10000),
            source: msg.title,
            date: msg.created_at,
            type: code.includes('<html') || code.includes('<!DOCTYPE') ? 'html'
                  : code.includes('function ') ? 'javascript'
                  : 'other'
          })
        }
      }
    })

    if (!codeBlocks.length && !currentProgram) {
      return res.json({
        comparison: [],
        summary: 'No code blocks found in chats for this repo',
        chat_blocks: 0,
        program_lines: 0
      })
    }

    // Compare: what functions/sections are in chats but not in program?
    const currentFunctions = []
    const currentSections = []
    if (currentProgram) {
      const fnRe = /function\s+(\w+)\s*\(/g
      let m
      while ((m = fnRe.exec(currentProgram)) !== null) currentFunctions.push(m[1])
      const secRe = /id="([^"]{3,50})"/g
      while ((m = secRe.exec(currentProgram)) !== null) currentSections.push(m[1])
    }

    const comparison = []
    codeBlocks.forEach(block => {
      if (block.type !== 'html' && block.type !== 'javascript') return
      const blockFunctions = []
      const fnRe = /function\s+(\w+)\s*\(/g
      let m
      while ((m = fnRe.exec(block.code)) !== null) blockFunctions.push(m[1])

      const missingFunctions = blockFunctions.filter(f => !currentFunctions.includes(f))
      if (missingFunctions.length > 0 || block.type === 'html') {
        comparison.push({
          source: block.source,
          date: block.date,
          type: block.type,
          functions_in_chat: blockFunctions,
          functions_missing_from_program: missingFunctions,
          size: block.code.length,
          snippet: block.code.slice(0, 200)
        })
      }
    })

    res.json({
      comparison,
      summary: `Found ${codeBlocks.length} code blocks in chats. ${comparison.length} blocks have content not in current program.`,
      chat_blocks: codeBlocks.length,
      program_lines: currentProgram.split('\n').length,
      current_functions: currentFunctions.length,
      current_sections: currentSections.length
    })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

export default router
