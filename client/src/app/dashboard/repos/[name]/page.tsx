'use client'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { initials } from '@/lib/utils'

export default function RepoPage({ params }: { params: { name: string } }) {
  const [commits, setCommits] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api('GET', `/api/log/${params.name}`).then(r => {
      if (r.ok) setCommits(r.data.commits || [])
      setLoading(false)
    })
  }, [params.name])

  const sc: Record<string,string> = { approved:'var(--grn)', pending:'var(--amb)', rejected:'var(--red)' }

  return (
    <div>
      <div style={{fontSize:14,fontWeight:700,marginBottom:14,fontFamily:'monospace'}}>📦 {params.name}</div>
      {loading ? <div style={{color:'var(--t3)'}}>Loading...</div> : (
        <div className="card" style={{padding:0,overflow:'hidden'}}>
          <table>
            <thead><tr><th>Hash</th><th>Message</th><th>Author</th><th>Files</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>
              {!commits.length ? (
                <tr><td colSpan={6} style={{textAlign:'center',padding:30,color:'var(--t3)'}}>No commits yet</td></tr>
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
                  <td style={{fontFamily:'monospace',fontSize:11}}>{c.file_count||0}</td>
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
