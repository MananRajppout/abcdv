'use client'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { initials } from '@/lib/utils'

export default function CommitsPage() {
  const [commits, setCommits] = useState<any[]>([])
  const [repos, setRepos]     = useState<any[]>([])
  const [activeRepo, setActiveRepo] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api('GET', '/api/repos').then(r => { if(r.ok) setRepos(r.data) })
    loadCommits('')
  }, [])

  async function loadCommits(repo: string) {
    setLoading(true)
    setActiveRepo(repo)
    const r = await api('GET', repo ? `/api/log/${repo}` : '/api/log')
    if (r.ok) setCommits(repo ? (r.data.commits||[]) : r.data)
    setLoading(false)
  }

  const sc: Record<string, string> = { approved:'var(--grn)', pending:'var(--amb)', rejected:'var(--red)' }

  return (
    <div>
      <div style={{display:'flex',gap:6,flexWrap:'wrap',marginBottom:12}}>
        <span className="badge" style={{cursor:'pointer',background:!activeRepo?'#22c55e15':'var(--bg3)',color:!activeRepo?'var(--grn)':'var(--t3)',borderColor:!activeRepo?'#22c55e25':'var(--b)',padding:'4px 10px',fontSize:10}} onClick={() => loadCommits('')}>All Repos</span>
        {repos.map(r => (
          <span key={r.name} className="badge" style={{cursor:'pointer',background:activeRepo===r.name?'#4f6ef718':'var(--bg3)',color:activeRepo===r.name?'var(--a2)':'var(--t3)',borderColor:activeRepo===r.name?'#4f6ef730':'var(--b)',padding:'4px 10px',fontSize:10}} onClick={() => loadCommits(r.name)}>{r.name}</span>
        ))}
      </div>
      {loading ? <div style={{color:'var(--t3)'}}>Loading...</div> : (
        <div className="card" style={{padding:0,overflow:'hidden'}}>
          <table>
            <thead><tr><th>Hash</th><th>Message</th><th>Author</th><th>Repo</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>
              {!commits.length ? (
                <tr><td colSpan={6} style={{textAlign:'center',padding:30,color:'var(--t3)'}}>No commits yet — run: pom push "message"</td></tr>
              ) : commits.map(c => (
                <tr key={c.id}>
                  <td style={{fontFamily:'monospace',fontSize:10,color:'var(--a2)'}}>{c.id?.slice(0,10)}</td>
                  <td style={{fontWeight:500,fontSize:11}}>{c.message}</td>
                  <td>
                    <div style={{display:'flex',alignItems:'center',gap:6}}>
                      <div className="avatar" style={{width:22,height:22,fontSize:8}}>{initials(c.author||'?')}</div>
                      <span style={{fontSize:11,color:'var(--t2)'}}>{c.author||'—'}</span>
                    </div>
                  </td>
                  <td style={{fontFamily:'monospace',fontSize:10,color:'var(--a2)'}}>{c.repo||activeRepo}</td>
                  <td><span style={{fontSize:9,fontWeight:700,color:sc[c.status]||'var(--grn)'}}>{c.status||'approved'}</span></td>
                  <td style={{fontSize:10,color:'var(--t3)'}}>{new Date(c.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
