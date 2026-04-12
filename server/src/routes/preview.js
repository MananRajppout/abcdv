import { Router } from 'express'
import { query, getOne } from '../db/index.js'
import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync, copyFileSync, readdirSync, statSync } from 'fs'
import { join, dirname, extname } from 'path'
import { execSync } from 'child_process'

const router = Router()
const STORAGE = process.env.STORAGE_PATH || './storage'
const PREVIEW_DIR = join(STORAGE, 'previews')

// ── HELPERS ───────────────────────────────────────────────────────────
function saveMeta(repo, data) {
  const dir = join(PREVIEW_DIR, repo)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ ...data, updated: new Date() }))
}

function readMeta(repo) {
  const p = join(PREVIEW_DIR, repo, 'meta.json')
  try { return JSON.parse(readFileSync(p, 'utf8')) } catch(e) { return {} }
}

function detectType(pkg) {
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  if (deps.next)           return 'nextjs'
  if (deps.vite)           return 'vite'
  if (deps['react-scripts']) return 'cra'
  if (deps.react)          return 'react-vite' // assume vite for react without explicit
  return null
}

function ensureNextConfig(buildDir) {
  // Read existing config and patch it to add output:export if not present
  const cfgJs  = join(buildDir, 'next.config.js')
  const cfgMjs = join(buildDir, 'next.config.mjs')
  const cfgTs  = join(buildDir, 'next.config.ts')

  for (const cfgPath of [cfgJs, cfgMjs, cfgTs]) {
    if (existsSync(cfgPath)) {
      let content = readFileSync(cfgPath, 'utf8')
      if (content.includes("output: 'export'") || content.includes('output: "export"')) {
        return // already has it
      }
      // Inject output: 'export' into existing config
      content = content.replace(
        /const\s+nextConfig\s*=\s*\{/,
        "const nextConfig = {\n  output: 'export',\n  trailingSlash: true,"
      )
      // If that didn't work (different config format), prepend a comment and patch
      if (!content.includes("output: 'export'")) {
        content = "// Auto-patched by POM Vault for static export\n" + content
        content = content.replace(/module\.exports\s*=\s*\{/, "module.exports = {\n  output: 'export',\n  trailingSlash: true,")
        content = content.replace(/export\s+default\s+\{/, "export default {\n  output: 'export',\n  trailingSlash: true,")
      }
      writeFileSync(cfgPath, content)
      return
    }
  }
  // No config exists — create one
  writeFileSync(join(buildDir, 'next.config.mjs'),
    "const nextConfig = { output: 'export', trailingSlash: true, images: { unoptimized: true } }\nexport default nextConfig\n")
}

// ── GET STATUS ────────────────────────────────────────────────────────
router.get('/:repo/status', async (req, res) => {
  try {
    const meta = readMeta(req.params.repo)
    const indexPath = join(PREVIEW_DIR, req.params.repo, 'dist', 'index.html')
    res.json({
      built: existsSync(indexPath),
      building: meta.building || false,
      error: meta.error || null,
      stderr: meta.stderr || null,
      built_at: meta.built_at || null,
      type: meta.type || null,
      commit: meta.commit || null,
      preview_url: existsSync(indexPath) ? `/previews/${req.params.repo}/` : null
    })
  } catch(err) { res.status(500).json({ error: err.message }) }
})

// ── BUILD ─────────────────────────────────────────────────────────────
router.post('/:repo/build', async (req, res) => {
  const repo = req.params.repo
  try {
    const repoLatest = join(STORAGE, 'repos', repo, 'latest')
    if (!existsSync(repoLatest)) {
      return res.status(404).json({ error: 'No files pushed yet — run: pom push "message"' })
    }

    const pkgPath = join(repoLatest, 'package.json')
    if (!existsSync(pkgPath)) {
      return res.status(400).json({ error: 'No package.json found. This must be a React/Next.js/Vite project.' })
    }

    let pkg
    try { pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) } catch(e) {
      return res.status(400).json({ error: 'package.json is invalid JSON: ' + e.message })
    }

    const type = detectType(pkg)
    if (!type) {
      return res.status(400).json({
        error: 'Project not detected as React/Next.js/Vite. Needs react, next, vite, or react-scripts in dependencies.'
      })
    }

    // Mark as building
    saveMeta(repo, { building: true, type, started_at: new Date() })

    // Respond immediately — build runs async
    res.json({ ok: true, type, message: `${type} build started — check status every few seconds` })

    // === ASYNC BUILD ===
    setImmediate(async () => {
      const buildDir = join(PREVIEW_DIR, repo, 'src')
      const outDist  = join(PREVIEW_DIR, repo, 'dist')
      try {
        // Clean and copy source files
        if (existsSync(buildDir)) rmSync(buildDir, { recursive: true })
        mkdirSync(buildDir, { recursive: true })
        execSync(`cp -r "${repoLatest}/." "${buildDir}/"`, { timeout: 30000 })

        // Install dependencies
        execSync('npm install --legacy-peer-deps --prefer-offline 2>&1', {
          cwd: buildDir, timeout: 120000,
          stdio: 'pipe',
          env: { ...process.env, CI: 'false', NODE_ENV: 'production' }
        })

        let buildCmd, distDir

        if (type === 'nextjs') {
          ensureNextConfig(buildDir)
          buildCmd = 'npx next build'
          distDir  = 'out'
        } else if (type === 'vite' || type === 'react-vite') {
          buildCmd = pkg.scripts?.build ? 'npm run build' : 'npx vite build'
          distDir  = 'dist'
          // Ensure vite config has correct base path
          const viteConfig = join(buildDir, 'vite.config.js')
          const viteConfigTs = join(buildDir, 'vite.config.ts')
          for (const vc of [viteConfig, viteConfigTs]) {
            if (existsSync(vc)) {
              let cfg = readFileSync(vc, 'utf8')
              if (!cfg.includes('base:')) {
                cfg = cfg.replace('defineConfig({', `defineConfig({\n  base: '/previews/${repo}/',`)
                writeFileSync(vc, cfg)
              }
              break
            }
          }
          // If no vite config, create one with correct base
          if (!existsSync(viteConfig) && !existsSync(viteConfigTs)) {
            writeFileSync(viteConfig,
              `import { defineConfig } from 'vite'\nimport react from '@vitejs/plugin-react'\nexport default defineConfig({ base: '/previews/${repo}/', plugins: [react()] })\n`)
          }
        } else if (type === 'cra') {
          buildCmd = 'npm run build'
          distDir  = 'build'
        }

        execSync(buildCmd, {
          cwd: buildDir, timeout: 300000,
          stdio: 'pipe',
          env: {
            ...process.env, CI: 'false', NODE_ENV: 'production',
            PUBLIC_URL: `/previews/${repo}`,
            NEXT_PUBLIC_BASE_PATH: `/previews/${repo}`
          }
        })

        // Move dist to output
        const builtDist = join(buildDir, distDir)
        if (!existsSync(builtDist)) throw new Error(`Build output not found at ${distDir}/`)
        if (existsSync(outDist)) rmSync(outDist, { recursive: true })
        execSync(`cp -r "${builtDist}" "${outDist}"`)

        const commitR = await getOne(
          'SELECT message FROM commits WHERE repo=$1 ORDER BY created_at DESC LIMIT 1',
          [repo]
        )

        saveMeta(repo, {
          building: false, type,
          built_at: new Date(),
          commit: commitR?.message || 'latest',
          preview_url: `/previews/${repo}/`
        })

        await query(
          'INSERT INTO audit_log (event,user_id,user_email,repo,detail) VALUES ($1,$2,$3,$4,$5)',
          ['PREVIEW_BUILD', req.user?.id, req.user?.email, repo, `Built ${type} — /previews/${repo}/`]
        ).catch(() => {})

      } catch(e) {
        const stderr = (e.stderr || e.stdout || '').toString().slice(0, 2000)
        saveMeta(repo, {
          building: false,
          error: e.message.slice(0, 500),
          stderr
        })
      }
    })

  } catch(err) { res.status(500).json({ error: err.message }) }
})

// ── DELETE BUILD ──────────────────────────────────────────────────────
router.delete('/:repo', (req, res) => {
  const p = join(PREVIEW_DIR, req.params.repo)
  try {
    if (existsSync(p)) rmSync(p, { recursive: true })
    res.json({ ok: true })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

export default router
