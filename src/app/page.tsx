'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { ArrowRight, PlayCircle, Sparkles } from 'lucide-react'
import { supabase } from '@/lib/supabase'

export default function Home() {
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault()
    if (code.length === 6) {
      router.push(`/${code}`)
    }
  }

  const handleCreateDemo = async () => {
    setLoading(true)
    const newCode = Math.floor(100000 + Math.random() * 900000).toString()

    // Create session
    const { data: sessionData, error: sessionError } = await supabase
      .from('sessions')
      .insert({ code: newCode })
      .select()
      .single()

    if (sessionError || !sessionData) {
      console.error("Failed to create session:", sessionError?.message || 'Unknown error')
      alert("Error: Please connect a valid Supabase project via environment variables before creating a demo session.")
      setLoading(false)
      return
    }

    // Create demo questions
    await supabase.from('questions').insert([
      {
        session_id: sessionData.id,
        title: 'How are you feeling about graduation today?',
        type: 'poll',
        options: ['Excited! 🎓', 'Nervous 😬', 'Sad to leave 😢', 'Ready for the real world 🚀'],
        is_active: true
      },
      {
        session_id: sessionData.id,
        title: 'Describe your college experience in ONE word',
        type: 'word_cloud',
        options: null,
        is_active: false
      }
    ])

    // Redirect to presenter dashboard
    router.push(`/presenter/${newCode}`)
  }

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 relative overflow-hidden">
      {/* Decorative blobs */}
      <div className="absolute top-[-10%] left-[-10%] w-96 h-96 bg-primary/20 rounded-full mix-blend-screen filter blur-[100px] animate-blob" />
      <div className="absolute bottom-[-10%] right-[-10%] w-96 h-96 bg-secondary/20 rounded-full mix-blend-screen filter blur-[100px] animate-blob animation-delay-2000" />

      <main className="z-10 w-full max-w-lg mx-auto flex flex-col items-center">
        <motion.div
          initial={{ y: -50, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, type: "spring" }}
          className="text-center mb-12"
        >
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-white/10 bg-white/5 backdrop-blur-md mb-8">
            <Sparkles className="w-4 h-4 text-primary" />
            <span className="text-sm font-semibold tracking-wide text-white/80 uppercase">Farewell 2026 Edition</span>
          </div>
          <h1 className="text-6xl font-black tracking-tight mb-4 drop-shadow-2xl text-white">
            Live <span className="gradient-text">Feedback</span>
          </h1>
          <p className="text-xl text-slate-400 font-medium max-w-md mx-auto">
            Interactive polls and word clouds for the ultimate presentation experience.
          </p>
        </motion.div>

        <motion.div
          initial={{ y: 50, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.2, type: "spring" }}
          className="w-full bg-surface/50 backdrop-blur-xl p-8 rounded-3xl border border-white/10 shadow-2xl space-y-8"
        >
          <form onSubmit={handleJoin} className="space-y-4">
            <label className="block text-sm font-bold tracking-wide text-slate-400 uppercase">
              Join as Audience
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="Enter 6-digit code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-full bg-background border border-white/20 px-6 py-5 rounded-2xl text-2xl font-black text-center tracking-[0.5em] focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/50 transition-all placeholder:text-slate-600 placeholder:tracking-normal placeholder:font-medium placeholder:text-lg"
              />
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                type="submit"
                disabled={code.length !== 6}
                className="absolute right-3 top-1/2 -translate-y-1/2 bg-white text-black p-3 rounded-xl disabled:opacity-0 transition-all shadow-xl"
              >
                <ArrowRight className="w-6 h-6" />
              </motion.button>
            </div>
          </form>

          <div className="relative py-4">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-white/10"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="bg-[#151e2e] px-4 text-slate-500 font-bold uppercase tracking-wider rounded-full">Or</span>
            </div>
          </div>

          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleCreateDemo}
            disabled={loading}
            className="w-full gradient-bg group p-1 rounded-2xl transition-all"
          >
            <div className="bg-surface/90 backdrop-blur group-hover:bg-transparent transition-all p-5 rounded-xl flex items-center justify-center gap-3 font-bold text-lg text-white">
              <PlayCircle className="w-6 h-6" />
              {loading ? 'Creating Demo...' : 'Host a Presentation'}
            </div>
          </motion.button>
        </motion.div>
      </main>
    </div>
  )
}
