'use client'
import { useState } from 'react'
import { api } from '@/lib/api'

type Mode = 'all' | 'repos' | 'chats' | 'notes' | 'commits' | 'concepts' | 'web'

export default function SearchPage() {
  const [q, setQ] = useState('')
  const [mode, setMode] = useState<Mode>('all')
  const [results, setResults] = useState<any>(null)
  const [webResults, setWebResults] = useState<any[]>([])
  const [loading, setLoading] = useState(false)

  async function search() {
    if (!q.trim()) return
    setLoading(true)
    if (mode === 'web') {
      const r = await api('GET', `/api/search/web?q=${encodeURIComponent(q)}`)
      if (r.ok) setWebResults(r.data.results || [])
      setResults(null)
    } else {
      const r = await api('GET', `/api/search/internal?q=${encodeURIComponent(q)}`)
      if (r.ok) setResults(r.data.results)
      setWebResults([])
    }
    setLoading(false)
  }

  function highlight(text: string) {
    if (!text || !q) return text
    return text.replace(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')})`, 'gi'),
      '<mark style="background:#f59e0b40;color:var(--amb);border-radius:2px">$1</mark>')
  }

  const MODES: [Mode, string][] = [
    ['all','All'],['repos','Repos'],['chats','Chats'],['notes','Notes'],
    ['commits','Commits'],['concepts','Concepts'],['web','🌐 Web']
  ]

  return (
    <div>
      <div style={{background:'var(--bg3)',borderRadius:12,padding:14,marginBottom:14}}>
        <div style={{display:'flex',gap:8,marginBottom:10}}>
          <input value={q} onChange={e => setQ(e.target.value)}
            onKeyDown={e => e.key==='Enter' && search()}
            placeholder="Search repos, chats, notes, commits, concepts..."
            style={{flex:1,padding:'10px 14px',fontSize:14,background:'var(--bg2)'}} />
          <button className="btn btn-pri" onClick={search} style={{padding:'10px 20px'}}>🔍 Search</button>
        </div>
        <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
          {MODES.map(([m,label]) => (
            <span key={m} onClick={() => setMode(m)} style={{
              padding:'4px 12px',borderRadius:99,fontSize:11,fontWeight:600,cursor:'pointer',
              background:mode===m?'var(--acc)':'var(--bg2)',color:mode===m?'#fff':'var(--t2)',
              border:`1px solid ${mode===m?'var(--acc)':'var(--b)'}`
            }}>{label}</span>
          ))}
        </div>
      </div>

      {loading && <div style={{color:'var(--t3)',padding:20,textAlign:'center'}}>Searching...</div>}

      {/* Internal results */}
      {results && !loading && Object.entries(results).map(([type, items]: [string, any]) => {
        if (!items?.length) return null
        const icons: Record<string,string> = {repos:'📦',commits:'📋',chats:'💬',notes:'📝',concepts:'💡'}
        return (
          <div key={type} style={{marginBottom:16}}>
            <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:8}}>
              <span>{icons[type]||'🔍'}</span>
              <span style={{fontSize:11,fontWeight:700,color:'var(--t2)',textTransform:'uppercase',letterSpacing:'.06em'}}>{type}</span>
              <div style={{flex:1,height:1,background:'var(--b)'}}></div>
              <span style={{fontSize:10,color:'var(--t3)'}}>{items.length}</span>
            </div>
            {items.map((item: any, i: number) => (
              <div key={i} className="card" style={{marginBottom:6,padding:'10px 12px'}}>
                <div style={{fontSize:12,fontWeight:600}} dangerouslySetInnerHTML={{__html: highlight(item.title||item.message||item.name||'—')}} />
                {item.snippet && <div style={{fontSize:11,color:'var(--t2)',marginTop:3}} dangerouslySetInnerHTML={{__html: highlight(item.snippet)}} />}
                {item.repo && <div style={{fontSize:10,color:'var(--a2)',marginTop:3,fontFamily:'monospace'}}>{item.repo}</div>}
              </div>
            ))}
          </div>
        )
      })}

      {/* Web results */}
      {webResults.length > 0 && !loading && (
        <div>
          <div style={{fontSize:11,color:'var(--t3)',marginBottom:12}}>Web results via DuckDuckGo</div>
          {webResults.map((r, i) => (
            <div key={i} className="card" style={{marginBottom:8}}>
              {r.url ? (
                <a href={r.url} target="_blank" rel="noopener" style={{fontSize:13,fontWeight:600,color:'var(--a2)',textDecoration:'none'}}>{r.title}</a>
              ) : <div style={{fontSize:13,fontWeight:600}}>{r.title}</div>}
              <div style={{fontSize:11,color:'var(--t2)',marginTop:4,lineHeight:1.7}}>{r.snippet}</div>
              {r.url && <div style={{fontSize:10,color:'var(--t3)',marginTop:3}}>{r.url.slice(0,80)}</div>}
            </div>
          ))}
        </div>
      )}

      {!results && !webResults.length && !loading && (
        <div style={{textAlign:'center',padding:48,color:'var(--t3)'}}>
          <div style={{fontSize:48,marginBottom:12}}>🔍</div>
          <div style={{fontSize:14,fontWeight:600,marginBottom:6}}>Search everything in POM Vault</div>
          <div style={{fontSize:12}}>Repos · Chats · Notes · Commits · Concepts · Web</div>
        </div>
      )}
    </div>
  )
}
