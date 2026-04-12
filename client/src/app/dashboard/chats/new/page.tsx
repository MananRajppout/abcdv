'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'

export default function NewChatPage() {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [msg, setMsg] = useState('')
  const [model, setModel] = useState('claude-sonnet-4-20250514')
  const [sending, setSending] = useState(false)

  async function start() {
    if (!msg.trim()) return
    setSending(true)
    const r = await api('POST', '/api/chat/new', { title: title||undefined, content: msg, model })
    if (r.ok) router.push('/dashboard/chats')
    else setSending(false)
  }

  return (
    <div style={{maxWidth:700}}>
      <div style={{display:'flex',gap:8,marginBottom:14,alignItems:'center'}}>
        <button className="btn btn-sm" onClick={() => router.push('/dashboard/chats')}>← Chats</button>
        <span style={{fontSize:14,fontWeight:700}}>✨ New Claude Chat</span>
      </div>
      <div className="card">
        <div style={{marginBottom:12}}>
          <label style={{fontSize:11,color:'var(--t2)',display:'block',marginBottom:4}}>Title (optional — auto from first message)</label>
          <input placeholder="Chat title..." value={title} onChange={e => setTitle(e.target.value)} />
        </div>
        <div style={{marginBottom:12}}>
          <label style={{fontSize:11,color:'var(--t2)',display:'block',marginBottom:4}}>Model</label>
          <select value={model} onChange={e => setModel(e.target.value)}>
            <option value="claude-sonnet-4-20250514">Claude Sonnet 4 (best)</option>
            <option value="claude-haiku-4-5-20251001">Claude Haiku (fast)</option>
          </select>
        </div>
        <div style={{marginBottom:12}}>
          <label style={{fontSize:11,color:'var(--t2)',display:'block',marginBottom:4}}>Your Message</label>
          <textarea rows={6} placeholder="Ask Claude anything..." value={msg}
            onChange={e => setMsg(e.target.value)}
            onKeyDown={e => { if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();start()} }}
            style={{lineHeight:1.7,fontSize:13}} />
        </div>
        <div style={{display:'flex',gap:8,alignItems:'center'}}>
          <button className="btn btn-pri" onClick={start} disabled={sending}>{sending?'Starting...':'✨ Start Chat'}</button>
          <span style={{fontSize:10,color:'var(--t3)'}}>Ctrl+Enter to send</span>
        </div>
      </div>
    </div>
  )
}
