
export function esc(s: string) {
  return (s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
}

export function formatDate(d: string | Date) {
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function formatDateTime(d: string | Date) {
  return new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function initials(name: string) {
  return (name || '?').split(' ').map(w => w[0]).join('').slice(0,2).toUpperCase()
}

export const ROLE_COLOR: Record<string, string> = {
  owner: '#a855f7', admin: '#4f6ef7', developer: '#22c55e', reviewer: '#f59e0b', viewer: '#7c8296'
}

export const STATUS_COLOR: Record<string, string> = {
  active: '#22c55e', pending: '#f59e0b', rejected: '#ef4444', suspended: '#ef4444', approved: '#22c55e'
}

export const PLATFORM: Record<string, { color: string; icon: string; name: string }> = {
  claude:  { color: '#d97706', icon: '◆', name: 'Claude'  },
  chatgpt: { color: '#10a37f', icon: '⬡', name: 'ChatGPT' },
  gemini:  { color: '#4285f4', icon: '✦', name: 'Gemini'  },
  cursor:  { color: '#8b5cf6', icon: '⌥', name: 'Cursor'  },
  vault:   { color: '#4f6ef7', icon: 'V', name: 'Vault'   },
  other:   { color: '#7c8296', icon: '○', name: 'Other'   },
}

export const ALL_FEATURES: Record<string, string> = {
  repos: 'Repositories', commits: 'Commits', files: 'Files', preview: 'Preview',
  docs: 'Docs (Rule 22)', chats: 'Chats', notes: 'Notes', merge: 'Merge Engine',
  diff: 'Diff', email: 'Email Hub', apikeys: 'API Keys', settings: 'Settings',
  activity: 'Activity Log', programs: 'Programs', admin: 'Admin Panel'
}
