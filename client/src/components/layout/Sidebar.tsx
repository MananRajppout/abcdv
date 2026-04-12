'use client'
import { usePathname, useRouter } from 'next/navigation'
import { getUser } from '@/lib/api'

const NAV = [
  { href: '/dashboard/repos',     icon: '📦', label: 'Repos' },
  { href: '/dashboard/commits',   icon: '📋', label: 'Commits' },
  { href: '/dashboard/files',     icon: '📁', label: 'Files' },
  { href: '/dashboard/preview',   icon: '👁', label: 'Preview' },
  { href: '/dashboard/react',     icon: '⚛️', label: 'React Preview' },
  { href: '/dashboard/docs',      icon: '📚', label: 'Docs' },
  { href: '/dashboard/chats',     icon: '💬', label: 'Chats' },
  { href: '/dashboard/notes',     icon: '📝', label: 'Notes' },
  { href: '/dashboard/merge',     icon: '🔀', label: 'Merge' },
  { href: '/dashboard/diff',      icon: '🔍', label: 'Diff' },
  { href: '/dashboard/email',     icon: '📧', label: 'Email' },
  { href: '/dashboard/search',    icon: '🔍', label: 'Search' },
  { href: '/dashboard/team',      icon: '👥', label: 'Team' },
  { href: '/dashboard/apikeys',   icon: '🔑', label: 'API Keys' },
  { href: '/dashboard/settings',  icon: '⚙️', label: 'Settings' },
  { href: '/dashboard/admin',     icon: '🔐', label: 'Admin', adminOnly: true },
]

export default function Sidebar({ repos = [] }: { repos?: any[] }) {
  const path = usePathname()
  const user = getUser()
  const isAdmin = user && ['owner','admin'].includes(user.role)

  return (
    <div style={{background:'var(--bg2)',borderRight:'1px solid var(--b)',overflowY:'auto',padding:'5px 0',flexShrink:0,width:170}}>
      <div style={{padding:'7px 10px 2px',fontSize:9,fontWeight:700,color:'var(--t3)',letterSpacing:'.08em',textTransform:'uppercase'}}>
        Navigation
      </div>
      {NAV.filter(n => !n.adminOnly || isAdmin).map(n => {
        const active = path.startsWith(n.href)
        return (
          <a key={n.href} href={n.href} style={{
            display:'flex',alignItems:'center',gap:6,padding:'5px 9px',margin:'1px 4px',
            borderRadius:5,cursor:'pointer',fontSize:11,border:'1px solid transparent',
            background:active?'#4f6ef718':'transparent',
            borderColor:active?'#4f6ef730':'transparent',
            color:active?'var(--a2)':'var(--t2)',textDecoration:'none'
          }}>
            <span style={{width:5,height:5,borderRadius:'50%',background:active?'var(--acc)':'var(--t3)',flexShrink:0}}></span>
            {n.icon} {n.label}
          </a>
        )
      })}

      <div style={{height:1,background:'var(--b)',margin:'4px 10px'}}></div>
      <div style={{padding:'7px 10px 2px',fontSize:9,fontWeight:700,color:'var(--t3)',letterSpacing:'.08em',textTransform:'uppercase'}}>
        Repos ({repos.length})
      </div>
      {repos.slice(0,20).map((r: any) => (
        <a key={r.name} href={`/dashboard/repos/${r.name}`} style={{
          display:'flex',alignItems:'center',gap:6,padding:'5px 9px',margin:'1px 4px',
          borderRadius:5,cursor:'pointer',fontSize:10,color:'var(--t2)',textDecoration:'none'
        }}>
          <span style={{width:5,height:5,borderRadius:'50%',background:r.last_push?'var(--grn)':'var(--t3)',flexShrink:0}}></span>
          <span style={{fontFamily:'monospace',flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.name}</span>
          <span style={{fontSize:9,color:'var(--t3)'}}>{r.commits||0}</span>
        </a>
      ))}
    </div>
  )
}
