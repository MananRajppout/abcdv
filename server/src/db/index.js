import pg from 'pg'
import 'dotenv/config'

const { Pool } = pg

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 10000
})

pool.on('connect', () => console.log('✅ PostgreSQL connected'))
pool.on('error', (err) => console.error('PostgreSQL error:', err.message))

// Warm up connection with retry (handles Neon cold starts)
;(async () => {
  for (let i = 1; i <= 3; i++) {
    try {
      await pool.query('SELECT 1')
      return
    } catch (e) {
      console.log(`⏳ DB connection attempt ${i}/3 failed: ${e.message}`)
      if (i < 3) await new Promise(r => setTimeout(r, 2000))
    }
  }
  console.error('❌ DB connection failed after 3 attempts')
})()

export async function query(sql, params = []) {
  const client = await pool.connect()
  try {
    const result = await client.query(sql, params)
    return result
  } catch (err) {
    console.error('Query error:', err.message)
    console.error('SQL:', sql)
    throw err
  } finally {
    client.release()
  }
}

export async function getOne(sql, params = []) {
  const result = await query(sql, params)
  return result.rows[0] || null
}

export async function getMany(sql, params = []) {
  const result = await query(sql, params)
  return result.rows
}

export { pool }
export default pool
