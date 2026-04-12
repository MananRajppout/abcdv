import { query } from './index.js'
import 'dotenv/config'

async function migrate() {
  console.log('🔄 Running API keys migration...')

  await query(`
    CREATE TABLE IF NOT EXISTS dev_api_keys (
      id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name        TEXT NOT NULL,
      key_hash    TEXT NOT NULL,
      key_prefix  TEXT NOT NULL,
      repos       JSONB DEFAULT '[]',
      perms       JSONB DEFAULT '["read","push"]',
      ip_lock     JSONB DEFAULT '[]',
      expires_at  TIMESTAMPTZ,
      last_used   TIMESTAMPTZ,
      use_count   INTEGER DEFAULT 0,
      revoked     BOOLEAN DEFAULT false,
      created_at  TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ dev_api_keys table')

  await query(`
    CREATE TABLE IF NOT EXISTS key_usage_log (
      id          SERIAL PRIMARY KEY,
      key_id      TEXT REFERENCES dev_api_keys(id) ON DELETE CASCADE,
      action      TEXT,
      repo        TEXT,
      ip          TEXT,
      created_at  TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ key_usage_log table')

  console.log('\n🎉 API keys migration complete!\n')
  process.exit(0)
}

migrate().catch(err => {
  console.error('❌ Migration failed:', err.message)
  process.exit(1)
})
