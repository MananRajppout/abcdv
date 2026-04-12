'use client'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'

const PLATFORM: Record<string, { color: string; icon: string; name: string }> = {
  claude:  { color: '#d97706', icon: '◆', name: 'Claude'  },
  chatgpt: { color: '#10a37f', icon: '⬡', name: 'ChatGPT' },
  gemini:  { color: '#4285f4', icon: '✦', name: 'Gemini'  },
  cursor:  { color: '#8b5cf6', icon: '⌥', name: 'Cursor'  },
  vault:   { color: '#4f6ef7', icon: 'V', name: 'Vault'   },
  other:   { color: '#7c8296', icon: '○', name: 'Other'   },
}

export default function ChatsPage() {
  const [chats, setChats]   = useState<any[]>([])
  const [active, setActive] = useState<any>(null)
  const [msgs, setMsgs]     = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [input, setInput]   = useState('')
  const [showImport, setShowImport] = useState(false)
  const [importPlatform, setImportPlatform] = useState('claude')
  const [importJson, setImportJson] = useState('')
  const [importFile, setImportFile] = useState<File|null>(null)
  const [importing, setImporting] = useState(false)
  const [importMsg, setImportMsg] = useState('')

  useEffect(() => { api('GET','/api/chats').then(r => { if(r.ok) setChats(r.data); setLoading(false) }) }, [])

  async function openChat(c: any) {
    setActive(c)
    const r = await api('GET', `/api/chats/${c.id}`)
    if (r.ok) setMsgs(r.data.messages || [])
  }

  async function send() {
    if (!input.trim() || !active) return
    setSending(true)
    const text = input; setInput('')
    setMsgs(p => [...p, { role:'user', content: text, created_at: new Date() }])
    const r = await api('POST', `/api/chat/send/${active.id}`, { content: text })
    if (r.ok) setMsgs(p => [...p, { role:'assistant', content: r.data.reply, created_at: new Date(), source:'claude' }])
    setSending(false)
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setImportFile(file)
    setImportMsg('')
    try {
      const text = await file.text()
      setImportJson(text)
    } catch {
      setImportMsg('Failed to read file')
    }
  }

  async function doImport() {
    if (!importJson.trim()) { setImportMsg('Select a JSON file first'); return }
    setImporting(true); setImportMsg('')
    const r = await api('POST', '/api/import/platform', { platform: importPlatform, json_data: importJson })
    if (r.ok) {
      setImportMsg(`✅ Imported ${r.data.saved} chats (${r.data.messages} messages)`)
      const r2 = await api('GET', '/api/chats')
      if (r2.ok) setChats(r2.data)
    } else setImportMsg('❌ ' + (r.data.error || 'Import failed'))
    setImporting(false)
  }

  const p = active ? (PLATFORM[active.source] || PLATFORM.other) : null

  return (
    <div style={{display:'flex',height:'calc(100vh - 86px)',overflow:'hidden',margin:-14}}>
      {/* Chat list */}
      <div style={{width:300,flexShrink:0,borderRight:'1px solid var(--b)',display:'flex',flexDirection:'column',background:'var(--bg2)'}}>
        <div style={{padding:8,borderBottom:'1px solid var(--b)',display:'flex',gap:6}}>
          <a href="/dashboard/chats/new" className="btn btn-pri btn-sm" style={{flex:1,textAlign:'center'}}>✨ New Chat</a>
          <button className="btn btn-sm" onClick={() => setShowImport(!showImport)}>📥 Import</button>
        </div>
        {showImport && (
          <div style={{padding:10,borderBottom:'1px solid var(--b)',background:'var(--bg3)'}}>
            <select value={importPlatform} onChange={e => setImportPlatform(e.target.value)} style={{marginBottom:6,fontSize:11,padding:'4px 8px'}}>
              <option value="claude">Claude (conversations.json)</option>
              <option value="chatgpt">ChatGPT (conversations.json)</option>
              <option value="gemini">Gemini (MyActivity.json)</option>
              <option value="cursor">Cursor (paste text)</option>
            </select>
            {importPlatform === 'cursor' ? (
              <textarea rows={4} placeholder="Paste Cursor text here..." value={importJson}
                onChange={e => setImportJson(e.target.value)}
                style={{fontSize:10,fontFamily:'monospace',resize:'vertical',marginBottom:6}} />
            ) : (
              <div style={{marginBottom:6}}>
                <label style={{display:'block',border:'2px dashed var(--b)',borderRadius:8,padding:'14px 10px',textAlign:'center',cursor:'pointer',background:'var(--bg2)',transition:'border-color 0.2s'}}>
                  <input type="file" accept=".json,application/json" onChange={handleFileSelect}
                    style={{display:'none'}} />
                  <div style={{fontSize:11,color:'var(--t3)'}}>
                    {importFile ? `📄 ${importFile.name} (${(importFile.size/1024).toFixed(1)} KB)` : '📁 Click to select JSON file'}
                  </div>
                </label>
              </div>
            )}
            {importMsg && <div style={{fontSize:10,marginBottom:6,color:importMsg.startsWith('✅')?'var(--grn)':'var(--red)'}}>{importMsg}</div>}
            <button className="btn btn-pri btn-sm" onClick={doImport} disabled={importing} style={{width:'100%'}}>
              {importing ? 'Importing...' : 'Import Now'}
            </button>
          </div>
        )}
        <div style={{flex:1,overflowY:'auto'}}>
          {loading ? <div style={{padding:20,textAlign:'center',color:'var(--t3)',fontSize:11}}>Loading...</div> :
            chats.length === 0 ? (
              <div style={{padding:20,textAlign:'center'}}>
                <div style={{fontSize:32,marginBottom:8}}>💬</div>
                <div style={{fontSize:11,color:'var(--t3)',marginBottom:12}}>No chats yet</div>
                <button className="btn btn-sm btn-pri" onClick={() => setShowImport(true)}>📥 Import</button>
              </div>
            ) : chats.map(c => {
              const plt = PLATFORM[c.source] || PLATFORM.other
              return (
                <div key={c.id} onClick={() => openChat(c)} style={{
                  padding:'8px 10px',borderBottom:'1px solid var(--b)',cursor:'pointer',
                  borderLeft:`3px solid ${plt.color}`,
                  background:active?.id===c.id?'#4f6ef710':'transparent'
                }}>
                  <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:2}}>
                    <span style={{color:plt.color,fontSize:12}}>{plt.icon}</span>
                    <span style={{fontSize:11,fontWeight:600,flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{c.title}</span>
                    {c.starred && <span style={{color:'#f59e0b'}}>★</span>}
                  </div>
                  <div style={{fontSize:9,color:'var(--t3)',display:'flex',gap:6}}>
                    <span style={{color:plt.color}}>{plt.name}</span>
                    <span>· {c.message_count||0} msgs</span>
                    <span>· {new Date(c.updated_at).toLocaleDateString()}</span>
                  </div>
                </div>
              )
            })
          }
        </div>
      </div>

      {/* Chat view */}
      <div style={{flex:1,display:'flex',flexDirection:'column',overflow:'hidden'}}>
        {active && p ? (
          <>
            <div style={{padding:'8px 14px',borderBottom:'1px solid var(--b)',background:'var(--bg2)',display:'flex',alignItems:'center',gap:8,flexShrink:0}}>
              <div style={{width:28,height:28,borderRadius:7,background:p.color+'20',border:`1px solid ${p.color}30`,display:'flex',alignItems:'center',justifyContent:'center',color:p.color,fontSize:13,fontWeight:700}}>{p.icon}</div>
              <div>
                <div style={{fontSize:13,fontWeight:700}}>{active.title}</div>
                <div style={{fontSize:10,color:'var(--t3)'}}>{p.name} · {msgs.length} messages</div>
              </div>
              <button onClick={async () => {
                const r = await api('PATCH', `/api/chats/${active.id}`, { starred: !active.starred })
                if(r.ok) setActive((x:any) => ({...x, starred:!x.starred}))
              }} style={{marginLeft:'auto',background:'none',border:'none',cursor:'pointer',fontSize:18,color:active.starred?'#f59e0b':'var(--t3)'}}>
                {active.starred ? '★' : '☆'}
              </button>
            </div>
            <div style={{flex:1,overflowY:'auto',padding:'8px 16px'}}>
              {msgs.map((m, i) => {
                const isUser = m.role === 'user'
                return (
                  <div key={i} style={{display:'flex',justifyContent:isUser?'flex-end':'flex-start',padding:'6px 0',gap:8}}>
                    {!isUser && <div style={{width:26,height:26,borderRadius:'50%',background:p.color+'20',border:`1px solid ${p.color}40`,display:'flex',alignItems:'center',justifyContent:'center',color:p.color,fontSize:11,fontWeight:700,flexShrink:0,marginTop:4}}>{p.icon}</div>}
                    <div style={{maxWidth:'82%'}}>
                      <div style={{fontSize:9,color:'var(--t3)',marginBottom:3,textAlign:isUser?'right':'left'}}>{isUser?'You':p.name} · {m.created_at ? new Date(m.created_at).toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'}) : ''}</div>
                      <div style={{background:isUser?'var(--acc)':'var(--bg3)',color:isUser?'#fff':'var(--t)',border:isUser?'none':'1px solid var(--b)',borderRadius:isUser?'18px 18px 4px 18px':'4px 18px 18px 18px',padding:'10px 14px',fontSize:13,lineHeight:1.7,wordBreak:'break-word',whiteSpace:'pre-wrap'}}>
                        {m.content}
                      </div>
                    </div>
                  </div>
                )
              })}
              {sending && <div style={{padding:'6px 16px',color:'var(--t3)',fontSize:11}}>Thinking...</div>}
            </div>
            {(active.source === 'claude' || active.source === 'vault') && (
              <div style={{padding:10,borderTop:'1px solid var(--b)',background:'var(--bg2)',display:'flex',gap:8}}>
                <textarea rows={2} value={input} onChange={e => setInput(e.target.value)}
                  placeholder="Continue this conversation... (Ctrl+Enter to send)"
                  onKeyDown={e => { if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();send()} }}
                  style={{flex:1,resize:'none',padding:'8px 10px',fontSize:12,fontFamily:'inherit'}} />
                <button className="btn btn-pri" onClick={send} disabled={sending}>↑</button>
              </div>
            )}
          </>
        ) : (
          <div style={{flex:1,display:'flex',alignItems:'center',justifyContent:'center',color:'var(--t3)'}}>
            <div style={{textAlign:'center'}}>
              <div style={{fontSize:48,marginBottom:12}}>💬</div>
              <div style={{fontSize:14,fontWeight:600,marginBottom:6}}>Select a chat</div>
              <div style={{fontSize:12}}>or import from Claude, ChatGPT, Gemini</div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
