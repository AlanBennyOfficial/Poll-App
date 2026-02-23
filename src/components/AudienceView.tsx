'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { motion } from 'framer-motion'
import { Loader2, Send } from 'lucide-react'
import type { Session, Question } from '@/lib/types'

export default function AudienceView({ code }: { code: string }) {
    const [session, setSession] = useState<Session | null>(null)
    const [question, setQuestion] = useState<Question | null>(null)
    const [submitted, setSubmitted] = useState(false)
    const [loading, setLoading] = useState(true)
    const [textInput, setTextInput] = useState('')

    useEffect(() => {
        const fetchSessionAndQuestion = async () => {
            setLoading(true)
            // Get session
            const { data: sessionData } = await supabase
                .from('sessions')
                .select('*')
                .eq('code', code)
                .single()

            if (sessionData) {
                setSession(sessionData as Session)

                // Get active question
                const { data: activeQuestion } = await supabase
                    .from('questions')
                    .select('*')
                    .eq('session_id', sessionData.id)
                    .eq('is_active', true)
                    .single()

                if (activeQuestion) {
                    setQuestion(activeQuestion as Question)
                }
            }
            setLoading(false)
        }

        fetchSessionAndQuestion()

        // Subscribe to question changes
        const questionSub = supabase
            .channel('public:questions')
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'questions' }, (payload) => {
                if (payload.new.is_active && session && payload.new.session_id === session.id) {
                    setQuestion(payload.new as Question)
                    setSubmitted(false) // Reset on new question
                }
            })
            .subscribe()

        return () => {
            supabase.removeChannel(questionSub)
        }
    }, [code, session])

    const submitVote = async (answer: string) => {
        if (!question || !session) return

        setLoading(true)
        await supabase.from('responses').insert({
            question_id: question.id,
            session_id: session.id,
            answer
        })

        setSubmitted(true)
        setLoading(false)
    }

    if (loading && !session) {
        return (
            <div className="flex justify-center items-center min-h-screen">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
        )
    }

    if (!session) {
        return <div className="text-center p-8 text-xl font-bold">Session not found!</div>
    }

    if (!question) {
        return (
            <div className="flex flex-col items-center justify-center min-h-screen p-4 text-center">
                <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
                    <h2 className="text-3xl font-bold mb-4 gradient-text">Waiting for presenter</h2>
                    <p className="text-slate-400">The next question will appear here automatically.</p>
                </motion.div>
            </div>
        )
    }

    return (
        <div className="flex flex-col min-h-screen p-6 max-w-md mx-auto relative pt-16">
            <div className="absolute top-4 right-4 text-xs font-mono bg-surface px-3 py-1 rounded-full text-primary border border-primary/20">
                Code: {code}
            </div>

            <motion.div
                key={question.id}
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.5 }}
                className="flex-1 flex flex-col justify-center"
            >
                <h1 className="text-3xl font-bold mb-8 text-center">{question.title}</h1>

                {submitted ? (
                    <motion.div initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="bg-surface p-8 rounded-2xl text-center border border-primary/30">
                        <h3 className="text-2xl font-bold gradient-text mb-2">Thank You!</h3>
                        <p className="text-slate-300">Your response has been recorded.</p>
                    </motion.div>
                ) : (
                    <div className="space-y-4 w-full">
                        {question.type === 'poll' && question.options?.map((option, idx) => (
                            <motion.button
                                whileHover={{ scale: 1.02 }}
                                whileTap={{ scale: 0.98 }}
                                key={idx}
                                onClick={() => submitVote(option)}
                                disabled={loading}
                                className="w-full bg-surface hover:bg-surface-hover text-left p-4 rounded-xl border border-white/10 transition-colors shadow-lg shadow-black/20 font-medium text-lg flex justify-between items-center"
                            >
                                <span>{option}</span>
                            </motion.button>
                        ))}

                        {question.type === 'word_cloud' && (
                            <div className="flex flex-col gap-4">
                                <input
                                    type="text"
                                    value={textInput}
                                    onChange={(e) => setTextInput(e.target.value)}
                                    placeholder="Enter your word..."
                                    className="w-full bg-surface border border-white/20 p-4 rounded-xl focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-lg"
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && textInput.trim()) submitVote(textInput.trim())
                                    }}
                                />
                                <motion.button
                                    whileHover={{ scale: 1.02 }}
                                    whileTap={{ scale: 0.95 }}
                                    onClick={() => textInput.trim() && submitVote(textInput.trim())}
                                    disabled={!textInput.trim() || loading}
                                    className="w-full gradient-bg p-4 rounded-xl font-bold flex justify-center items-center gap-2 shadow-lg shadow-primary/20 disabled:opacity-50"
                                >
                                    Submit <Send className="w-5 h-5" />
                                </motion.button>
                            </div>
                        )}
                    </div>
                )}
            </motion.div>
        </div>
    )
}
