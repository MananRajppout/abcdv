'use client'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'

const DOC_TYPES = ['discussion-brief','tech-brief','blueprint','figma-ux-spec','instruction-manual','automation-guide','api-docs','db-schema','security-doc','deployment-guide','testing-doc','changelog']
const DOC_ICONS: Record<string,string> = {'discussion-brief':'📋','tech-brief':'⚙️','blueprint':'🗺️','figma-ux-spec':'🎨','instruction-manual':'📖','automation-guide':'🤖','api-docs':'🔌','db-schema':'🗄️','security-doc':'🔐','deployment-guide':'🚀','testing-doc':'🧪','changelog':'📜'}

export default function NotesPage() {
  const [notes, setNotes]       = useState<any[]>([])
  const [active, setActive]     = useState<any>(null)
  const [content, setContent]   = useState('')
  const [loading, setLoading]   = useState(true)
  const [saving, setSaving]     = useState(false)
  const [showNew, setShowNew]   = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newType, setNewType]   = useState('note')
  const [search, setSearch]     = useState('')

  useEffect(() => { loadNotes() }, [])

  async function loadNotes(q='') {
    const url = q ? `/api/notes?search=${encodeURIComponent(q)}` : '/api/notes'
    const r = await api('GET', url)
    if (r.ok) setNotes(r.data)
    setLoading(false)
  }

  function openNote(n: any) {
    setActive(n); setContent(n.content || '')
  }

  async function save() {
    if (!active) return
    setSaving(true)
    const r = await api('PATCH', `/api/notes/${active.id}`, { content })
    if (r.ok) { setNotes(p => p.map(n => n.id===active.id ? {...n,content} : n)); }
    setSaving(false)
  }

  async function createNote() {
    if (!newTitle.trim()) return
    const r = await api('POST', '/api/notes', { title: newTitle, type: newType, content: '' })
    if (r.ok) { setNotes(p => [r.data, ...p]); setActive(r.data); setContent(''); setShowNew(false); setNewTitle('') }
  }

  async function deleteNote(id: string) {
    if (!confirm('Delete this note?')) return
    await api('DELETE', `/api/notes/${id}`)
    setNotes(p => p.filter(n => n.id!==id))
    if (active?.id === id) { setActive(null); setContent('') }
  }

  return (
    <div style={{display:'flex',height:'calc(100vh - 86px)',overflow:'hidden',margin:-14}}>
      {/* Left pane */}
      <div style={{width:270,flexShrink:0,borderRight:'1px solid var(--b)',display:'flex',flexDirection:'column',overflow:'hidden',background:'var(--bg2)'}}>
        <div style={{padding:8,borderBottom:'1px solid var(--b)',display:'flex',gap:6}}>
          <button className="btn btn-pri btn-sm" style={{flex:1}} onClick={() => setShowNew(!showNew)}>+ New</button>
        </div>
        <div style={{padding:'6px 8px',borderBottom:'1px solid var(--b)'}}>
          <input placeholder="Search notes..." value={search} style={{padding:'5px 8px',fontSize:11}}
            onChange={e => { setSearch(e.target.value); loadNotes(e.target.value) }} />
        </div>
        {showNew && (
          <div style={{padding:8,borderBottom:'1px solid var(--b)',background:'var(--bg3)'}}>
            <input placeholder="Title" value={newTitle} onChange={e => setNewTitle(e.target.value)} style={{marginBottom:6,padding:'5px 8px',fontSize:11}} />
            <select value={newType} onChange={e => setNewType(e.target.value)} style={{marginBottom:6,padding:'4px 8px',fontSize:11}}>
              <option value="note">General Note</option>
              {DOC_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <div style={{display:'flex',gap:6}}>
              <button className="btn btn-pri btn-sm" onClick={createNote}>Create</button>
              <button className="btn btn-sm" onClick={() => setShowNew(false)}>Cancel</button>
            </div>
          </div>
        )}
        <div style={{flex:1,overflowY:'auto'}}>
          {loading ? <div style={{padding:20,textAlign:'center',color:'var(--t3)',fontSize:11}}>Loading...</div> :
            notes.length === 0 ? <div style={{padding:20,textAlign:'center',color:'var(--t3)',fontSize:11}}>No notes yet</div> :
            notes.map(n => (
              <div key={n.id} onClick={() => openNote(n)} style={{
                display:'flex',alignItems:'flex-start',gap:6,padding:'8px 10px',margin:'1px 4px',borderRadius:5,
                cursor:'pointer',border:'1px solid transparent',
                background:active?.id===n.id?'#4f6ef718':'transparent',
                borderColor:active?.id===n.id?'#4f6ef730':'transparent'
              }}>
                <span style={{fontSize:13,flexShrink:0}}>{DOC_ICONS[n.type]||'📝'}</span>
                <div style={{flex:1,overflow:'hidden'}}>
                  <div style={{fontSize:11,fontWeight:600,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{n.title}</div>
                  <div style={{fontSize:9,color:'var(--t3)'}}>{n.type} · {new Date(n.updated_at).toLocaleDateString()}</div>
                </div>
              </div>
            ))
          }
        </div>
      </div>
      {/* Right pane */}
      <div style={{flex:1,display:'flex',flexDirection:'column',overflow:'hidden'}}>
        {active ? (
          <>
            <div style={{display:'flex',alignItems:'center',gap:8,padding:'8px 14px',borderBottom:'1px solid var(--b)',background:'var(--bg2)',flexShrink:0}}>
              <span style={{fontSize:16}}>{DOC_ICONS[active.type]||'📝'}</span>
              <span style={{fontSize:13,fontWeight:700,flex:1}}>{active.title}</span>
              <button className="btn btn-grn btn-sm" onClick={save} disabled={saving}>{saving?'Saving...':'Save'}</button>
              <button className="btn btn-red btn-sm" onClick={() => deleteNote(active.id)}>Delete</button>
            </div>
            <textarea value={content} onChange={e => setContent(e.target.value)}
              onKeyDown={e => { if ((e.ctrlKey||e.metaKey) && e.key==='s') { e.preventDefault(); save() } }}
              style={{flex:1,background:'var(--bg)',border:'none',color:'var(--t)',fontSize:13,lineHeight:1.9,outline:'none',resize:'none',fontFamily:'inherit',padding:'20px 24px'}} />
            <div style={{padding:'5px 14px',borderTop:'1px solid var(--b)',fontSize:10,color:'var(--t3)',background:'var(--bg2)',display:'flex'}}>
              <span>Updated: {new Date(active.updated_at).toLocaleString()}</span>
              <span style={{marginLeft:'auto'}}>Ctrl+S to save</span>
            </div>
          </>
        ) : (
          <div style={{flex:1,display:'flex',alignItems:'center',justifyContent:'center',color:'var(--t3)'}}>
            <div style={{textAlign:'center'}}>
              <div style={{fontSize:48,marginBottom:12}}>📄</div>
              <div style={{fontSize:14,fontWeight:600}}>Select a note to edit</div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
