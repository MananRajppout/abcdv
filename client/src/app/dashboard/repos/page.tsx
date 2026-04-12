'use client'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { getUser } from '@/lib/api'

export default function ReposPage() {
  const [repos, setRepos] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showNew, setShowNew] = useState(false)
  const [name, setName] = useState(''), [desc, setDesc] = useState(''), [creating, setCreating] = useState(false)
  const user = getUser()

  useEffect(() => { api('GET','/api/repos').then(r => { if(r.ok) setRepos(r.data); setLoading(false) }) }, [])

  async function create() {
    if (!name.trim()) return
    setCreating(true)
    const r = await api('POST', '/api/repos', { name: name.trim(), description: desc.trim() })
    if (r.ok) { setRepos(p => [...p, r.data]); setShowNew(false); setName(''); setDesc('') }
    setCreating(false)
  }

  if (loading) return <div style={{color:'var(--t3)'}}>Loading repositories...</div>

  return (
    <div>
      <div style={{display:'flex',gap:10,marginBottom:14,alignItems:'center'}}>
        <div style={{flex:1,fontSize:14,fontWeight:700}}>📦 Repositories</div>
        {['owner','admin'].includes(user?.role) && (
          <button className="btn btn-pri" onClick={() => setShowNew(!showNew)}>+ New Repo</button>
        )}
      </div>

      {showNew && (
        <div className="card" style={{maxWidth:480,marginBottom:14}}>
          <div style={{fontSize:12,fontWeight:600,marginBottom:10}}>New Repository</div>
          <div style={{marginBottom:10}}>
            <label style={{fontSize:11,color:'var(--t2)',display:'block',marginBottom:4}}>Name (lowercase, no spaces)</label>
            <input placeholder="pom-browser" value={name} onChange={e => setName(e.target.value)} />
          </div>
          <div style={{marginBottom:12}}>
            <label style={{fontSize:11,color:'var(--t2)',display:'block',marginBottom:4}}>Description</label>
            <input placeholder="What is this repo?" value={desc} onChange={e => setDesc(e.target.value)} />
          </div>
          <div style={{display:'flex',gap:8}}>
            <button className="btn btn-pri" onClick={create} disabled={creating}>{creating?'Creating...':'Create'}</button>
            <button className="btn" onClick={() => setShowNew(false)}>Cancel</button>
          </div>
        </div>
      )}

      <div className="g4" style={{marginBottom:14}}>
        <div className="stat"><div className="sv" style={{color:'var(--grn)'}}>{repos.length}</div><div className="sl">Repositories</div></div>
        <div className="stat"><div className="sv" style={{color:'var(--acc)'}}>{repos.reduce((a,r)=>a+(r.commits||0),0)}</div><div className="sl">Total Commits</div></div>
        <div className="stat"><div className="sv" style={{color:'var(--amb)'}}>{repos.filter(r=>r.last_push).length}</div><div className="sl">Active</div></div>
        <div className="stat"><div className="sv" style={{color:'var(--pur)'}}>Private</div><div className="sl">All Repos</div></div>
      </div>

      <div className="g3">
        {repos.map(r => (
          <a key={r.name} href={`/dashboard/repos/${r.name}`} style={{textDecoration:'none'}}>
            <div className="card" style={{cursor:'pointer',height:'100%',borderColor:r.last_push?'#ffffff16':'#ffffff08'}}>
              <div style={{display:'flex',alignItems:'flex-start',gap:8,marginBottom:8}}>
                <div style={{width:28,height:28,borderRadius:7,background:'#4f6ef718',border:'1px solid #4f6ef730',display:'flex',alignItems:'center',justifyContent:'center',fontSize:14,flexShrink:0}}>📦</div>
                <div style={{flex:1,overflow:'hidden'}}>
                  <div style={{fontSize:11,fontWeight:700,fontFamily:'monospace',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',marginBottom:2}}>{r.name}</div>
                  <div style={{fontSize:10,color:'var(--t2)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.description||'No description'}</div>
                </div>
              </div>
              <div style={{display:'flex',alignItems:'center',gap:8,fontSize:10,color:'var(--t3)'}}>
                <span>↑ {r.commits||0} commits</span>
                <span className="badge" style={{background:r.last_push?'#22c55e15':'var(--bg3)',color:r.last_push?'var(--grn)':'var(--t3)',borderColor:r.last_push?'#22c55e25':'var(--b)'}}>{r.last_push?'Active':'Empty'}</span>
                {r.last_push && <span style={{marginLeft:'auto'}}>{new Date(r.last_push).toLocaleDateString()}</span>}
              </div>
            </div>
          </a>
        ))}
      </div>

      {!repos.length && (
        <div className="card" style={{textAlign:'center',padding:40}}>
          <div style={{fontSize:40,marginBottom:12}}>📦</div>
          <div style={{fontSize:14,fontWeight:600,marginBottom:8}}>No repos yet</div>
          <div style={{fontSize:12,color:'var(--t2)',marginBottom:16}}>Push your first project using the CLI</div>
          <code style={{background:'var(--bg3)',padding:'8px 14px',borderRadius:7,fontSize:12,display:'block',maxWidth:340,margin:'0 auto'}}>pom push "first commit"</code>
        </div>
      )}
    </div>
  )
}
