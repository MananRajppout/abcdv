import { Router } from 'express'
import { query, getOne, getMany } from '../db/index.js'
import Imap from 'imap'
import { simpleParser } from 'mailparser'
import { google } from 'googleapis'
// Note: fetch is built into Node 18+ — no import needed

const router = Router()

// ── EXTRACT HELPERS ───────────────────────────────────────────────────
function extractLinks(text) {
  const urls = []
  const re = /https?:\/\/[^\s<>"{}|\\^`\[\]]+/gi
  let m
  while ((m = re.exec(text)) !== null) {
    const url = m[0].replace(/[.,;!?)]+$/, '')
    if (!urls.includes(url)) urls.push(url)
  }
  return urls
}

function extractConcepts(text) {
  const concepts = []
  // Research keywords / topics
  const patterns = [
    /(?:research|study|report|analysis|data|survey|whitepaper|guide|tutorial|case study)\s+(?:on|about|regarding)?\s+([A-Z][^.!?\n]{5,60})/gi,
    /(?:^|\n)#+\s+(.+)/gm,
    /(?:key (?:insight|finding|takeaway|point|concept|topic))s?:?\s*([^.!?\n]{10,80})/gi,
  ]
  patterns.forEach(re => {
    let m
    while ((m = re.exec(text)) !== null) {
      if (m[1] && m[1].trim().length > 5) concepts.push(m[1].trim())
    }
  })
  // Extract capitalized phrases (likely topics/names)
  const capRe = /\b([A-Z][a-z]+ (?:[A-Z][a-z]+ ?){1,4})\b/g
  let m
  while ((m = capRe.exec(text)) !== null) {
    if (!concepts.includes(m[1])) concepts.push(m[1])
  }
  return [...new Set(concepts)].slice(0, 20)
}

function extractContacts(from, body) {
  const contacts = []
  const emailRe = /[\w.+-]+@[\w-]+\.[a-z]{2,}/gi
  let m
  while ((m = emailRe.exec(body || ''))) {
    if (!contacts.includes(m[0])) contacts.push(m[0])
  }
  if (from && !contacts.includes(from)) contacts.unshift(from)
  return contacts.slice(0, 10)
}

function extractDates(text) {
  const dates = []
  const re = /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}|\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2}/gi
  let m
  while ((m = re.exec(text))) {
    if (!dates.includes(m[0])) dates.push(m[0])
  }
  return dates.slice(0, 5)
}

async function processAndSaveEmail(accountId, parsed) {
  const msgId = parsed.messageId || (parsed.subject + parsed.date?.toISOString())
  if (!msgId) return null

  // Check duplicate
  const existing = await getOne('SELECT id FROM emails WHERE account_id=$1 AND message_id=$2', [accountId, msgId])
  if (existing) return existing.id

  const bodyText = parsed.text || ''
  const bodyHtml = parsed.html || ''

  // Save email
  const r = await query(`
    INSERT INTO emails (account_id, message_id, subject, sender_name, sender_email, recipients, body_text, body_html, received_at, has_attachments)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [
      accountId, msgId,
      parsed.subject || '(no subject)',
      parsed.from?.value?.[0]?.name || '',
      parsed.from?.value?.[0]?.address || '',
      JSON.stringify((parsed.to?.value || []).map(v => v.address)),
      bodyText.slice(0, 50000),
      bodyHtml.slice(0, 100000),
      parsed.date || new Date(),
      parsed.attachments?.length > 0
    ]
  )
  const emailId = r.rows[0].id

  // Save attachments
  if (parsed.attachments?.length) {
    for (const att of parsed.attachments) {
      await query(`INSERT INTO email_attachments (email_id, filename, content_type, size, content) VALUES ($1,$2,$3,$4,$5)`,
        [emailId, att.filename, att.contentType, att.size, att.content?.toString('base64')?.slice(0,500000)])
    }
  }

  // Extract everything
  const links = extractLinks(bodyText + ' ' + bodyHtml)
  const concepts = extractConcepts(bodyText)
  const contacts = extractContacts(parsed.from?.value?.[0]?.address, bodyText)
  const dates = extractDates(bodyText)

  for (const link of links) {
    await query('INSERT INTO email_extracts (email_id,type,value,context) VALUES ($1,$2,$3,$4)',
      [emailId, 'link', link.slice(0,2000), bodyText.substring(Math.max(0,bodyText.indexOf(link)-50), bodyText.indexOf(link)+100).slice(0,200)])
  }
  for (const concept of concepts) {
    await query('INSERT INTO email_extracts (email_id,type,value) VALUES ($1,$2,$3)', [emailId, 'concept', concept.slice(0,500)])
  }
  for (const contact of contacts) {
    await query('INSERT INTO email_extracts (email_id,type,value) VALUES ($1,$2,$3)', [emailId, 'contact', contact])
  }
  for (const date of dates) {
    await query('INSERT INTO email_extracts (email_id,type,value) VALUES ($1,$2,$3)', [emailId, 'date', date])
  }

  // Auto-add to whiteboard
  await query(`INSERT INTO whiteboard_items (email_id, type, title, content, source, status, color)
    VALUES ($1,'email',$2,$3,$4,'new','#4f6ef7')`,
    [emailId, (parsed.subject||'(no subject)').slice(0,200), bodyText.slice(0,500), parsed.from?.value?.[0]?.address||''])

  return emailId
}

// ── ACCOUNTS ──────────────────────────────────────────────────────────
router.get('/accounts', async (req, res) => {
  try {
    const accounts = await getMany('SELECT id,label,type,email,status,last_sync,created_at FROM email_accounts WHERE user_id=$1 ORDER BY created_at DESC', [req.user.id])
    res.json(accounts)
  } catch(err) { res.status(500).json({error:err.message}) }
})

router.post('/accounts', async (req, res) => {
  try {
    const { label, type, email, config } = req.body
    if (!label||!type||!email) return res.status(400).json({error:'label, type, email required'})
    const r = await query(`INSERT INTO email_accounts (user_id,label,type,email,config) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [req.user.id, label, type, email, JSON.stringify(config||{})])
    res.status(201).json(r.rows[0])
  } catch(err) { res.status(500).json({error:err.message}) }
})

router.delete('/accounts/:id', async (req, res) => {
  try {
    await query('DELETE FROM email_accounts WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id])
    res.json({deleted:true})
  } catch(err) { res.status(500).json({error:err.message}) }
})

// ── IMAP SYNC ─────────────────────────────────────────────────────────
router.post('/accounts/:id/sync', async (req, res) => {
  try {
    const account = await getOne('SELECT * FROM email_accounts WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id])
    if (!account) return res.status(404).json({error:'Account not found'})

    if (account.type === 'imap') {
      const cfg = account.config
      const imap = new Imap({
        user: cfg.user || account.email,
        password: cfg.password,
        host: cfg.host || 'imap.gmail.com',
        port: cfg.port || 993,
        tls: true,
        tlsOptions: { rejectUnauthorized: false },
        connTimeout: 10000,
        authTimeout: 5000
      })

      const emails = await new Promise((resolve, reject) => {
        let results = []
        imap.once('ready', () => {
          imap.openBox('INBOX', true, (err, box) => {
            if (err) { imap.end(); reject(err); return }
            const limit = req.body.limit || 50
            const total = box.messages.total
            const start = Math.max(1, total - limit + 1)
            const fetch = imap.seq.fetch(start + ':' + total, { bodies: '', struct: true })
            fetch.on('message', (msg) => {
              let chunks = []
              msg.on('body', (stream) => { stream.on('data', d => chunks.push(d)) })
              msg.once('end', () => { results.push(Buffer.concat(chunks)) })
            })
            fetch.once('error', reject)
            fetch.once('end', () => { imap.end(); resolve(results) })
          })
        })
        imap.once('error', reject)
        imap.connect()
      })

      let saved = 0
      for (const raw of emails) {
        try {
          const parsed = await simpleParser(raw)
          const id = await processAndSaveEmail(account.id, parsed)
          if (id) saved++
        } catch(e) {}
      }

      await query('UPDATE email_accounts SET last_sync=NOW() WHERE id=$1', [account.id])
      res.json({ synced: saved, total: emails.length })

    } else if (account.type === 'gmail') {
      const cfg = account.config
      const oauth2Client = new google.auth.OAuth2(cfg.client_id, cfg.client_secret, cfg.redirect_uri)
      oauth2Client.setCredentials({ refresh_token: cfg.refresh_token })
      const gmail = google.gmail({ version: 'v1', auth: oauth2Client })

      const list = await gmail.users.messages.list({ userId: 'me', maxResults: req.body.limit || 50 })
      const messages = list.data.messages || []
      let saved = 0

      for (const msg of messages) {
        try {
          const full = await gmail.users.messages.get({ userId: 'me', id: msg.id, format: 'raw' })
          const raw = Buffer.from(full.data.raw, 'base64')
          const parsed = await simpleParser(raw)
          const id = await processAndSaveEmail(account.id, parsed)
          if (id) saved++
        } catch(e) {}
      }

      await query('UPDATE email_accounts SET last_sync=NOW() WHERE id=$1', [account.id])
      res.json({ synced: saved, total: messages.length })

    } else if (account.type === 'outlook') {
      // Microsoft Graph API
      const cfg = account.config
      const tokenRes = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: cfg.client_id,
          client_secret: cfg.client_secret,
          refresh_token: cfg.refresh_token,
          grant_type: 'refresh_token',
          scope: 'https://graph.microsoft.com/Mail.Read offline_access'
        })
      })
      const tokenData = await tokenRes.json()
      if (!tokenData.access_token) return res.status(401).json({ error: 'Outlook auth failed: ' + (tokenData.error_description || 'check credentials') })

      const msgRes = await fetch('https://graph.microsoft.com/v1.0/me/messages?$top=' + (req.body.limit||50) + '&$select=id,subject,from,toRecipients,body,receivedDateTime,hasAttachments', {
        headers: { Authorization: 'Bearer ' + tokenData.access_token }
      })
      const msgData = await msgRes.json()
      const messages = msgData.value || []
      let saved = 0

      for (const msg of messages) {
        try {
          // Convert Graph API format to parseable format
          const fakeEmail = `From: ${msg.from?.emailAddress?.name||''} <${msg.from?.emailAddress?.address||''}>\nTo: ${(msg.toRecipients||[]).map(r=>r.emailAddress?.address).join(', ')}\nSubject: ${msg.subject||''}\nDate: ${msg.receivedDateTime}\nMessage-ID: ${msg.id}\n\n${msg.body?.content||''}`
          const parsed = await simpleParser(Buffer.from(fakeEmail))
          const id = await processAndSaveEmail(account.id, parsed)
          if (id) saved++
        } catch(e) {}
      }

      await query('UPDATE email_accounts SET last_sync=NOW() WHERE id=$1', [account.id])
      res.json({ synced: saved, total: messages.length })

    } else if (account.type === 'manual') {
      res.json({ synced: 0, total: 0, message: 'Manual accounts import via paste — use /import endpoint' })
    } else {
      res.status(400).json({ error: 'Unknown account type: ' + account.type })
    }
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// ── MANUAL PASTE IMPORT ───────────────────────────────────────────────
router.post('/accounts/:id/import', async (req, res) => {
  try {
    const account = await getOne('SELECT * FROM email_accounts WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id])
    if (!account) return res.status(404).json({error:'Account not found'})
    const { raw } = req.body
    if (!raw) return res.status(400).json({error:'raw email content required'})
    const parsed = await simpleParser(Buffer.from(raw))
    const id = await processAndSaveEmail(account.id, parsed)
    await query('UPDATE email_accounts SET last_sync=NOW() WHERE id=$1', [account.id])
    res.json({ saved: !!id, email_id: id })
  } catch(err) { res.status(500).json({error:err.message}) }
})

// ── EMAILS LIST ───────────────────────────────────────────────────────
router.get('/emails', async (req, res) => {
  try {
    const { account_id, search, limit = 100 } = req.query
    let sql = `SELECT e.*, ea.label as account_label, ea.type as account_type,
      (SELECT COUNT(*) FROM email_extracts WHERE email_id=e.id) as extract_count
      FROM emails e JOIN email_accounts ea ON ea.id=e.account_id WHERE ea.user_id=$1`
    const params = [req.user.id]
    let p = 2
    if (account_id) { sql += ` AND e.account_id=$${p++}`; params.push(account_id) }
    if (search) { sql += ` AND (e.subject ILIKE $${p} OR e.sender_email ILIKE $${p} OR e.body_text ILIKE $${p})`; params.push('%'+search+'%'); p++ }
    sql += ` ORDER BY e.received_at DESC LIMIT $${p}`; params.push(parseInt(limit))
    res.json(await getMany(sql, params))
  } catch(err) { res.status(500).json({error:err.message}) }
})

router.get('/emails/:id', async (req, res) => {
  try {
    const email = await getOne(`SELECT e.*, ea.label as account_label FROM emails e JOIN email_accounts ea ON ea.id=e.account_id WHERE e.id=$1 AND ea.user_id=$2`, [req.params.id, req.user.id])
    if (!email) return res.status(404).json({error:'Email not found'})
    const extracts = await getMany('SELECT * FROM email_extracts WHERE email_id=$1 ORDER BY type,id', [req.params.id])
    const attachments = await getMany('SELECT id,filename,content_type,size FROM email_attachments WHERE email_id=$1', [req.params.id])
    res.json({ ...email, extracts, attachments })
  } catch(err) { res.status(500).json({error:err.message}) }
})

// ── WHITEBOARD ────────────────────────────────────────────────────────
router.get('/whiteboard', async (req, res) => {
  try {
    const { program, status } = req.query
    let sql = `SELECT w.*, e.subject as email_subject, e.sender_email FROM whiteboard_items w
      LEFT JOIN emails e ON e.id=w.email_id
      LEFT JOIN email_accounts ea ON ea.id=e.account_id
      WHERE (ea.user_id=$1 OR w.email_id IS NULL)`
    const params = [req.user.id]
    let p = 2
    if (program) { sql += ` AND w.program=$${p++}`; params.push(program) }
    if (status) { sql += ` AND w.status=$${p++}`; params.push(status) }
    sql += ' ORDER BY w.created_at DESC'
    res.json(await getMany(sql, params))
  } catch(err) { res.status(500).json({error:err.message}) }
})

router.post('/whiteboard', async (req, res) => {
  try {
    const { type, title, content, source, program, color, tags } = req.body
    if (!title) return res.status(400).json({error:'title required'})
    const r = await query(`INSERT INTO whiteboard_items (type,title,content,source,program,color,tags) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [type||'note', title, content||'', source||'', program||null, color||'#4f6ef7', JSON.stringify(tags||[])])
    res.status(201).json(r.rows[0])
  } catch(err) { res.status(500).json({error:err.message}) }
})

router.patch('/whiteboard/:id', async (req, res) => {
  try {
    const { program, status, color, pos_x, pos_y, title, content, assigned_to } = req.body
    await query(`UPDATE whiteboard_items SET
      program=COALESCE($1,program), status=COALESCE($2,status), color=COALESCE($3,color),
      pos_x=COALESCE($4,pos_x), pos_y=COALESCE($5,pos_y), title=COALESCE($6,title),
      content=COALESCE($7,content), assigned_to=COALESCE($8,assigned_to), updated_at=NOW()
      WHERE id=$9`,
      [program, status, color, pos_x, pos_y, title, content, assigned_to, req.params.id])
    res.json({ ok: true })
  } catch(err) { res.status(500).json({error:err.message}) }
})

router.delete('/whiteboard/:id', async (req, res) => {
  try {
    await query('DELETE FROM whiteboard_items WHERE id=$1', [req.params.id])
    res.json({ deleted: true })
  } catch(err) { res.status(500).json({error:err.message}) }
})

// ── DISTRIBUTE to program ─────────────────────────────────────────────
router.post('/whiteboard/:id/distribute', async (req, res) => {
  try {
    const { program, note } = req.body
    if (!program) return res.status(400).json({error:'program required'})
    const item = await getOne('SELECT * FROM whiteboard_items WHERE id=$1', [req.params.id])
    if (!item) return res.status(404).json({error:'Item not found'})

    await query('UPDATE whiteboard_items SET program=$1, status=$2, updated_at=NOW() WHERE id=$3', [program, 'distributed', req.params.id])

    // Also create a note in the notes system for that program
    await query(`INSERT INTO notes (title, content, type, repo, tags) VALUES ($1,$2,$3,$4,$5)`,
      [
        item.title.slice(0,200),
        (note ? note + '\n\n' : '') + (item.content||''),
        'note',
        program,
        JSON.stringify(['email-import','whiteboard'])
      ])

    // Log to audit
    await query('INSERT INTO audit_log (event,user_id,user_email,repo,detail) VALUES ($1,$2,$3,$4,$5)',
      ['EMAIL_DISTRIBUTE', req.user.id, req.user.email, program, 'Distributed: ' + item.title.slice(0,100)])

    res.json({ ok: true, program })
  } catch(err) { res.status(500).json({error:err.message}) }
})

// ── BULK DISTRIBUTE ───────────────────────────────────────────────────
router.post('/whiteboard/bulk-distribute', async (req, res) => {
  try {
    const { ids, program } = req.body
    if (!ids?.length || !program) return res.status(400).json({error:'ids and program required'})
    for (const id of ids) {
      await query('UPDATE whiteboard_items SET program=$1,status=$2,updated_at=NOW() WHERE id=$3', [program, 'distributed', id])
    }
    res.json({ ok: true, count: ids.length, program })
  } catch(err) { res.status(500).json({error:err.message}) }
})

// ── GOOGLE OAUTH FLOW ─────────────────────────────────────────────────
router.get('/gmail/auth-url', async (req, res) => {
  try {
    const { client_id, client_secret, redirect_uri } = req.query
    if (!client_id || !client_secret) return res.status(400).json({error:'client_id and client_secret required'})
    const oauth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uri || 'http://localhost:4001/api/email/gmail/callback')
    const url = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: ['https://www.googleapis.com/auth/gmail.readonly'],
      prompt: 'consent'
    })
    res.json({ url })
  } catch(err) { res.status(500).json({error:err.message}) }
})

router.get('/gmail/callback', async (req, res) => {
  const { code } = req.query
  res.send('<html><body style="font-family:system-ui;padding:40px;background:#08090d;color:#e2e4ed"><h2>✅ Gmail Connected</h2><p>Copy this code into POM Vault:</p><pre style="background:#161b24;padding:16px;border-radius:8px;word-break:break-all">' + code + '</pre><p>Paste it in the Gmail account setup in Vault.</p></body></html>')
})

router.post('/gmail/exchange-code', async (req, res) => {
  try {
    const { client_id, client_secret, redirect_uri, code } = req.body
    const oauth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uri || 'http://localhost:4001/api/email/gmail/callback')
    const { tokens } = await oauth2Client.getToken(code)
    res.json({ refresh_token: tokens.refresh_token, access_token: tokens.access_token })
  } catch(err) { res.status(500).json({error:'Token exchange failed: ' + err.message}) }
})

export default router
