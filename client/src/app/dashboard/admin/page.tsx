'use client'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { initials, ROLE_COLOR, STATUS_COLOR, ALL_FEATURES } from '@/lib/utils'

type Tab = 'users' | 'pushes' | 'merges' | 'keys' | 'downloads' | 'concepts'

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>('users')
  const [counts, setCounts] = useState({ pending:0, pushes:0, merges:0 })

  useEffect(() => {
    api('GET','/api/admin/users/pending').then(r => {
      if(r.ok) setCounts(p => ({...p, pending: r.data.length}))
    })
    api('GET','/api/admin/push-approvals?status=pending').then(r => {
      if(r.ok) setCounts(p => ({...p, pushes: r.data.length}))
    })
  }, [])

  const TABS: [Tab, string, number?][] = [
    ['users','👥 Users', counts.pending],
    ['pushes','📦 Pushes', counts.pushes],
    ['merges','🔀 Merges'],
    ['keys','🔑 Keys'],
    ['downloads','📥 Downloads'],
    ['concepts','💡 Concepts'],
  ]

  return (
    <div>
      <div style={{fontSize:14,fontWeight:700,marginBottom:14}}>🔐 Admin Panel</div>
      <div style={{display:'flex',gap:2,background:'var(--bg3)',borderRadius:8,padding:3,marginBottom:14}}>
        {TABS.map(([t,label,count]) => (
          <button key={t} onClick={() => setTab(t)} style={{
            flex:1,padding:'6px 4px',borderRadius:6,border:'none',fontSize:11,fontWeight:600,cursor:'pointer',
            background:tab===t?'var(--acc)':'transparent',color:tab===t?'#fff':'var(--t2)',
            display:'flex',alignItems:'center',justifyContent:'center',gap:4
          }}>
            {label}
            {count ? <span style={{background:'#ef4444',color:'#fff',borderRadius:99,fontSize:8,padding:'1px 5px'}}>{count}</span> : null}
          </button>
        ))}
      </div>
      {tab==='users'    && <AdminUsers />}
      {tab==='pushes'   && <AdminPushes />}
      {tab==='merges'   && <AdminMerges />}
      {tab==='keys'     && <AdminKeys />}
      {tab==='downloads'&& <AdminDownloads />}
      {tab==='concepts' && <AdminConcepts />}
    </div>
  )
}

function AdminUsers() {
  const [users, setUsers] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api('GET','/api/admin/users').then(r => { if(r.ok) setUsers(r.data); setLoading(false) })
  }, [])

  async function approve(id: string) {
    const r = await api('POST', `/api/admin/users/${id}/approve`, {
      role:'developer', features: Object.keys(ALL_FEATURES)
    })
    if(r.ok) { setUsers(p => p.map(u => u.id===id ? {...u,status:'active'} : u)) }
  }

  async function reject(id: string) {
    const reason = prompt('Rejection reason (optional):')
    await api('POST', `/api/admin/users/${id}/reject`, { reason })
    setUsers(p => p.map(u => u.id===id ? {...u,status:'rejected'} : u))
  }

  const pending = users.filter(u => u.status==='pending')
  const active  = users.filter(u => u.status!=='pending')

  if (loading) return <div style={{color:'var(--t3)'}}>Loading...</div>
  return (
    <div>
      {pending.length > 0 && (
        <div style={{background:'#ef444408',border:'1px solid #ef444430',borderRadius:10,padding:12,marginBottom:14}}>
          <div style={{fontSize:11,fontWeight:700,color:'var(--red)',marginBottom:10}}>⏳ Pending Approval ({pending.length})</div>
          {pending.map(u => (
            <div key={u.id} className="card" style={{borderColor:'#ef444430',marginBottom:8}}>
              <div style={{display:'flex',alignItems:'center',gap:10}}>
                <div className="avatar">{initials(u.name)}</div>
                <div style={{flex:1}}>
                  <div style={{fontSize:12,fontWeight:700}}>{u.name}</div>
                  <div style={{fontSize:11,color:'var(--t2)'}}>{u.email}</div>
                  <div style={{fontSize:10,color:'var(--t3)'}}>{new Date(u.created_at).toLocaleString()}</div>
                </div>
                <div style={{display:'flex',gap:6}}>
                  <button className="btn btn-grn btn-sm" onClick={() => approve(u.id)}>✅ Approve</button>
                  <button className="btn btn-red btn-sm" onClick={() => reject(u.id)}>❌ Reject</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="card" style={{padding:0,overflow:'hidden'}}>
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last Login</th></tr></thead>
          <tbody>
            {active.map(u => (
              <tr key={u.id}>
                <td>
                  <div style={{display:'flex',alignItems:'center',gap:8}}>
                    <div className="avatar" style={{width:28,height:28,fontSize:10}}>{initials(u.name)}</div>
                    {u.name}
                  </div>
                </td>
                <td style={{fontSize:11,color:'var(--t2)'}}>{u.email}</td>
                <td><span className="badge" style={{background:ROLE_COLOR[u.role]+'20',color:ROLE_COLOR[u.role],borderColor:ROLE_COLOR[u.role]+'30'}}>{u.role}</span></td>
                <td><span style={{fontSize:10,fontWeight:700,color:STATUS_COLOR[u.status]||'var(--t3)'}}>{u.status}</span></td>
                <td style={{fontSize:10,color:'var(--t3)'}}>{u.last_login ? new Date(u.last_login).toLocaleDateString() : 'Never'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function AdminPushes() {
  const [pushes, setPushes] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api('GET','/api/admin/push-approvals').then(r => { if(r.ok) setPushes(r.data); setLoading(false) })
  }, [])

  async function approve(id: string) {
    await api('POST', `/api/admin/push-approvals/${id}/approve`, { note:'' })
    setPushes(p => p.map(x => x.id===id ? {...x,status:'approved'} : x))
  }
  async function reject(id: string) {
    const note = prompt('Rejection reason:') || ''
    await api('POST', `/api/admin/push-approvals/${id}/reject`, { note })
    setPushes(p => p.map(x => x.id===id ? {...x,status:'rejected'} : x))
  }

  const sc: Record<string,string> = { pending:'var(--amb)', approved:'var(--grn)', rejected:'var(--red)' }
  if (loading) return <div style={{color:'var(--t3)'}}>Loading...</div>
  if (!pushes.length) return <div className="card" style={{textAlign:'center',padding:30,color:'var(--t3)'}}>No pending pushes ✅</div>

  return (
    <div>
      {pushes.map(p => {
        const files = p.diff_summary?.files || []
        return (
          <div key={p.id} className="card" style={{borderColor:p.status==='pending'?'#f59e0b50':'var(--b)',marginBottom:10}}>
            <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:8}}>
              <div style={{flex:1}}>
                <div style={{fontSize:12,fontWeight:700}}>{p.message}</div>
                <div style={{fontSize:10,color:'var(--t2)'}}>{p.author_email} → <span style={{color:'var(--a2)',fontFamily:'monospace'}}>{p.repo}</span></div>
                <div style={{fontSize:10,color:'var(--t3)'}}>{new Date(p.created_at).toLocaleString()} · {p.file_count} files</div>
              </div>
              <span style={{fontSize:10,fontWeight:700,color:sc[p.status]}}>{p.status}</span>
            </div>
            {files.length > 0 && (
              <div style={{fontFamily:'monospace',fontSize:10,background:'var(--bg3)',borderRadius:6,padding:8,marginBottom:8}}>
                {files.slice(0,5).map((f:string) => <div key={f} style={{color:'var(--a2)'}}>+ {f}</div>)}
                {files.length>5 && <div style={{color:'var(--t3)'}}>+{files.length-5} more</div>}
              </div>
            )}
            {p.status==='pending' && (
              <div style={{display:'flex',gap:8}}>
                <button className="btn btn-grn btn-sm" onClick={() => approve(p.id)}>✅ Approve</button>
                <button className="btn btn-red btn-sm" onClick={() => reject(p.id)}>❌ Reject</button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function AdminMerges() {
  const [merges, setMerges] = useState<any[]>([])
  useEffect(() => { api('GET','/api/admin/merge-approvals').then(r => { if(r.ok) setMerges(r.data) }) }, [])
  async function approve(id: string) {
    await api('POST', `/api/admin/merge-approvals/${id}/approve`, { note:'' })
    setMerges(p => p.filter(m => m.id!==id))
  }
  if (!merges.length) return <div className="card" style={{textAlign:'center',padding:30,color:'var(--t3)'}}>No pending merges ✅</div>
  return (
    <div>
      {merges.map(m => (
        <div key={m.id} className="card" style={{borderColor:'#f59e0b50',marginBottom:8}}>
          <div style={{fontSize:12,fontWeight:700,marginBottom:4}}>{m.program||m.repo}</div>
          <div style={{fontSize:10,color:'var(--t3)',marginBottom:8}}>{new Date(m.created_at).toLocaleString()}</div>
          <button className="btn btn-grn btn-sm" onClick={() => approve(m.id)}>✅ Approve Merge</button>
        </div>
      ))}
    </div>
  )
}

function AdminKeys() {
  const [keys, setKeys] = useState<any[]>([])
  const [creating, setCreating] = useState(false)
  useEffect(() => { api('GET','/api/admin/activation-keys').then(r => { if(r.ok) setKeys(r.data) }) }, [])

  async function create() {
    const label = prompt('Label (e.g. "Dev — John Smith"):'); if (!label) return
    const role  = prompt('Role (developer/admin/viewer):', 'developer') || 'developer'
    const uses  = parseInt(prompt('Max uses (1 = single use):','1') || '1')
    const days  = parseInt(prompt('Expires in days (0 = never):','30') || '30')
    setCreating(true)
    const r = await api('POST', '/api/admin/activation-keys', { label, role, max_uses: uses, expires_days: days||null })
    if (r.ok) {
      setKeys(p => [r.data, ...p])
      navigator.clipboard.writeText(r.data.key).catch(()=>{})
      alert('✅ Key created & copied:\n' + r.data.key)
    }
    setCreating(false)
  }

  async function revoke(id: string) {
    await api('DELETE', `/api/admin/activation-keys/${id}`)
    setKeys(p => p.map(k => k.id===id ? {...k,revoked:true} : k))
  }

  return (
    <div>
      <button className="btn btn-pri btn-sm" onClick={create} disabled={creating} style={{marginBottom:12}}>
        {creating?'Generating...':'+ Generate Key'}
      </button>
      {!keys.length ? <div className="card" style={{textAlign:'center',padding:30,color:'var(--t3)'}}>No activation keys yet</div> : (
        <div className="card" style={{padding:0,overflow:'hidden'}}>
          <table>
            <thead><tr><th>Key</th><th>Label</th><th>Role</th><th>Uses</th><th>Expires</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {keys.map(k => (
                <tr key={k.id}>
                  <td>
                    <code style={{fontFamily:'monospace',fontSize:10,color:'var(--a2)'}}>{k.key}</code>
                    <button onClick={() => navigator.clipboard.writeText(k.key)} style={{marginLeft:6,background:'none',border:'none',cursor:'pointer',color:'var(--t3)',fontSize:10}}>📋</button>
                  </td>
                  <td style={{fontSize:11}}>{k.label||'—'}</td>
                  <td><span className="badge" style={{background:'#4f6ef718',color:'var(--a2)',borderColor:'#4f6ef730'}}>{k.role}</span></td>
                  <td style={{fontFamily:'monospace'}}>{k.uses}/{k.max_uses}</td>
                  <td style={{fontSize:10,color:k.expires_at&&new Date(k.expires_at)<new Date()?'var(--red)':'var(--t3)'}}>{k.expires_at?new Date(k.expires_at).toLocaleDateString():'Never'}</td>
                  <td><span style={{fontSize:10,fontWeight:700,color:k.revoked?'var(--red)':'var(--grn)'}}>{k.revoked?'Revoked':'Active'}</span></td>
                  <td>{!k.revoked && <button className="btn btn-red btn-sm" onClick={() => revoke(k.id)}>Revoke</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function AdminDownloads() {
  const [logs, setLogs] = useState<any[]>([])
  useEffect(() => { api('GET','/api/admin/downloads').then(r => { if(r.ok) setLogs(r.data) }) }, [])
  return (
    <div className="card" style={{padding:0,overflow:'hidden'}}>
      <table>
        <thead><tr><th>User</th><th>Repo</th><th>File</th><th>Action</th><th>IP</th><th>Time</th></tr></thead>
        <tbody>
          {!logs.length ? <tr><td colSpan={6} style={{textAlign:'center',padding:30,color:'var(--t3)'}}>No downloads yet</td></tr> :
            logs.map((l,i) => (
              <tr key={i}>
                <td style={{fontSize:11}}>{l.user_email||'—'}</td>
                <td style={{fontFamily:'monospace',fontSize:10,color:'var(--a2)'}}>{l.repo||'—'}</td>
                <td style={{fontFamily:'monospace',fontSize:10}}>{l.file_path||'—'}</td>
                <td><span className="badge" style={{background:'#4f6ef718',color:'var(--a2)',borderColor:'#4f6ef730',fontSize:9}}>{l.action||'download'}</span></td>
                <td style={{fontSize:10,color:'var(--t3)'}}>{l.ip||'—'}</td>
                <td style={{fontSize:10,color:'var(--t3)'}}>{new Date(l.created_at).toLocaleString()}</td>
              </tr>
            ))
          }
        </tbody>
      </table>
    </div>
  )
}

function AdminConcepts() {
  const [concepts, setConcepts] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  useEffect(() => { api('GET','/api/admin/concepts').then(r => { if(r.ok) setConcepts(r.data); setLoading(false) }) }, [])

  async function add() {
    const title = prompt('Concept title:'); if (!title) return
    const r = await api('POST', '/api/admin/concepts', { title })
    if (r.ok) setConcepts(p => [r.data, ...p])
  }
  async function updateStatus(id: string, status: string) {
    await api('PATCH', `/api/admin/concepts/${id}`, { status })
    setConcepts(p => p.map(c => c.id===id ? {...c,status} : c))
  }
  async function del(id: string) {
    if (!confirm('Delete?')) return
    await api('DELETE', `/api/admin/concepts/${id}`)
    setConcepts(p => p.filter(c => c.id!==id))
  }

  const sColor: Record<string,string> = { idea:'#4f6ef7', planned:'#f59e0b', 'in progress':'#22c55e', done:'#454a5c' }
  if (loading) return <div style={{color:'var(--t3)'}}>Loading...</div>
  return (
    <div>
      <button className="btn btn-pri btn-sm" onClick={add} style={{marginBottom:12}}>+ Add Concept</button>
      {!concepts.length ? <div className="card" style={{textAlign:'center',padding:30,color:'var(--t3)'}}>No concepts yet — they auto-generate from chats</div> : (
        <div className="g2">
          {concepts.map(c => {
            const projects = Array.isArray(c.projects) ? c.projects : JSON.parse(c.projects||'[]')
            const sc = sColor[c.status] || '#7c8296'
            return (
              <div key={c.id} className="card" style={{borderLeft:`3px solid ${sc}`}}>
                <div style={{display:'flex',alignItems:'flex-start',gap:8,marginBottom:6}}>
                  <span style={{fontSize:10,fontWeight:700,color:'var(--t3)',fontFamily:'monospace',flexShrink:0}}>#{String(c.number||'?').padStart(3,'0')}</span>
                  <div style={{flex:1,fontSize:12,fontWeight:700}}>{c.title}</div>
                  <select value={c.status||'idea'} onChange={e => updateStatus(c.id, e.target.value)} style={{fontSize:9,padding:'2px 4px'}}>
                    {['idea','planned','in progress','done'].map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                {c.source_chat && <div style={{fontSize:10,color:'var(--t3)',marginBottom:4}}>💬 {c.source_chat.slice(0,50)}</div>}
                {projects.length > 0 && <div style={{display:'flex',gap:4,flexWrap:'wrap',marginBottom:6}}>
                  {projects.map((p:string) => <span key={p} className="badge" style={{background:'#4f6ef718',color:'var(--a2)',borderColor:'#4f6ef730',fontSize:8}}>📦 {p}</span>)}
                </div>}
                <button className="btn btn-red btn-sm" onClick={() => del(c.id)}>✕ Delete</button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
