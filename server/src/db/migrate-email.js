import { query } from './index.js'
import 'dotenv/config'

async function migrate() {
  console.log('🔄 Running email migrations...')

  await query(`
    CREATE TABLE IF NOT EXISTS email_accounts (
      id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      user_id     TEXT NOT NULL,
      label       TEXT NOT NULL,
      type        TEXT NOT NULL CHECK(type IN ('imap','gmail','outlook','manual')),
      email       TEXT NOT NULL,
      config      JSONB DEFAULT '{}',
      last_sync   TIMESTAMPTZ,
      status      TEXT DEFAULT 'active',
      created_at  TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ email_accounts')

  await query(`
    CREATE TABLE IF NOT EXISTS emails (
      id            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      account_id    TEXT REFERENCES email_accounts(id) ON DELETE CASCADE,
      message_id    TEXT,
      subject       TEXT,
      sender_name   TEXT,
      sender_email  TEXT,
      recipients    JSONB DEFAULT '[]',
      body_text     TEXT,
      body_html     TEXT,
      received_at   TIMESTAMPTZ,
      folder        TEXT DEFAULT 'INBOX',
      has_attachments BOOLEAN DEFAULT false,
      raw_headers   JSONB DEFAULT '{}',
      imported_at   TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(account_id, message_id)
    )
  `)
  console.log('✅ emails')

  await query(`
    CREATE TABLE IF NOT EXISTS email_extracts (
      id            SERIAL PRIMARY KEY,
      email_id      TEXT REFERENCES emails(id) ON DELETE CASCADE,
      type          TEXT NOT NULL CHECK(type IN ('link','concept','attachment','contact','date','phone','address')),
      value         TEXT NOT NULL,
      context       TEXT,
      confidence    FLOAT DEFAULT 1.0,
      created_at    TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ email_extracts')

  await query(`
    CREATE TABLE IF NOT EXISTS whiteboard_items (
      id            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      email_id      TEXT REFERENCES emails(id) ON DELETE SET NULL,
      extract_id    INTEGER REFERENCES email_extracts(id) ON DELETE SET NULL,
      type          TEXT NOT NULL,
      title         TEXT NOT NULL,
      content       TEXT,
      source        TEXT,
      assigned_to   TEXT,
      program       TEXT,
      status        TEXT DEFAULT 'new',
      color         TEXT DEFAULT '#4f6ef7',
      pos_x         INTEGER DEFAULT 0,
      pos_y         INTEGER DEFAULT 0,
      tags          JSONB DEFAULT '[]',
      created_at    TIMESTAMPTZ DEFAULT NOW(),
      updated_at    TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ whiteboard_items')

  await query(`
    CREATE TABLE IF NOT EXISTS email_attachments (
      id            SERIAL PRIMARY KEY,
      email_id      TEXT REFERENCES emails(id) ON DELETE CASCADE,
      filename      TEXT,
      content_type  TEXT,
      size          INTEGER,
      content       TEXT,
      created_at    TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  console.log('✅ email_attachments')

  console.log('\n🎉 Email migrations complete!\n')
  process.exit(0)
}

migrate().catch(err => {
  console.error('❌ Migration failed:', err.message)
  process.exit(1)
})
