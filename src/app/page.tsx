'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import AudienceView from '@/components/AudienceView'
import { verifyPresenterPassword } from '@/app/auth-actions'

// Hardcoded explicit session code for this event
const EVENT_CODE = 'BCA26'

export default function Home() {
  const [loading, setLoading] = useState(true)
  const [showLogin, setShowLogin] = useState(false)
  const [password, setPassword] = useState('')
  const router = useRouter()

  useEffect(() => {
    const initGlobalSession = async () => {
      // Check if our event session exists
      const { data: sessionData } = await supabase
        .from('sessions')
        .select('*')
        .eq('code', EVENT_CODE)
        .single()

      if (!sessionData) {
        // Initial generation if doesn't exist
        const { data: newSession } = await supabase
          .from('sessions')
          .insert({ code: EVENT_CODE })
          .select()
          .single()

        if (newSession) {
          // Create default presentation slides
          await supabase.from('questions').insert([
            { session_id: newSession.id, title: 'Welcome to BCA Farewell \'26!', type: 'info', options: ['Get ready to celebrate our incredible journey together. 🎓\nTake out your phones and join the fun!'], is_active: false },
            { session_id: newSession.id, title: 'A Look Back At Our Campus', type: 'image', options: ['https://images.unsplash.com/photo-1541339907198-e08756dedf3f?ixlib=rb-4.0.3&auto=format&fit=crop&w=1200&q=80'], is_active: false },
            { session_id: newSession.id, title: 'How are you feeling about graduation today?', type: 'poll', options: ['Excited! 🎓', 'Nervous 😬', 'Sad to leave 😢', 'Ready for the world 🚀'], is_active: false },
            { session_id: newSession.id, title: 'Describe your college experience in ONE word', type: 'word_cloud', options: null, is_active: false },
            { session_id: newSession.id, title: 'Any final Q&A for the faculty?', type: 'q_and_a', options: null, is_active: false }
          ])
        }
      }
      setLoading(false)
    }

    initGlobalSession()
  }, [])

  const handlePresenterLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    const result = await verifyPresenterPassword(password)
    if (result.success) {
      router.push(`/presenter/${EVENT_CODE}`)
    } else {
      alert(result.error || 'Incorrect password')
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center">
        <h2 className="text-5xl md:text-7xl lg:text-[10rem] font-black text-transparent bg-clip-text bg-gradient-to-br from-indigo-300 to-fuchsia-300 drop-shadow-[0_0_50px_rgba(217,70,239,0.3)] px-4 leading-normal pb-4 text-center tracking-tighter">Adios Amigos 2.0!</h2>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col relative bg-slate-950 overflow-hidden">
      <div className="flex-1">
        <AudienceView code={EVENT_CODE} />
      </div>

      {/* Discreet Presenter Footer Login */}
      <footer className="fixed bottom-0 left-0 w-full p-2 flex justify-end z-[100] pointer-events-none">
        <div className="group relative pointer-events-auto">
          {!showLogin ? (
            <button
              onClick={() => setShowLogin(true)}
              className="hidden md:block text-sm md:text-base tracking-widest font-bold text-slate-600 hover:text-slate-300 transition-colors uppercase p-3"
            >
              Presenter Login
            </button>
          ) : (
            <form onSubmit={handlePresenterLogin} className="flex gap-2 p-2 bg-black/50 backdrop-blur-md rounded-xl border border-white/10 shadow-2xl mr-2 mb-2 animate-in slide-in-from-bottom-5">
              <input
                autoFocus
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="bg-white/10 px-3 py-1.5 rounded-lg text-sm text-white outline-none focus:ring-2 focus:ring-indigo-500 placeholder:text-white/30"
                placeholder="Password..."
              />
              <button type="submit" className="bg-indigo-600 hover:bg-indigo-500 px-4 py-1.5 rounded-lg text-sm font-bold text-white transition-colors">
                Login
              </button>
            </form>
          )}
        </div>
      </footer>
    </div>
  )
}
