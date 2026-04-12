import { query } from './index.js'
import 'dotenv/config'

async function migrateMerge() {
  console.log('🔄 Running merge migrations...')

  await query(`
    CREATE TABLE IF NOT EXISTS merge_sessions (
      id            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      repo          TEXT NOT NULL,
      program       TEXT NOT NULL,
      status        TEXT DEFAULT 'pending',
      file_count    INTEGER DEFAULT 0,
      source_refs   JSONB DEFAULT '[]',
      created_by    TEXT,
      created_at    TIMESTAMPTZ DEFAULT NOW(),
      completed_at  TIMESTAMPTZ,
      notes         TEXT
    )
  `)
  console.log('✅ merge_sessions')

  await query(`
    CREATE TABLE IF NOT EXISTS merge_files (
      id            SERIAL PRIMARY KEY,
      session_id    TEXT NOT NULL REFERENCES merge_sessions(id) ON DELETE CASCADE,
      filename      TEXT NOT NULL,
      source_label  TEXT,
      chat_ref      TEXT,
      content       TEXT NOT NULL,
      size_bytes    INTEGER,
      sections      JSONB DEFAULT '[]',
      functions     JSONB DEFAULT '[]',
      features      JSONB DEFAULT '[]',
      css_classes   JSONB DEFAULT '[]',
      uploaded_at   TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ merge_files')

  await query(`
    CREATE TABLE IF NOT EXISTS program_inventory (
      id            SERIAL PRIMARY KEY,
      repo          TEXT NOT NULL,
      program       TEXT NOT NULL,
      item_type     TEXT NOT NULL,
      item_key      TEXT NOT NULL,
      item_label    TEXT,
      first_seen_in TEXT,
      last_seen_in  TEXT,
      present_in    JSONB DEFAULT '[]',
      missing_in    JSONB DEFAULT '[]',
      content       TEXT,
      chat_ref      TEXT,
      session_id    TEXT,
      created_at    TIMESTAMPTZ DEFAULT NOW(),
      updated_at    TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(repo, program, item_type, item_key)
    )
  `)
  console.log('✅ program_inventory')

  await query(`
    CREATE TABLE IF NOT EXISTS merge_outputs (
      id            SERIAL PRIMARY KEY,
      session_id    TEXT NOT NULL REFERENCES merge_sessions(id) ON DELETE CASCADE,
      content       TEXT NOT NULL,
      size_bytes    INTEGER,
      sections_merged INTEGER DEFAULT 0,
      functions_merged INTEGER DEFAULT 0,
      features_merged INTEGER DEFAULT 0,
      source_summary  JSONB DEFAULT '{}',
      created_at    TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ merge_outputs')

  await query(`
    CREATE TABLE IF NOT EXISTS doc_updates (
      id            SERIAL PRIMARY KEY,
      session_id    TEXT,
      repo          TEXT NOT NULL,
      doc_type      TEXT NOT NULL,
      note_id       TEXT,
      change_summary TEXT,
      chat_ref      TEXT,
      updated_at    TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ doc_updates')

  console.log('\n🎉 Merge migrations complete!\n')
  process.exit(0)
}

migrateMerge().catch(err => {
  console.error('❌ Migration failed:', err.message)
  process.exit(1)
})
