#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'fs'
import { join, relative, dirname } from 'path'
import { fileURLToPath } from 'url'
import https from 'https'
import http from 'http'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CONFIG_FILE = join(process.env.HOME || process.env.USERPROFILE || '.', '.pom-config.json')
const STAGE_FILE  = '.pom-stage.json'

// ── CONFIG ─────────────────────────────────────────────────────────
function loadConfig() {
  if (!existsSync(CONFIG_FILE)) return {}
  return JSON.parse(readFileSync(CONFIG_FILE, 'utf8'))
}
function saveConfig(c) { writeFileSync(CONFIG_FILE, JSON.stringify(c, null, 2)) }

function loadStage() {
  if (!existsSync(STAGE_FILE)) return { files: [] }
  return JSON.parse(readFileSync(STAGE_FILE, 'utf8'))
}
function saveStage(s) { writeFileSync(STAGE_FILE, JSON.stringify(s, null, 2)) }

// ── HTTP CLIENT ─────────────────────────────────────────────────────
async function api(method, path, body, config) {
  const cfg = config || loadConfig()
  const url = new URL(path, cfg.server || 'http://localhost:4001')
  const isHttps = url.protocol === 'https:'
  const mod = isHttps ? https : http

  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null
    const opts = {
      hostname: url.hostname,
      port: url.port || (isHttps ? 443 : 80),
      path: url.pathname + url.search,
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}),
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {})
      }
    }
    const req = mod.request(opts, res => {
      let out = ''
      res.on('data', d => out += d)
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(out) })
        } catch { resolve({ status: res.statusCode, data: out }) }
      })
    })
    req.on('error', reject)
    if (data) req.write(data)
    req.end()
  })
}

// ── READ FILES RECURSIVELY ──────────────────────────────────────────
function readFiles(dir, ignore = ['.pom-stage.json', 'node_modules', '.git', '.env']) {
  const files = {}
  function walk(current) {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (ignore.some(i => entry.name === i || entry.name.startsWith('.'))) continue
      const full = join(current, entry.name)
      const rel  = relative(dir, full)
      if (entry.isDirectory()) walk(full)
      else {
        try { files[rel] = readFileSync(full, 'utf8') } catch {}
      }
    }
  }
  walk(dir)
  return files
}

// ── COLORS ─────────────────────────────────────────────────────────
const c = {
  green:  t => `\x1b[32m${t}\x1b[0m`,
  red:    t => `\x1b[31m${t}\x1b[0m`,
  yellow: t => `\x1b[33m${t}\x1b[0m`,
  blue:   t => `\x1b[34m${t}\x1b[0m`,
  bold:   t => `\x1b[1m${t}\x1b[0m`,
  dim:    t => `\x1b[2m${t}\x1b[0m`,
  cyan:   t => `\x1b[36m${t}\x1b[0m`,
}

// ── COMMANDS ────────────────────────────────────────────────────────
const commands = {

  // pom login
  async login(args) {
    const server = args[0] || 'http://localhost:4001'
    const readline = await import('readline')
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    const ask = q => new Promise(r => rl.question(q, r))

    console.log(c.bold('\n🔒 POM Vault Login'))
    console.log(c.dim(`Server: ${server}\n`))
    const email    = await ask('Email: ')
    const password = await ask('Password: ')
    rl.close()

    const res = await api('POST', '/api/auth/login', { email, password }, { server })
    if (res.status !== 200) {
      console.log(c.red(`\n✗ Login failed: ${res.data.error}`))
      process.exit(1)
    }
    saveConfig({ server, token: res.data.token, user: res.data.user })
    console.log(c.green(`\n✅ Logged in as ${res.data.user.name} (${res.data.user.role})`))
    console.log(c.dim(`Token saved to ${CONFIG_FILE}\n`))
  },

  // pom logout
  logout() {
    saveConfig({})
    console.log(c.green('✅ Logged out'))
  },

  // pom whoami
  whoami() {
    const cfg = loadConfig()
    if (!cfg.token) { console.log(c.red('Not logged in. Run: pom login')); return }
    console.log(c.bold('\nLogged in as:'))
    console.log(`  Name:   ${cfg.user?.name || '—'}`)
    console.log(`  Email:  ${cfg.user?.email || '—'}`)
    console.log(`  Role:   ${cfg.user?.role || '—'}`)
    console.log(`  Server: ${cfg.server || '—'}\n`)
  },

  // pom add . or pom add file.js
  add(args) {
    const target = args[0] || '.'
    const stage  = loadStage()

    if (target === '.') {
      const files = Object.keys(readFiles(process.cwd()))
      stage.files = [...new Set([...stage.files, ...files])]
      saveStage(stage)
      console.log(c.green(`\n✅ Staged ${files.length} files`))
      files.slice(0, 10).forEach(f => console.log(c.dim(`   + ${f}`)))
      if (files.length > 10) console.log(c.dim(`   ... and ${files.length - 10} more`))
    } else {
      if (!stage.files.includes(target)) stage.files.push(target)
      saveStage(stage)
      console.log(c.green(`✅ Staged: ${target}`))
    }
    console.log(c.dim(`\nNext: pom commit "your message"\n`))
  },

  // pom status
  status() {
    const stage = loadStage()
    const repo  = loadStage().repo || c.yellow('(no repo set — run: pom repo use <name>)')
    console.log(c.bold('\nPOM Vault Status'))
    console.log(`Repo: ${repo}`)
    console.log(`\nStaged files: ${c.green(stage.files.length)}`)
    stage.files.forEach(f => console.log(c.dim(`  + ${f}`)))
    if (stage.files.length === 0) console.log(c.dim('  Nothing staged. Run: pom add .'))
    console.log()
  },

  // pom commit "message"
  async commit(args) {
    const message = args.join(' ')
    if (!message) { console.log(c.red('Usage: pom commit "your message"')); return }

    const stage = loadStage()
    const repo  = stage.repo
    if (!repo) { console.log(c.red('No repo set. Run: pom repo use <name>')); return }
    if (!stage.files.length) { console.log(c.yellow('Nothing staged. Run: pom add .')); return }

    // Read staged files from disk
    const allFiles  = readFiles(process.cwd())
    const toCommit  = {}
    for (const f of stage.files) {
      if (allFiles[f] !== undefined) toCommit[f] = allFiles[f]
    }

    console.log(c.bold(`\n📦 Committing to ${repo}...`))
    console.log(c.dim(`   Files: ${Object.keys(toCommit).length}`))
    console.log(c.dim(`   Message: ${message}\n`))

    const res = await api('POST', `/api/push/${repo}`, { files: toCommit, message, branch: stage.branch || 'main' })

    if (res.status !== 200) {
      console.log(c.red(`✗ Failed: ${res.data.error}`))
      return
    }

    saveStage({ ...stage, files: [] })
    console.log(c.green(`✅ Committed! Version: ${res.data.versionId}`))
    console.log(c.dim(`   ${res.data.filesStored} files stored in POM Vault\n`))
  },

  // pom push (alias for add . + commit)
  async push(args) {
    const message = args.join(' ') || 'pom push'
    const stage   = loadStage()
    const repo    = stage.repo

    if (!repo) { console.log(c.red('No repo set. Run: pom repo use <name>')); return }

    console.log(c.bold(`\n🚀 Pushing to POM Vault → ${repo}`))

    const files = readFiles(process.cwd())
    console.log(c.dim(`   Reading ${Object.keys(files).length} files...`))

    const res = await api('POST', `/api/push/${repo}`, { files, message, branch: stage.branch || 'main' })

    if (res.status !== 200) {
      console.log(c.red(`\n✗ Push failed: ${res.data.error}`))
      return
    }

    console.log(c.green(`\n✅ Pushed successfully!`))
    console.log(`   Version:  ${c.cyan(res.data.versionId)}`)
    console.log(`   Files:    ${res.data.filesStored}`)
    console.log(`   Message:  ${message}\n`)
  },

  // pom pull
  async pull(args) {
    const stage   = loadStage()
    const repo    = args[0] || stage.repo
    const version = args[1] || ''

    if (!repo) { console.log(c.red('Usage: pom pull <repo> [version]')); return }

    console.log(c.bold(`\n⬇️  Pulling from POM Vault → ${repo}${version ? ` @ ${version}` : ''}`))

    const url = `/api/pull/${repo}${version ? `?version=${version}` : ''}`
    const res = await api('GET', url)

    if (res.status !== 200) {
      console.log(c.red(`✗ Pull failed: ${res.data.error}`))
      return
    }

    const { files } = res.data
    let written = 0
    for (const [filePath, content] of Object.entries(files)) {
      const full = join(process.cwd(), filePath)
      const dir  = dirname(full)
      const { mkdirSync } = await import('fs')
      mkdirSync(dir, { recursive: true })
      writeFileSync(full, content)
      written++
    }

    console.log(c.green(`\n✅ Pulled ${written} files from ${repo}`))
    console.log(c.dim(`   Written to: ${process.cwd()}\n`))
  },

  // pom log
  async log(args) {
    const stage = loadStage()
    const repo  = args[0] || stage.repo || ''

    const url = repo ? `/api/log/${repo}` : '/api/log'
    const res = await api('GET', url)

    if (res.status !== 200) { console.log(c.red(`✗ ${res.data.error}`)); return }

    const commits = repo ? res.data.commits : res.data
    console.log(c.bold(`\n📋 POM Vault Log${repo ? ` — ${repo}` : ''}\n`))

    if (!commits.length) { console.log(c.dim('  No commits yet\n')); return }

    commits.forEach((commit, i) => {
      const ts = new Date(commit.timestamp).toLocaleString()
      console.log(`${c.cyan(commit.id)}  ${c.bold(commit.message)}`)
      console.log(c.dim(`  By: ${commit.author}  |  Repo: ${commit.repo}  |  Files: ${commit.files}  |  ${ts}`))
      if (i < commits.length - 1) console.log()
    })
    console.log()
  },

  // pom repo ...
  async repo(args) {
    const sub = args[0]

    if (sub === 'list' || !sub) {
      const res = await api('GET', '/api/repos')
      console.log(c.bold('\n📦 POM Vault Repositories\n'))
      if (!res.data.length) { console.log(c.dim('  No repos yet. Run: pom repo create <name>\n')); return }
      res.data.forEach(r => {
        console.log(`  ${c.cyan(r.name.padEnd(20))} ${c.dim(r.description || '')}  ${r.commits || 0} commits`)
      })
      console.log()
      return
    }

    if (sub === 'create') {
      const name = args[1]
      if (!name) { console.log(c.red('Usage: pom repo create <name>')); return }
      const res = await api('POST', '/api/repos', { name, description: args.slice(2).join(' ') })
      if (res.status !== 201) { console.log(c.red(`✗ ${res.data.error}`)); return }
      console.log(c.green(`\n✅ Created repo: ${name}`))
      console.log(c.dim(`Run: pom repo use ${name}\n`))
      return
    }

    if (sub === 'use') {
      const name = args[1]
      if (!name) { console.log(c.red('Usage: pom repo use <name>')); return }
      const stage = loadStage()
      saveStage({ ...stage, repo: name })
      console.log(c.green(`\n✅ Now using repo: ${name}`))
      console.log(c.dim(`Run: pom add . then pom commit "message"\n`))
      return
    }

    if (sub === 'delete') {
      const name = args[1]
      if (!name) { console.log(c.red('Usage: pom repo delete <name>')); return }
      const res = await api('DELETE', `/api/repos/${name}`)
      if (res.status !== 200) { console.log(c.red(`✗ ${res.data.error}`)); return }
      console.log(c.green(`\n✅ Deleted repo: ${name}\n`))
      return
    }

    console.log(c.red(`Unknown subcommand: ${sub}`))
    console.log('Available: pom repo list | create <name> | use <name> | delete <name>')
  },

  // pom help
  help() {
    console.log(`
${c.bold('POM Vault CLI — Your private code vault')}
${c.dim('Completely separate from GitHub. Your code, your server.')}

${c.bold('Setup')}
  pom login [server]          Login to POM Vault (default: localhost:4001)
  pom logout                  Clear session
  pom whoami                  Show current user

${c.bold('Repositories')}
  pom repo list               List all repos
  pom repo create <name>      Create a new repo
  pom repo use <name>         Set active repo for this folder
  pom repo delete <name>      Delete a repo

${c.bold('Code Management')}
  pom add .                   Stage all files in current folder
  pom add <file>              Stage a specific file
  pom status                  Show staged files
  pom commit "message"        Commit staged files to vault
  pom push "message"          Add all + commit in one step
  pom pull [repo] [version]   Pull latest files from vault
  pom log [repo]              Show commit history

${c.bold('Examples')}
  ${c.dim('# First time setup')}
  pom login
  pom repo create pom-browser
  pom repo use pom-browser

  ${c.dim('# Daily workflow')}
  pom push "feat: add AI panel"

  ${c.dim('# Or step by step')}
  pom add .
  pom commit "fix: WebRTC block"
  pom log
`)
  }
}

// ── MAIN ───────────────────────────────────────────────────────────
const [,, cmd, ...args] = process.argv

if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
  commands.help()
} else if (commands[cmd]) {
  Promise.resolve(commands[cmd](args)).catch(err => {
    console.error(c.red(`\n✗ Error: ${err.message}`))
    if (err.code === 'ECONNREFUSED') {
      console.log(c.yellow('\nIs POM Vault server running?'))
      console.log(c.dim('Start it with: npm run dev (in the server folder)\n'))
    }
  })
} else {
  console.log(c.red(`\nUnknown command: ${cmd}`))
  console.log(`Run ${c.bold('pom help')} to see all commands\n`)
}
