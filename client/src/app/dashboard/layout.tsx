'use client'
import { useEffect, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { getToken, getUser, clearAuth, api } from '@/lib/api'
import Sidebar from '@/components/layout/Sidebar'

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const path = usePathname()
  const [repos, setRepos] = useState<any[]>([])
  const [user, setUser] = useState<any>(null)

  useEffect(() => {
    const token = getToken()
    if (!token) { router.replace('/login'); return }
    const u = getUser()
    setUser(u)
    api('GET', '/api/repos').then(r => { if (r.ok) setRepos(r.data) })
  }, [router])

  function logout() {
    clearAuth()
    router.replace('/login')
  }

  const pageTitle: Record<string, string> = {
    repos: 'Repositories', commits: 'Commits', files: 'Files',
    preview: 'Preview', react: '⚛️ React Preview', docs: '📚 Docs',
    chats: '💬 Chats', notes: '📝 Notes', merge: '🔀 Merge',
    diff: '🔍 Diff', email: '📧 Email', search: '🔍 Search',
    team: '👥 Team', apikeys: '🔑 API Keys', settings: '⚙️ Settings',
    admin: '🔐 Admin', activity: '📊 Activity'
  }
  const seg = path.split('/').filter(Boolean).pop() || 'repos'
  const title = pageTitle[seg] || seg

  return (
    <div style={{display:'grid',gridTemplateRows:'46px 1fr',height:'100vh'}}>
      {/* TOP NAV */}
      <div style={{background:'var(--bg2)',borderBottom:'1px solid var(--b)',display:'flex',alignItems:'center',padding:'0 12px',gap:0,overflow:'hidden'}}>
        <div style={{fontFamily:'monospace',fontWeight:700,fontSize:14,color:'var(--a2)',display:'flex',alignItems:'center',gap:7,paddingRight:12,borderRight:'1px solid var(--b)',marginRight:6,whiteSpace:'nowrap'}}>
          <div style={{width:22,height:22,background:'var(--acc)',borderRadius:5,display:'flex',alignItems:'center',justifyContent:'center',fontSize:10,fontWeight:800,color:'#fff'}}>V</div>
          POM Vault
        </div>
        {/* Quick nav tabs */}
        {[['repos','📦 Repos'],['chats','💬 Chats'],['team','👥 Team'],['notes','📝 Notes'],['merge','🔀 Merge'],['admin','🔐 Admin']].map(([slug,label]) => (
          <a key={slug} href={`/dashboard/${slug}`} style={{
            padding:'0 10px',height:46,display:'flex',alignItems:'center',fontSize:11,
            color:path.includes(slug)?'var(--a2)':'var(--t3)',cursor:'pointer',
            borderBottom:path.includes(slug)?'2px solid var(--acc)':'2px solid transparent',
            textDecoration:'none',whiteSpace:'nowrap',flexShrink:0
          }}>{label}</a>
        ))}
        <div style={{marginLeft:'auto',display:'flex',alignItems:'center',gap:8}}>
          <span style={{width:6,height:6,borderRadius:'50%',background:'var(--grn)'}}></span>
          <span style={{fontSize:11,color:'var(--t2)'}}>{user?.name}</span>
          <span style={{fontSize:9,padding:'2px 7px',borderRadius:99,background:'#4f6ef718',color:'var(--a2)',border:'1px solid #4f6ef730'}}>{user?.role}</span>
          <button onClick={logout} style={{background:'none',border:'none',color:'var(--t3)',cursor:'pointer',fontSize:11}}>Logout</button>
        </div>
      </div>

      {/* BODY */}
      <div style={{display:'grid',gridTemplateColumns:'170px 1fr',overflow:'hidden'}}>
        <Sidebar repos={repos} />
        <div style={{display:'flex',flexDirection:'column',overflow:'hidden'}}>
          <div style={{background:'var(--bg2)',borderBottom:'1px solid var(--b)',height:40,display:'flex',alignItems:'center',padding:'0 14px',flexShrink:0}}>
            <span style={{fontSize:13,fontWeight:600}}>{title}</span>
          </div>
          <div style={{flex:1,overflowY:'auto',padding:14}}>
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}
