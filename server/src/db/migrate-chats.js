import { query } from './index.js'
import 'dotenv/config'

async function migrateChats() {
  console.log('🔄 Running chat migrations...')

  // Chats table — stores any conversation from any source
  await query(`
    CREATE TABLE IF NOT EXISTS chats (
      id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      repo        TEXT,
      title       TEXT NOT NULL DEFAULT 'Untitled Chat',
      source      TEXT NOT NULL DEFAULT 'vault',
      tags        TEXT[] DEFAULT '{}',
      pinned      BOOLEAN DEFAULT FALSE,
      created_at  TIMESTAMPTZ DEFAULT NOW(),
      updated_at  TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ chats table')

  // Messages table — every message in a chat
  await query(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id          SERIAL PRIMARY KEY,
      chat_id     TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      role        TEXT NOT NULL,
      content     TEXT NOT NULL,
      model       TEXT,
      source      TEXT DEFAULT 'vault',
      created_at  TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ chat_messages table')

  // Notes table — briefs, instructions, decisions per project
  await query(`
    CREATE TABLE IF NOT EXISTS notes (
      id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      repo        TEXT,
      title       TEXT NOT NULL,
      content     TEXT NOT NULL DEFAULT '',
      type        TEXT DEFAULT 'note',
      tags        TEXT[] DEFAULT '{}',
      pinned      BOOLEAN DEFAULT FALSE,
      created_at  TIMESTAMPTZ DEFAULT NOW(),
      updated_at  TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ notes table')

  // API compare logs
  await query(`
    CREATE TABLE IF NOT EXISTS api_compares (
      id          SERIAL PRIMARY KEY,
      repo        TEXT,
      prompt      TEXT NOT NULL,
      results     JSONB NOT NULL DEFAULT '{}',
      created_at  TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ api_compares table')

  console.log('\n🎉 Chat migrations complete!\n')
  process.exit(0)
}

migrateChats().catch(err => {
  console.error('❌ Migration failed:', err.message)
  process.exit(1)
})
