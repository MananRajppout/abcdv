'use client'
import { useEffect, useState } from 'react'
import { api, getUser } from '@/lib/api'

export default function ApiKeysPage() {
  const [keys, setKeys] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({ name:'', repos:'', expires_days:'30' })
  const [newKey, setNewKey] = useState('')
  const [creating, setCreating] = useState(false)
  const user = getUser()

  useEffect(() => {
    api('GET', '/api/keys').then(r => { if(r.ok) setKeys(r.data); setLoading(false) })
  }, [])

  async function create() {
    if (!form.name) return
    setCreating(true)
    const repos = form.repos ? form.repos.split(',').map(s=>s.trim()).filter(Boolean) : []
    const r = await api('POST', '/api/keys', {
      name: form.name, repos, perms: ['read','push'],
      expires_days: form.expires_days ? parseInt(form.expires_days) : null
    })
    if (r.ok) {
      setNewKey(r.data.plain_key)
      setKeys(p => [r.data, ...p])
      navigator.clipboard.writeText(r.data.plain_key).catch(()=>{})
    }
    setCreating(false)
  }

  async function revoke(id: string) {
    if (!confirm('Revoke this key?')) return
    await api('DELETE', `/api/keys/${id}`)
    setKeys(p => p.filter(k => k.id!==id))
  }

  if (user?.role !== 'owner') return (
    <div className="card" style={{textAlign:'center',padding:40}}>
      <div style={{fontSize:40,marginBottom:12}}>🔑</div>
      <div style={{fontSize:14,fontWeight:600}}>Owner Only</div>
    </div>
  )

  return (
    <div>
      <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:14}}>
        <div style={{flex:1,fontSize:14,fontWeight:700}}>🔑 Developer API Keys</div>
        <button className="btn btn-pri" onClick={() => { setShowCreate(!showCreate); setNewKey('') }}>+ Create Key</button>
      </div>

      {showCreate && (
        <div className="card" style={{maxWidth:500,marginBottom:14}}>
          <div style={{fontSize:12,fontWeight:700,marginBottom:12}}>Create API Key</div>
          {newKey ? (
            <div style={{background:'#22c55e10',border:'1px solid #22c55e40',borderRadius:8,padding:14}}>
              <div style={{fontSize:12,fontWeight:700,color:'var(--grn)',marginBottom:8}}>✅ Key Created — Copy it NOW</div>
              <code style={{fontFamily:'monospace',fontSize:11,background:'var(--bg3)',display:'block',padding:10,borderRadius:6,wordBreak:'break-all',color:'var(--a2)',marginBottom:8}}>{newKey}</code>
              <button className="btn btn-grn btn-sm" onClick={() => navigator.clipboard.writeText(newKey)}>📋 Copy Key</button>
            </div>
          ) : (
            <>
              <div style={{marginBottom:10}}>
                <label style={{fontSize:11,color:'var(--t2)',display:'block',marginBottom:4}}>Key Name</label>
                <input placeholder="Dev — John / CI Pipeline" value={form.name} onChange={e => setForm(p=>({...p,name:e.target.value}))} />
              </div>
              <div style={{marginBottom:10}}>
                <label style={{fontSize:11,color:'var(--t2)',display:'block',marginBottom:4}}>Repo Scope (comma-separated, empty = all repos)</label>
                <input placeholder="pom-browser, pom-seo" value={form.repos} onChange={e => setForm(p=>({...p,repos:e.target.value}))} />
              </div>
              <div style={{marginBottom:12}}>
                <label style={{fontSize:11,color:'var(--t2)',display:'block',marginBottom:4}}>Expires in days (0 = never)</label>
                <input type="number" value={form.expires_days} onChange={e => setForm(p=>({...p,expires_days:e.target.value}))} />
              </div>
              <button className="btn btn-pri btn-sm" onClick={create} disabled={creating}>{creating?'Creating...':'Create Key'}</button>
            </>
          )}
        </div>
      )}

      {loading ? <div style={{color:'var(--t3)'}}>Loading...</div> : (
        !keys.length ? (
          <div className="card" style={{textAlign:'center',padding:40}}>
            <div style={{fontSize:40,marginBottom:12}}>🔑</div>
            <div style={{fontSize:14,fontWeight:600,marginBottom:8}}>No API Keys yet</div>
            <div style={{fontSize:12,color:'var(--t2)'}}>Issue scoped keys to developers and programs.</div>
          </div>
        ) : (
          <div className="card" style={{padding:0,overflow:'hidden'}}>
            <table>
              <thead><tr><th>Name</th><th>Key</th><th>Repos</th><th>Calls</th><th>Last Used</th><th>Expires</th><th></th></tr></thead>
              <tbody>
                {keys.map(k => {
                  const repos = Array.isArray(k.repos) ? k.repos : JSON.parse(k.repos||'[]')
                  return (
                    <tr key={k.id}>
                      <td style={{fontWeight:600}}>{k.name}</td>
                      <td><code style={{fontFamily:'monospace',fontSize:10,color:'var(--a2)'}}>{k.key_prefix}</code></td>
                      <td style={{fontSize:10}}>{repos.length ? repos.join(', ') : 'All repos'}</td>
                      <td style={{fontFamily:'monospace'}}>{k.use_count||0}</td>
                      <td style={{fontSize:10,color:'var(--t3)'}}>{k.last_used ? new Date(k.last_used).toLocaleDateString() : 'Never'}</td>
                      <td style={{fontSize:10,color:'var(--t3)'}}>{k.expires_at ? new Date(k.expires_at).toLocaleDateString() : 'Never'}</td>
                      <td><button className="btn btn-red btn-sm" onClick={() => revoke(k.id)}>Revoke</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )
      )}
    </div>
  )
}
