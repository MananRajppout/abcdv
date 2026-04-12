'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { api, setAuth } from '@/lib/api'

export default function LoginPage() {
  const router = useRouter()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [form, setForm] = useState({ email:'', password:'', name:'', activation_key:'' })
  const [msg, setMsg] = useState('')
  const [loading, setLoading] = useState(false)
  const [msgColor, setMsgColor] = useState('var(--red)')

  const set = (k: string, v: string) => setForm(p => ({...p, [k]: v}))

  async function login() {
    if (!form.email || !form.password) { setMsg('Email and password required'); return }
    setLoading(true); setMsg('')
    const r = await api('POST', '/api/auth/login', { email: form.email, password: form.password })
    if (!r.ok) { setMsg(r.data.error || 'Login failed'); setMsgColor('var(--red)'); setLoading(false); return }
    setAuth(r.data.token, r.data.user)
    router.replace('/dashboard')
  }

  async function register() {
    if (!form.name || !form.email || !form.password) { setMsg('All fields required'); return }
    if (form.password.length < 6) { setMsg('Password min 6 chars'); return }
    setLoading(true); setMsg('')
    const r = await api('POST', '/api/auth/register', {
      name: form.name, email: form.email, password: form.password,
      activation_key: form.activation_key || undefined
    })
    if (!r.ok) { setMsg(r.data.error || 'Registration failed'); setMsgColor('var(--red)'); setLoading(false); return }
    if (r.data.pending) {
      setMsg('✅ Account created — waiting for admin approval'); setMsgColor('var(--grn)'); setLoading(false); return
    }
    setAuth(r.data.token, r.data.user)
    router.replace('/dashboard')
  }

  return (
    <div style={{display:'flex',alignItems:'center',justifyContent:'center',height:'100vh',background:'var(--bg)'}}>
      <div style={{background:'var(--bg2)',border:'1px solid var(--b)',borderRadius:14,padding:32,width:400}}>
        <div style={{textAlign:'center',marginBottom:20}}>
          <div style={{width:40,height:40,background:'var(--acc)',borderRadius:10,display:'flex',alignItems:'center',justifyContent:'center',fontSize:18,fontWeight:800,color:'#fff',margin:'0 auto 8px'}}>V</div>
          <div style={{fontSize:20,fontWeight:700}}>POM Vault</div>
          <div style={{fontSize:11,color:'var(--t3)'}}>Private code vault — GitHub alternative</div>
        </div>

        <div style={{display:'flex',background:'var(--bg3)',borderRadius:8,padding:3,marginBottom:20}}>
          {(['login','register'] as const).map(m => (
            <button key={m} onClick={() => { setMode(m); setMsg('') }}
              style={{flex:1,padding:7,borderRadius:6,border:'none',fontSize:12,fontWeight:600,cursor:'pointer',
                background:mode===m?'var(--acc)':'transparent',color:mode===m?'#fff':'var(--t2)'}}>
              {m === 'login' ? 'Login' : 'Create Account'}
            </button>
          ))}
        </div>

        {mode === 'login' ? (
          <>
            <div style={{marginBottom:12}}>
              <label style={{fontSize:11,fontWeight:600,color:'var(--t2)',display:'block',marginBottom:4}}>Email</label>
              <input type="email" placeholder="ike@pom.app" value={form.email}
                onChange={e => set('email', e.target.value)}
                onKeyDown={e => e.key==='Enter' && login()} />
            </div>
            <div style={{marginBottom:16}}>
              <label style={{fontSize:11,fontWeight:600,color:'var(--t2)',display:'block',marginBottom:4}}>Password</label>
              <input type="password" placeholder="••••••" value={form.password}
                onChange={e => set('password', e.target.value)}
                onKeyDown={e => e.key==='Enter' && login()} />
            </div>
            <button onClick={login} disabled={loading} className="btn btn-pri" style={{width:'100%',justifyContent:'center',padding:11}}>
              {loading ? 'Logging in...' : 'Login'}
            </button>
          </>
        ) : (
          <>
            {(['name','email','password','activation_key'] as const).map(k => (
              <div key={k} style={{marginBottom:12}}>
                <label style={{fontSize:11,fontWeight:600,color:'var(--t2)',display:'block',marginBottom:4}}>
                  {k === 'activation_key' ? 'Activation Key (if required)' : k.charAt(0).toUpperCase() + k.slice(1)}
                </label>
                <input type={k === 'password' ? 'password' : k === 'email' ? 'email' : 'text'}
                  placeholder={k === 'activation_key' ? 'POM-XXXX-XXXX-XXXX (optional)' : ''}
                  value={form[k]} onChange={e => set(k, e.target.value)} />
              </div>
            ))}
            <button onClick={register} disabled={loading} className="btn btn-pri" style={{width:'100%',justifyContent:'center',padding:11}}>
              {loading ? 'Creating...' : 'Create Account'}
            </button>
          </>
        )}

        {msg && <div style={{fontSize:11,color:msgColor,textAlign:'center',marginTop:10}}>{msg}</div>}
      </div>
    </div>
  )
}
