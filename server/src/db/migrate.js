// Run once to create all tables: node src/db/migrate.js
import { query } from './index.js'
import bcrypt from 'bcryptjs'
import 'dotenv/config'

async function migrate() {
  console.log('🔄 Running migrations...')

  // Users table
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      email       TEXT UNIQUE NOT NULL,
      password    TEXT NOT NULL,
      name        TEXT NOT NULL,
      role        TEXT NOT NULL DEFAULT 'developer',
      created_at  TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ users table')

  // Repos table
  await query(`
    CREATE TABLE IF NOT EXISTS repos (
      id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      name        TEXT UNIQUE NOT NULL,
      description TEXT DEFAULT '',
      visibility  TEXT DEFAULT 'private',
      commits     INT DEFAULT 0,
      last_push   TIMESTAMPTZ,
      created_at  TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ repos table')

  // Commits/log table
  await query(`
    CREATE TABLE IF NOT EXISTS commits (
      id          TEXT PRIMARY KEY,
      repo        TEXT NOT NULL REFERENCES repos(name) ON DELETE CASCADE,
      message     TEXT NOT NULL,
      branch      TEXT DEFAULT 'main',
      author      TEXT NOT NULL,
      author_id   TEXT,
      file_count  INT DEFAULT 0,
      created_at  TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ commits table')

  // Files table — tracks which files are in each version
  await query(`
    CREATE TABLE IF NOT EXISTS files (
      id          SERIAL PRIMARY KEY,
      repo        TEXT NOT NULL,
      commit_id   TEXT NOT NULL REFERENCES commits(id) ON DELETE CASCADE,
      path        TEXT NOT NULL,
      size        INT DEFAULT 0,
      is_vault    BOOLEAN DEFAULT FALSE,
      created_at  TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ files table')

  // Audit log table
  await query(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id          SERIAL PRIMARY KEY,
      event       TEXT NOT NULL,
      user_id     TEXT,
      user_email  TEXT,
      repo        TEXT,
      detail      TEXT,
      ip          TEXT,
      created_at  TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ audit_log table')

  // Create default owner if not exists
  const ownerPass = process.env.OWNER_PASSWORD || 'pom2026'
  const ownerHash = await bcrypt.hash(ownerPass, 10)
  const existingOwner = await query('SELECT id, password FROM users WHERE email = $1', [process.env.OWNER_EMAIL || 'ike@pom.app'])
  if (existingOwner.rows.length === 0) {
    await query(`INSERT INTO users (email, password, name, role) VALUES ($1, $2, $3, 'owner')`,
      [process.env.OWNER_EMAIL || 'ike@pom.app', ownerHash, 'Ike K.'])
  } else if (!existingOwner.rows[0].password.startsWith('$2')) {
    // Upgrade plain password to bcrypt
    await query('UPDATE users SET password=$1 WHERE email=$2', [ownerHash, process.env.OWNER_EMAIL || 'ike@pom.app'])
    console.log('✅ Owner password upgraded to bcrypt')
  }
  console.log('✅ default owner created')

  console.log('\n🎉 All migrations complete!\n')
  process.exit(0)
}

migrate().catch(err => {
  console.error('❌ Migration failed:', err.message)
  if (err.message === '' || !err.message) {
    console.error('Full error:', JSON.stringify(err, null, 2))
    console.error('Hint: Check your DATABASE_URL in server/.env')
  }
  process.exit(1)
})
