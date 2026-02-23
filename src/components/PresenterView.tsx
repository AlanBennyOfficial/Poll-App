'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { motion, AnimatePresence } from 'framer-motion'
import { Loader2, Users, LayoutDashboard, QrCode } from 'lucide-react'
import type { Session, Question, Response } from '@/lib/types'

export default function PresenterView({ code }: { code: string }) {
    const [session, setSession] = useState<Session | null>(null)
    const [questions, setQuestions] = useState<Question[]>([])
    const [activeQuestion, setActiveQuestion] = useState<Question | null>(null)
    const [responses, setResponses] = useState<Response[]>([])
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        const fetchSessionData = async () => {
            setLoading(true)
            const { data: sessionData } = await supabase
                .from('sessions')
                .select('*')
                .eq('code', code)
                .single()

            if (sessionData) {
                setSession(sessionData as Session)

                const { data: qData } = await supabase
                    .from('questions')
                    .select('*')
                    .eq('session_id', sessionData.id)
                    .order('created_at', { ascending: true })

                if (qData) {
                    setQuestions(qData as Question[])
                    const active = qData.find(q => q.is_active)
                    if (active) setActiveQuestion(active as Question)
                }

                const { data: rData } = await supabase
                    .from('responses')
                    .select('*')
                    .eq('session_id', sessionData.id)

                if (rData) setResponses(rData as Response[])
            }
            setLoading(false)
        }

        fetchSessionData()
    }, [code])

    useEffect(() => {
        if (!session) return

        // Real-time listener for responses
        const responseSub = supabase
            .channel('public:responses')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'responses' }, (payload) => {
                if (payload.new.session_id === session.id) {
                    setResponses(prev => [...prev, payload.new as Response])
                }
            })
            .subscribe()

        return () => {
            supabase.removeChannel(responseSub)
        }
    }, [session])

    const activateQuestion = async (q: Question) => {
        if (!session) return
        // Deactivate all first
        await supabase.from('questions').update({ is_active: false }).eq('session_id', session.id)
        // Activate target
        await supabase.from('questions').update({ is_active: true }).eq('id', q.id)

        setQuestions(questions.map(question => ({ ...question, is_active: question.id === q.id })))
        setActiveQuestion({ ...q, is_active: true })
    }

    const renderPollResults = () => {
        if (!activeQuestion || !activeQuestion.options) return null

        // Count responses
        const counts: Record<string, number> = {}
        activeQuestion.options.forEach(opt => counts[opt] = 0)

        const relevantResponses = responses.filter(r => r.question_id === activeQuestion.id)
        relevantResponses.forEach(r => {
            if (counts[r.answer] !== undefined) {
                counts[r.answer]++
            }
        })

        const maxCount = Math.max(...Object.values(counts), 1)

        return (
            <div className="space-y-6 mt-12 w-full max-w-4xl mx-auto">
                {activeQuestion.options.map((opt, idx) => {
                    const count = counts[opt] || 0
                    const percentage = (count / maxCount) * 100

                    return (
                        <div key={idx} className="relative pt-1">
                            <div className="flex mb-2 items-center justify-between">
                                <div>
                                    <span className="text-xl font-bold inline-block text-white">
                                        {opt}
                                    </span>
                                </div>
                                <div className="text-right">
                                    <span className="text-xl font-bold inline-block text-primary">
                                        {count}
                                    </span>
                                </div>
                            </div>
                            <div className="overflow-hidden h-12 mb-4 text-xs flex rounded-xl bg-surface border border-white/5 relative shadow-inner shadow-black/50">
                                <motion.div
                                    initial={{ width: 0 }}
                                    animate={{ width: `${percentage}%` }}
                                    transition={{ type: "spring", stiffness: 50, damping: 15 }}
                                    className="shadow-none flex flex-col text-center whitespace-nowrap text-white justify-center gradient-bg absolute left-0 top-0 h-full rounded-xl"
                                />
                            </div>
                        </div>
                    )
                })}
            </div>
        )
    }

    const renderWordCloud = () => {
        const relevantResponses = responses.filter(r => r.question_id === activeQuestion?.id)

        return (
            <div className="flex flex-wrap justify-center items-center gap-4 mt-12 p-12 min-h-[400px] border border-white/10 rounded-3xl bg-surface/50 backdrop-blur-md">
                <AnimatePresence>
                    {relevantResponses.length === 0 && (
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-slate-500 text-xl font-medium flex gap-2 items-center">
                            <Users className="w-6 h-6" /> Waiting for responses...
                        </motion.div>
                    )}
                    {relevantResponses.map((r, idx) => {
                        // Randomize styling for word cloud effect
                        const size = Math.floor(Math.random() * (4 - 1.5 + 1) + 1.5) // 1.5rem to 4rem size
                        const colors = ['text-primary', 'text-secondary', 'text-blue-400', 'text-emerald-400', 'text-amber-400']
                        const color = colors[idx % colors.length]

                        return (
                            <motion.span
                                key={r.id}
                                initial={{ scale: 0, opacity: 0, y: 20 }}
                                animate={{ scale: 1, opacity: 1, y: 0 }}
                                layout
                                transition={{ type: "spring", stiffness: 100 }}
                                className={`font-bold ${color}`}
                                style={{ fontSize: `${size}rem` }}
                            >
                                {r.answer}
                            </motion.span>
                        )
                    })}
                </AnimatePresence>
            </div>
        )
    }

    if (loading || !session) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <Loader2 className="w-12 h-12 animate-spin text-primary" />
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-background flex">
            {/* Sidebar */}
            <aside className="w-80 bg-surface border-r border-white/10 p-6 flex flex-col gap-6">
                <div className="flex items-center gap-3 gradient-text font-black text-3xl">
                    <LayoutDashboard className="w-8 h-8 text-primary" />
                    PollSync
                </div>

                <div className="bg-background/50 p-6 rounded-2xl border border-white/5 text-center shadow-lg">
                    <p className="text-slate-400 font-medium mb-1">Join Code</p>
                    <div className="text-5xl font-black tracking-widest text-white mb-2">{session.code}</div>
                    <p className="text-sm text-primary flex items-center justify-center gap-1 font-medium">
                        <QrCode className="w-4 h-4" /> presentation.live
                    </p>
                </div>

                <div className="flex-1 overflow-y-auto">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 mb-4 px-2">Questions</h3>
                    <div className="space-y-3">
                        {questions.map((q) => (
                            <button
                                key={q.id}
                                onClick={() => activateQuestion(q)}
                                className={`w-full text-left p-4 rounded-xl transition-all ${q.is_active
                                    ? 'gradient-bg shadow-lg shadow-primary/20 text-white font-bold'
                                    : 'bg-background hover:bg-surface-hover border border-white/5 text-slate-300'
                                    }`}
                            >
                                <div className="text-xs uppercase tracking-wider opacity-70 mb-1 font-mono">
                                    {q.type.replace('_', ' ')}
                                </div>
                                <div className="truncate">{q.title}</div>
                            </button>
                        ))}
                    </div>
                </div>
            </aside>

            {/* Main Content */}
            <main className="flex-1 p-12 relative overflow-hidden flex flex-col">
                {activeQuestion ? (
                    <motion.div
                        key={activeQuestion.id}
                        initial={{ opacity: 0, y: 30 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="flex-1 flex flex-col"
                    >
                        <div className="mb-12 text-center">
                            <h1 className="text-5xl font-black leading-tight text-white drop-shadow-lg max-w-4xl mx-auto">
                                {activeQuestion.title}
                            </h1>
                        </div>

                        <div className="flex-1 flex flex-col justify-center max-w-6xl w-full mx-auto">
                            {activeQuestion.type === 'poll' ? renderPollResults() : renderWordCloud()}
                        </div>

                        <div className="absolute bottom-12 right-12 flex items-center gap-3 bg-surface/80 backdrop-blur px-6 py-3 rounded-full border border-white/10 shadow-xl">
                            <Users className="w-5 h-5 text-primary" />
                            <span className="font-bold text-xl">
                                {responses.filter(r => r.question_id === activeQuestion.id).length} responses
                            </span>
                        </div>
                    </motion.div>
                ) : (
                    <div className="flex-1 flex flex-col items-center justify-center opacity-50">
                        <LayoutDashboard className="w-24 h-24 mb-6 text-slate-600" />
                        <h2 className="text-3xl font-bold text-slate-400">Select a question to display</h2>
                    </div>
                )}
            </main>
        </div>
    )
}
