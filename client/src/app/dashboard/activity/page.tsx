'use client'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'

export default function ActivityPage() {
  const [logs, setLogs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api('GET', '/api/settings/audit').then(r => { if(r.ok) setLogs(r.data); setLoading(false) })
  }, [])

  const EVENT_COLOR: Record<string,string> = {
    LOGIN:'#22c55e', PUSH:'#4f6ef7', PUSH_APPROVED:'#22c55e', PUSH_REJECTED:'#ef4444',
    USER_APPROVED:'#22c55e', USER_REJECTED:'#ef4444', IMPORT_CHATS:'#d97706',
    PREVIEW_BUILD:'#8b5cf6', WEB_SEARCH:'#14b8a6', API_KEY_CREATED:'#f59e0b'
  }

  if (loading) return <div style={{color:'var(--t3)'}}>Loading...</div>

  return (
    <div>
      <div style={{fontSize:14,fontWeight:700,marginBottom:14}}>📊 Activity Log</div>
      <div className="card" style={{padding:0,overflow:'hidden'}}>
        <table>
          <thead><tr><th>Event</th><th>User</th><th>Detail</th><th>Repo</th><th>Time</th></tr></thead>
          <tbody>
            {!logs.length ? <tr><td colSpan={5} style={{textAlign:'center',padding:30,color:'var(--t3)'}}>No activity yet</td></tr> :
              logs.map((l,i) => (
                <tr key={i}>
                  <td><span className="badge" style={{background:(EVENT_COLOR[l.event]||'#7c8296')+'15',color:EVENT_COLOR[l.event]||'#7c8296',borderColor:(EVENT_COLOR[l.event]||'#7c8296')+'30',fontSize:9}}>{l.event}</span></td>
                  <td style={{fontSize:11,color:'var(--t2)'}}>{l.user_email||'—'}</td>
                  <td style={{fontSize:11,maxWidth:250,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{l.detail||'—'}</td>
                  <td style={{fontFamily:'monospace',fontSize:10,color:'var(--a2)'}}>{l.repo||'—'}</td>
                  <td style={{fontSize:10,color:'var(--t3)'}}>{new Date(l.created_at).toLocaleString()}</td>
                </tr>
              ))
            }
          </tbody>
        </table>
      </div>
    </div>
  )
}
