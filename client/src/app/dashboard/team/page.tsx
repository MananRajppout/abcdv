'use client'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { initials, ROLE_COLOR, STATUS_COLOR, ALL_FEATURES } from '@/lib/utils'

export default function TeamPage() {
  const [users, setUsers]     = useState<any[]>([])
  const [selected, setSelected] = useState<any>(null)
  const [stats, setStats]     = useState<any>(null)
  const [view, setView]       = useState<'list'|'profile'|'add'|'features'>('list')
  const [loading, setLoading] = useState(true)
  const [form, setForm]       = useState({ name:'', email:'', password:'', role:'developer' })
  const [feats, setFeats]     = useState<string[]>([])
  const [error, setError]     = useState('')
  const [saving, setSaving]   = useState(false)

  useEffect(() => { loadUsers() }, [])

  async function loadUsers() {
    setLoading(true)
    const r = await api('GET', '/api/auth/users')
    if (r.ok) setUsers(Array.isArray(r.data) ? r.data : [])
    setLoading(false)
  }

  async function openProfile(user: any) {
    setSelected(user)
    setView('profile')
    setStats(null)
    const r = await api('GET', '/api/auth/users/' + user.id + '/stats')
    if (r.ok) setStats(r.data)
  }

  async function addMember() {
    if (!form.name || !form.email || !form.password) { setError('All fields required'); return }
    if (form.password.length < 6) { setError('Password min 6 chars'); return }
    setSaving(true); setError('')
    const r = await api('POST', '/api/auth/register', { ...form })
    if (!r.ok) { setError(r.data.error || 'Failed'); setSaving(false); return }
    // Set features & approve immediately
    if (r.data.user?.id) {
      await api('PATCH', '/api/admin/users/' + r.data.user.id, {
        features: feats, role: form.role, status: 'active'
      })
    }
    setSaving(false)
    setView('list')
    setForm({ name:'', email:'', password:'', role:'developer' })
    setFeats([])
    loadUsers()
  }

  async function saveFeatures() {
    if (!selected) return
    setSaving(true)
    await api('PATCH', '/api/admin/users/' + selected.id, { features: feats })
    setSaving(false)
    setView('profile')
    openProfile(selected)
  }

  async function approveUser(id: string) {
    await api('POST', '/api/admin/users/' + id + '/approve', {
      role: 'developer', features: ['repos','commits','files','chats','notes']
    })
    loadUsers()
    if (selected?.id === id) openProfile({ ...selected, status: 'active' })
  }

  function toggleFeat(k: string) {
    setFeats(prev => prev.includes(k) ? prev.filter(f => f !== k) : [...prev, k])
  }

  if (loading) return <div style={{color:'var(--t3)',padding:20}}>Loading team...</div>

  // ── ADD MEMBER ──
  if (view === 'add') return (
    <div>
      <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:14}}>
        <button className="btn btn-sm" onClick={() => setView('list')}>← Team</button>
        <span style={{fontSize:14,fontWeight:700}}>+ Add Team Member</span>
      </div>
      <div className="card" style={{maxWidth:500}}>
        {(['name','email','password'] as const).map(k => (
          <div key={k} style={{marginBottom:12}}>
            <label style={{fontSize:11,fontWeight:600,color:'var(--t2)',display:'block',marginBottom:4}}>
              {k.charAt(0).toUpperCase()+k.slice(1)}
            </label>
            <input type={k==='password'?'password':k==='email'?'email':'text'}
              value={form[k]}
              onChange={e => setForm(p => ({...p, [k]: e.target.value}))} />
          </div>
        ))}
        <div style={{marginBottom:12}}>
          <label style={{fontSize:11,fontWeight:600,color:'var(--t2)',display:'block',marginBottom:4}}>Role</label>
          <select value={form.role} onChange={e => setForm(p => ({...p, role: e.target.value}))}>
            {['developer','reviewer','viewer','admin'].map(r => <option key={r}>{r}</option>)}
          </select>
        </div>
        <div style={{marginBottom:14}}>
          <label style={{fontSize:11,fontWeight:600,color:'var(--t2)',display:'block',marginBottom:8}}>Features to grant</label>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:6}}>
            {Object.entries(ALL_FEATURES).map(([k, label]) => (
              <label key={k} style={{display:'flex',alignItems:'center',gap:5,fontSize:11,cursor:'pointer',
                padding:6,background:'var(--bg3)',borderRadius:6,
                border:`1px solid ${feats.includes(k)?'#22c55e30':'var(--b)'}`}}>
                <input type="checkbox" checked={feats.includes(k)} onChange={() => toggleFeat(k)} />
                {label}
              </label>
            ))}
          </div>
        </div>
        {error && <div style={{color:'var(--red)',fontSize:11,marginBottom:8}}>{error}</div>}
        <div style={{display:'flex',gap:8}}>
          <button className="btn btn-pri" onClick={addMember} disabled={saving}>
            {saving ? 'Adding...' : 'Add Member'}
          </button>
          <button className="btn" onClick={() => setView('list')}>Cancel</button>
        </div>
      </div>
    </div>
  )

  // ── EDIT FEATURES ──
  if (view === 'features' && selected) return (
    <div>
      <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:14}}>
        <button className="btn btn-sm" onClick={() => setView('profile')}>← {selected.name}</button>
        <span style={{fontSize:14,fontWeight:700}}>Edit Features</span>
      </div>
      <div className="card" style={{maxWidth:500}}>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:6,marginBottom:14}}>
          {Object.entries(ALL_FEATURES).map(([k, label]) => (
            <label key={k} style={{display:'flex',alignItems:'center',gap:5,fontSize:11,cursor:'pointer',
              padding:6,background:'var(--bg3)',borderRadius:6,
              border:`1px solid ${feats.includes(k)?'#22c55e30':'var(--b)'}`}}>
              <input type="checkbox" checked={feats.includes(k)} onChange={() => toggleFeat(k)} />
              {label}
            </label>
          ))}
        </div>
        <div style={{display:'flex',gap:8}}>
          <button className="btn btn-pri" onClick={saveFeatures} disabled={saving}>
            {saving ? 'Saving...' : 'Save Features'}
          </button>
          <button className="btn" onClick={() => setView('profile')}>Cancel</button>
        </div>
      </div>
    </div>
  )

  // ── MEMBER PROFILE ──
  if (view === 'profile' && selected) {
    const u = selected
    const s = stats?.stats
    const userFeats: string[] = Array.isArray(u.features) ? u.features : JSON.parse(u.features || '[]')
    const roleColor = ROLE_COLOR[u.role] || '#7c8296'
    const statusColor = STATUS_COLOR[u.status] || '#7c8296'
    return (
      <div>
        <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:14}}>
          <button className="btn btn-sm" onClick={() => setView('list')}>← Team</button>
        </div>
        {/* Profile header */}
        <div className="card" style={{borderColor:roleColor+'30',marginBottom:14}}>
          <div style={{display:'flex',alignItems:'center',gap:14}}>
            <div className="avatar" style={{width:56,height:56,fontSize:18}}>{initials(u.name)}</div>
            <div style={{flex:1}}>
              <div style={{fontSize:18,fontWeight:700,marginBottom:4}}>{u.name}</div>
              <div style={{fontSize:12,color:'var(--t2)',marginBottom:6}}>{u.email}</div>
              <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
                <span className="badge" style={{background:roleColor+'20',color:roleColor,borderColor:roleColor+'30'}}>{u.role}</span>
                <span className="badge" style={{background:statusColor+'15',color:statusColor,borderColor:statusColor+'30'}}>{u.status}</span>
                {u.last_login && <span style={{fontSize:10,color:'var(--t3)'}}>Last login: {new Date(u.last_login).toLocaleDateString()}</span>}
              </div>
            </div>
            <div style={{display:'flex',flexDirection:'column',gap:6}}>
              <button className="btn btn-sm" onClick={() => { setFeats(userFeats); setView('features') }}>✏️ Edit Features</button>
              {u.status === 'pending' && <button className="btn btn-sm btn-grn" onClick={() => approveUser(u.id)}>✅ Approve</button>}
            </div>
          </div>
        </div>

        {/* Stats */}
        {s && (
          <div className="g4" style={{marginBottom:14}}>
            <div className="stat"><div className="sv" style={{color:'var(--acc)'}}>{s.total_commits}</div><div className="sl">Commits</div></div>
            <div className="stat"><div className="sv" style={{color:'var(--grn)'}}>{s.repos_count}</div><div className="sl">Repos</div></div>
            <div className="stat"><div className="sv" style={{color:'var(--amb)'}}>{s.approved_pushes}</div><div className="sl">Approved Pushes</div></div>
            <div className="stat"><div className="sv" style={{color:s.pending_pushes?'var(--red)':'var(--t3)'}}>{s.pending_pushes}</div><div className="sl">Pending Pushes</div></div>
          </div>
        )}

        {/* Repos */}
        {s?.repos?.length > 0 && (
          <div className="card" style={{marginBottom:14}}>
            <div style={{fontSize:12,fontWeight:700,marginBottom:10}}>📦 Repos they work on</div>
            <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
              {s.repos.map((r: string) => (
                <a key={r} href={`/dashboard/repos/${r}`} className="badge" style={{background:'#4f6ef718',color:'var(--a2)',borderColor:'#4f6ef730',fontSize:11,padding:'4px 12px'}}>{r}</a>
              ))}
            </div>
          </div>
        )}

        {/* Features */}
        <div className="card" style={{marginBottom:14}}>
          <div style={{fontSize:12,fontWeight:700,marginBottom:10}}>🔑 Feature Access</div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:6}}>
            {Object.entries(ALL_FEATURES).map(([k, label]) => {
              const has = userFeats.includes(k)
              return (
                <div key={k} style={{display:'flex',alignItems:'center',gap:6,padding:'6px 8px',borderRadius:6,
                  background:'var(--bg3)',border:`1px solid ${has?'#22c55e30':'var(--b)'}`}}>
                  <span>{has ? '✅' : '⬜'}</span>
                  <span style={{fontSize:11,color:has?'var(--t)':'var(--t3)'}}>{label}</span>
                </div>
              )
            })}
          </div>
        </div>

        {/* Recent commits */}
        {stats?.commits?.length > 0 && (
          <div className="card" style={{padding:0,overflow:'hidden',marginBottom:14}}>
            <div style={{padding:'10px 14px',borderBottom:'1px solid var(--b)',fontSize:12,fontWeight:700}}>📋 Recent Commits ({stats.commits.length})</div>
            <table><thead><tr><th>Repo</th><th>Message</th><th>Status</th><th>Date</th></tr></thead>
              <tbody>
                {stats.commits.slice(0,15).map((c: any, i: number) => (
                  <tr key={i}>
                    <td style={{fontFamily:'monospace',fontSize:10,color:'var(--a2)'}}>{c.repo}</td>
                    <td style={{fontSize:11}}>{(c.message||'').slice(0,60)}</td>
                    <td><span style={{fontSize:9,fontWeight:700,color:{approved:'var(--grn)',pending:'var(--amb)',rejected:'var(--red)'}[c.status as string]||'var(--grn)'}}>{c.status||'approved'}</span></td>
                    <td style={{fontSize:10,color:'var(--t3)'}}>{new Date(c.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Activity */}
        {stats?.activity?.length > 0 && (
          <div className="card" style={{padding:0,overflow:'hidden'}}>
            <div style={{padding:'10px 14px',borderBottom:'1px solid var(--b)',fontSize:12,fontWeight:700}}>📊 Activity Log</div>
            <table><thead><tr><th>Event</th><th>Detail</th><th>Time</th></tr></thead>
              <tbody>
                {stats.activity.slice(0,15).map((a: any, i: number) => (
                  <tr key={i}>
                    <td><span className="badge" style={{background:'#4f6ef718',color:'var(--a2)',borderColor:'#4f6ef730',fontSize:9}}>{a.event}</span></td>
                    <td style={{fontSize:11,color:'var(--t2)'}}>{(a.detail||'').slice(0,60)}</td>
                    <td style={{fontSize:10,color:'var(--t3)'}}>{new Date(a.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    )
  }

  // ── TEAM LIST ──
  const active = users.filter(u => u.status === 'active')
  const pending = users.filter(u => u.status === 'pending')
  return (
    <div>
      <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:14}}>
        <div style={{flex:1,fontSize:14,fontWeight:700}}>👥 Team</div>
        <button className="btn btn-pri" onClick={() => { setForm({name:'',email:'',password:'',role:'developer'}); setFeats([]); setError(''); setView('add') }}>
          + Add Member
        </button>
      </div>

      {/* Stats */}
      <div className="g4" style={{marginBottom:14}}>
        <div className="stat"><div className="sv" style={{color:'var(--grn)'}}>{active.length}</div><div className="sl">Active</div></div>
        <div className="stat"><div className="sv" style={{color:'var(--amb)'}}>{pending.length}</div><div className="sl">Pending</div></div>
        <div className="stat"><div className="sv" style={{color:'var(--acc)'}}>{users.filter(u => u.role==='developer').length}</div><div className="sl">Developers</div></div>
        <div className="stat"><div className="sv" style={{color:'var(--pur)'}}>{users.filter(u => ['owner','admin'].includes(u.role)).length}</div><div className="sl">Admins</div></div>
      </div>

      {pending.length > 0 && (
        <div style={{background:'#ef444408',border:'1px solid #ef444430',borderRadius:10,padding:12,marginBottom:14}}>
          <div style={{fontSize:11,fontWeight:700,color:'var(--red)',marginBottom:8}}>⏳ Pending Approval ({pending.length})</div>
          {pending.map(u => (
            <div key={u.id} style={{display:'flex',alignItems:'center',gap:10,padding:'6px 0',borderBottom:'1px solid var(--b)'}}>
              <div className="avatar" style={{width:28,height:28,fontSize:10}}>{initials(u.name)}</div>
              <div style={{flex:1}}>
                <div style={{fontSize:12,fontWeight:600}}>{u.name}</div>
                <div style={{fontSize:10,color:'var(--t2)'}}>{u.email}</div>
              </div>
              <button className="btn btn-sm btn-grn" onClick={() => approveUser(u.id)}>✅ Approve</button>
              <button className="btn btn-sm" onClick={() => openProfile(u)}>View</button>
            </div>
          ))}
        </div>
      )}

      <div style={{display:'flex',flexDirection:'column',gap:8}}>
        {users.map(u => {
          const roleColor = ROLE_COLOR[u.role] || '#7c8296'
          const userFeats: string[] = Array.isArray(u.features) ? u.features : JSON.parse(u.features||'[]')
          return (
            <div key={u.id} className="card" style={{cursor:'pointer',borderLeft:`3px solid ${roleColor}40`}}
              onClick={() => openProfile(u)}>
              <div style={{display:'flex',alignItems:'center',gap:12}}>
                <div className="avatar">{initials(u.name)}</div>
                <div style={{flex:1}}>
                  <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:2}}>
                    <span style={{fontSize:13,fontWeight:700}}>{u.name}</span>
                    <span className="badge" style={{background:roleColor+'20',color:roleColor,borderColor:roleColor+'30'}}>{u.role}</span>
                    <span className="badge" style={{background:STATUS_COLOR[u.status]+'15',color:STATUS_COLOR[u.status],borderColor:STATUS_COLOR[u.status]+'30',fontSize:8}}>{u.status}</span>
                  </div>
                  <div style={{fontSize:11,color:'var(--t2)'}}>{u.email}</div>
                  <div style={{fontSize:10,color:'var(--t3)',marginTop:2}}>
                    Joined {new Date(u.created_at).toLocaleDateString()} ·
                    Last login: {u.last_login ? new Date(u.last_login).toLocaleDateString() : 'Never'}
                  </div>
                </div>
                <div style={{display:'flex',flexWrap:'wrap',gap:3,maxWidth:180,justifyContent:'flex-end'}}>
                  {userFeats.slice(0,4).map(f => (
                    <span key={f} style={{fontSize:9,padding:'1px 6px',borderRadius:4,background:'var(--bg3)',color:'var(--t3)',border:'1px solid var(--b)'}}>{ALL_FEATURES[f]||f}</span>
                  ))}
                  {userFeats.length > 4 && <span style={{fontSize:9,color:'var(--t3)'}}>+{userFeats.length-4}</span>}
                </div>
                <span style={{fontSize:11,color:'var(--a2)',flexShrink:0}}>View →</span>
              </div>
            </div>
          )
        })}
      </div>

      {!users.length && (
        <div className="card" style={{textAlign:'center',padding:40}}>
          <div style={{fontSize:40,marginBottom:12}}>👥</div>
          <div style={{fontSize:14,fontWeight:600,marginBottom:8}}>No team members yet</div>
          <button className="btn btn-pri" onClick={() => setView('add')}>+ Add First Member</button>
        </div>
      )}
    </div>
  )
}
