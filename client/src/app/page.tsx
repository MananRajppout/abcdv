'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { getToken } from '@/lib/api'

export default function Home() {
  const router = useRouter()
  useEffect(() => {
    const token = getToken()
    if (token) router.replace('/dashboard')
    else router.replace('/login')
  }, [router])
  return <div style={{color:'var(--t3)',padding:40}}>Loading...</div>
}
