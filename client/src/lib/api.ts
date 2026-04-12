
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4001'

export function getToken(): string {
  if (typeof window === 'undefined') return ''
  return localStorage.getItem('pom_token') || ''
}

export function getUser(): any {
  if (typeof window === 'undefined') return null
  try { return JSON.parse(localStorage.getItem('pom_user') || 'null') } catch { return null }
}

export function setAuth(token: string, user: any) {
  localStorage.setItem('pom_token', token)
  localStorage.setItem('pom_user', JSON.stringify(user))
}

export function clearAuth() {
  localStorage.removeItem('pom_token')
  localStorage.removeItem('pom_user')
}

export async function api(method: string, path: string, body?: any) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${getToken()}`
  }
  const opts: RequestInit = { method, headers }
  if (body) opts.body = JSON.stringify(body)
  try {
    const res = await fetch(`${API_URL}${path}`, opts)
    const data = await res.json().catch(() => ({}))
    if (res.status === 401 && typeof window !== 'undefined') {
      clearAuth()
      window.location.href = '/login'
    }
    return { ok: res.ok, status: res.status, data }
  } catch(e: any) {
    return { ok: false, status: 0, data: { error: e.message } }
  }
}
