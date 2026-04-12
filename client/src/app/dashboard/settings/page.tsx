'use client'
import { useEffect, useState } from 'react'
import { api, getUser, setAuth } from '@/lib/api'

export default function SettingsPage() {
  const user = getUser()
  const [name, setName] = useState(user?.name || '')
  const [pass, setPass] = useState('')
  const [newPass, setNewPass] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [activity, setActivity] = useState<any[]>([])

  useEffect(() => {
    api('GET', '/api/settings/audit').then(r => { if(r.ok) setActivity(r.data) })
  }, [])

  async function saveName() {
    setSaving(true); setMsg('')
    const r = await api('PATCH', '/api/settings', { name })
    if (r.ok) { setMsg('✅ Name updated'); const u = getUser(); setAuth(localStorage.getItem('pom_token')!, {...u, name}) }
    else setMsg('❌ ' + r.data.error)
    setSaving(false)
  }

  async function savePass() {
    if (!pass || !newPass) { setMsg('Both fields required'); return }
    if (newPass.length < 6) { setMsg('New password min 6 chars'); return }
    setSaving(true); setMsg('')
    const r = await api('PATCH', '/api/settings', { password: pass, new_password: newPass })
    if (r.ok) { setMsg('✅ Password updated'); setPass(''); setNewPass('') }
    else setMsg('❌ ' + r.data.error)
    setSaving(false)
  }

  async function exportData() {
    const r = await api('GET', '/api/export/repos')
    if (r.ok) {
      const blob = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
      a.download = 'pom-vault-export.json'; a.click()
    }
  }

  return (
    <div>
      <div style={{fontSize:14,fontWeight:700,marginBottom:14}}>⚙️ Settings</div>
      <div className="g2">
        <div>
          <div className="card" style={{marginBottom:10}}>
            <div style={{fontSize:12,fontWeight:700,marginBottom:12}}>Profile</div>
            <div style={{marginBottom:10}}>
              <label style={{fontSize:11,color:'var(--t2)',display:'block',marginBottom:4}}>Display Name</label>
              <input value={name} onChange={e => setName(e.target.value)} />
            </div>
            <div style={{marginBottom:10}}>
              <label style={{fontSize:11,color:'var(--t2)',display:'block',marginBottom:4}}>Email (read-only)</label>
              <input value={user?.email||''} disabled style={{opacity:.6}} />
            </div>
            <div style={{marginBottom:10}}>
              <label style={{fontSize:11,color:'var(--t2)',display:'block',marginBottom:4}}>Role</label>
              <input value={user?.role||''} disabled style={{opacity:.6}} />
            </div>
            <button className="btn btn-pri btn-sm" onClick={saveName} disabled={saving}>Save Name</button>
          </div>

          <div className="card">
            <div style={{fontSize:12,fontWeight:700,marginBottom:12}}>Change Password</div>
            <div style={{marginBottom:10}}>
              <label style={{fontSize:11,color:'var(--t2)',display:'block',marginBottom:4}}>Current Password</label>
              <input type="password" value={pass} onChange={e => setPass(e.target.value)} />
            </div>
            <div style={{marginBottom:10}}>
              <label style={{fontSize:11,color:'var(--t2)',display:'block',marginBottom:4}}>New Password</label>
              <input type="password" value={newPass} onChange={e => setNewPass(e.target.value)} />
            </div>
            {msg && <div style={{fontSize:11,color:msg.startsWith('✅')?'var(--grn)':'var(--red)',marginBottom:8}}>{msg}</div>}
            <button className="btn btn-pri btn-sm" onClick={savePass} disabled={saving}>Update Password</button>
          </div>
        </div>

        <div>
          <div className="card" style={{marginBottom:10}}>
            <div style={{fontSize:12,fontWeight:700,marginBottom:12}}>Data Export</div>
            <div style={{fontSize:11,color:'var(--t2)',marginBottom:12}}>Export all your repos, commits, and notes as JSON.</div>
            <button className="btn btn-sm" onClick={exportData}>📥 Export Data</button>
          </div>

          <div className="card">
            <div style={{fontSize:12,fontWeight:700,marginBottom:12}}>📊 Recent Activity</div>
            {activity.length === 0 ? <div style={{fontSize:11,color:'var(--t3)'}}>No activity yet</div> :
              activity.slice(0,10).map((a,i) => (
                <div key={i} style={{display:'flex',gap:8,padding:'5px 0',borderBottom:'1px solid var(--b)',fontSize:11}}>
                  <span className="badge" style={{background:'#4f6ef718',color:'var(--a2)',borderColor:'#4f6ef730',fontSize:9,flexShrink:0}}>{a.event}</span>
                  <span style={{flex:1,color:'var(--t2)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{a.detail||'—'}</span>
                  <span style={{fontSize:10,color:'var(--t3)',flexShrink:0}}>{new Date(a.created_at).toLocaleDateString()}</span>
                </div>
              ))
            }
          </div>
        </div>
      </div>
    </div>
  )
}
