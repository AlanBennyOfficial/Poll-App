'use client'

import { useState, useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { motion, AnimatePresence } from 'framer-motion'
import { Send, Info, Image as ImageIcon, CheckCircle2 } from 'lucide-react'
import type { Session, Question, Response } from '@/lib/types'
import dynamic from 'next/dynamic'
const WordCloud = dynamic(() => import('react-d3-cloud'), { ssr: false })

const REACTIONS = ['❤️', '🔥', '👏', '😂']
const COLORS = ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#ec4899']

export default function AudienceView({ code }: { code: string }) {
    const [session, setSession] = useState<Session | null>(null)
    const [questions, setQuestions] = useState<Question[]>([])
    const [question, setQuestion] = useState<Question | null>(null)
    const [responses, setResponses] = useState<Response[]>([])
    const [submitted, setSubmitted] = useState(false)
    const [loading, setLoading] = useState(true)
    const [textInput, setTextInput] = useState('')

    useEffect(() => {
        const fetchSessionAndQuestions = async () => {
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

                if (qData) {
                    setQuestions(qData as Question[])
                    if (sessionData.active_question_id) {
                        const activeQ = qData.find((q: Question) => q.id === sessionData.active_question_id)
                        if (activeQ) setQuestion(activeQ)
                    }
                }

                const { data: rData } = await supabase
                    .from('responses')
                    .select('*')
                    .eq('session_id', sessionData.id)

                if (rData) setResponses(rData as Response[])
            }
            setLoading(false)
        }

        fetchSessionAndQuestions()
    }, [code])

    const questionsRef = useRef<Question[]>([])
    const questionRef = useRef<Question | null>(null)

    useEffect(() => {
        questionsRef.current = questions
        questionRef.current = question
    }, [questions, question])

    useEffect(() => {
        if (!session) return

        const checkVotedStatus = (questionId: string) => {
            if (typeof window !== 'undefined') {
                const voted = JSON.parse(localStorage.getItem('voted_questions') || '[]')
                if (voted.includes(questionId)) {
                    setSubmitted(true)
                } else {
                    setSubmitted(false)
                }
            }
        }

        const sessionSub = supabase
            .channel('public:sessions')
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sessions' }, (payload) => {
                if (payload.new.id === session.id) {
                    setSession(payload.new as Session)
                    const activeQ = questionsRef.current.find(q => q.id === payload.new.active_question_id)

                    if (!activeQ && payload.new.active_question_id) {
                        supabase.from('questions').select('*').eq('id', payload.new.active_question_id).single().then(({ data }) => {
                            if (data) {
                                setQuestions(prev => [...prev, data as Question])
                                setQuestion(data as Question)
                                checkVotedStatus(data.id)
                                setTextInput('')
                            }
                        })
                    } else if (activeQ && activeQ.id !== questionRef.current?.id) {
                        setQuestion(activeQ)
                        checkVotedStatus(activeQ.id)
                        setTextInput('')
                    } else if (!payload.new.active_question_id) {
                        setQuestion(null)
                    }
                }
            })
            .subscribe()

        const responseSub = supabase
            .channel('public:responses-audience')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'responses' }, (payload) => {
                if (payload.new.session_id === session.id) {
                    setResponses(prev => [...prev, payload.new as Response])
                }
            })
            .subscribe()

        // Check voted status for initial load
        if (session.active_question_id) {
            checkVotedStatus(session.active_question_id)
        }

        return () => {
            supabase.removeChannel(sessionSub)
            supabase.removeChannel(responseSub)
        }
    }, [session])

    const submitVote = async (answer: string) => {
        if (!question || !session) return

        setLoading(true)
        await supabase.from('responses').insert({
            question_id: question.id,
            session_id: session.id,
            answer
        })

        if (question.type !== 'q_and_a') {
            if (typeof window !== 'undefined') {
                const voted = JSON.parse(localStorage.getItem('voted_questions') || '[]')
                voted.push(question.id)
                localStorage.setItem('voted_questions', JSON.stringify(voted))
            }
            setSubmitted(true)
        } else {
            setTextInput('')
            alert('Question sent!')
        }
        setLoading(false)
    }

    const sendReaction = async (emoji: string) => {
        if (!session) return;
        const channel = supabase.channel(`reactions-${session.id}`)
        await channel.send({
            type: 'broadcast',
            event: 'reaction',
            payload: { emoji }
        })
    }

    const renderAudienceResults = () => {
        if (!question) return null;

        if (question.type === 'poll') {
            const counts: Record<string, number> = {}
            question.options?.forEach(opt => counts[opt] = 0)
            const relRes = responses.filter(r => r.question_id === question.id)
            relRes.forEach(r => { if (counts[r.answer] !== undefined) counts[r.answer]++ })

            const max = Math.max(...Object.values(counts), 1);

            return (
                <div className="w-full space-y-4 mt-8">
                    <h3 className="text-2xl font-black text-center text-emerald-400 mb-6 drop-shadow-md">Live Results</h3>
                    {question.options?.map((opt, i) => {
                        const count = counts[opt] || 0;
                        const pct = (count / max) * 100;
                        return (
                            <div key={i} className="bg-slate-800/80 border border-white/5 p-5 flex flex-col rounded-2xl relative overflow-hidden shadow-xl z-0">
                                <motion.div
                                    initial={{ width: 0 }} animate={{ width: `${pct}%` }}
                                    transition={{ type: "spring", stiffness: 50 }}
                                    className="absolute left-0 top-0 bottom-0 bg-indigo-600/50 -z-10"
                                />
                                <div className="flex justify-between items-center font-bold text-lg">
                                    <span className="text-white z-10 w-2/3">{opt}</span>
                                    <span className="text-white z-10 bg-black/30 px-3 py-1 rounded-lg">{count}</span>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )
        }

        if (question.type === 'word_cloud') {
            const relRes = responses.filter(r => r.question_id === question.id)
            const textData = relRes.reduce((acc, curr) => {
                const word = curr.answer.toLowerCase();
                const existing = acc.find(item => item.text === word);
                if (existing) {
                    existing.value += 1;
                } else {
                    acc.push({ text: word, value: 1 });
                }
                return acc;
            }, [] as { text: string, value: number }[])

            return (
                <div className="w-full mt-8 bg-slate-800/80 border border-white/5 rounded-[2rem] p-6 shadow-xl">
                    <h3 className="text-2xl font-black text-center text-emerald-400 mb-4 drop-shadow-md">Live Cloud</h3>
                    <div className="w-full h-[250px] flex items-center justify-center">
                        {textData.length > 0 ? (
                            <WordCloud
                                data={textData}
                                font="Impact"
                                fontWeight="bold"
                                fontSize={(word) => Math.log2(word.value + 1) * 20 + 20}
                                spiral="archimedean"
                                padding={5}
                                random={() => 0.5}
                                fill={(_: unknown, i: number) => COLORS[i % COLORS.length]}
                            />
                        ) : (
                            <p className="opacity-50 font-bold">Waiting for input...</p>
                        )}
                    </div>
                </div>
            )
        }

        return null;
    }

    if (loading && !session) {
        return (
            <div className="flex justify-center items-center min-h-screen bg-slate-950 flex-col">
                <h2 className="text-5xl md:text-7xl lg:text-[10rem] font-black text-transparent bg-clip-text bg-gradient-to-br from-indigo-300 to-fuchsia-300 drop-shadow-[0_0_50px_rgba(217,70,239,0.3)] px-4 leading-normal pb-4 text-center tracking-tighter">Adios Amigos 2.0!</h2>
            </div>
        )
    }

    if (!session) {
        return <div className="flex flex-col items-center justify-center min-h-screen text-center p-8 bg-slate-950 text-white text-3xl font-black">Session not found! Please check your code.</div>
    }

    return (
        <div className="flex flex-col min-h-[100dvh] p-4 md:p-6 w-full max-w-2xl mx-auto relative pt-8 md:pt-16 bg-slate-950 text-white overflow-hidden pb-32">

            <AnimatePresence mode="wait">
                {!question ? (
                    <motion.div
                        key="waiting"
                        initial={{ scale: 0.9, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.9, opacity: 0 }}
                        className="flex-1 flex flex-col items-center justify-center text-center mt-20"
                    >
                        <h2 className="text-5xl md:text-6xl font-black text-transparent bg-clip-text bg-gradient-to-br from-indigo-300 to-fuchsia-300 drop-shadow-lg px-2 pb-4">Adios Amigos 2.0!</h2>
                    </motion.div>
                ) : (
                    <motion.div
                        key={question.id}
                        initial={{ x: 50, opacity: 0 }}
                        animate={{ x: 0, opacity: 1 }}
                        exit={{ x: -50, opacity: 0 }}
                        transition={{ type: "spring", damping: 25, stiffness: 200 }}
                        className="flex-1 flex flex-col justify-center w-full"
                    >
                        <h1 className="text-4xl font-black mb-12 text-center leading-snug drop-shadow-md">{question.title}</h1>

                        {submitted && (question.type === 'poll' || question.type === 'word_cloud') ? (
                            <motion.div initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="flex flex-col items-center w-full">
                                <div className="bg-emerald-500/10 p-6 rounded-[2rem] text-center border-2 border-emerald-500/30 shadow-[0_10px_40px_rgba(16,185,129,0.1)] flex items-center gap-4 mb-4">
                                    <CheckCircle2 className="w-12 h-12 text-emerald-400 drop-shadow-[0_0_15px_rgba(16,185,129,0.5)]" />
                                    <div className="text-left">
                                        <h3 className="text-2xl font-black text-emerald-400">Thank You!</h3>
                                    </div>
                                </div>
                                {renderAudienceResults()}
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
                                        className="w-full bg-slate-800/60 hover:bg-indigo-600 border-2 border-slate-700 hover:border-indigo-400 text-left p-4 md:p-6 rounded-[1.5rem] md:rounded-[2rem] transition-all shadow-lg font-bold text-lg md:text-xl flex justify-between items-center backdrop-blur-sm"
                                    >
                                        <span>{option}</span>
                                    </motion.button>
                                ))}

                                {question.type === 'word_cloud' && (
                                    <div className="flex flex-col gap-6 w-full">
                                        <input
                                            type="text"
                                            value={textInput}
                                            onChange={(e) => setTextInput(e.target.value)}
                                            placeholder="Type a word..."
                                            className="w-full bg-slate-800/80 border-2 border-slate-700 p-5 md:p-8 rounded-[1.5rem] md:rounded-[2rem] focus:border-indigo-400 focus:ring-4 focus:ring-indigo-400/30 outline-none transition-all text-xl md:text-2xl font-black text-center shadow-inner"
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' && textInput.trim()) submitVote(textInput.trim())
                                            }}
                                        />
                                        <motion.button
                                            whileHover={{ scale: 1.02 }}
                                            whileTap={{ scale: 0.95 }}
                                            onClick={() => textInput.trim() && submitVote(textInput.trim())}
                                            disabled={!textInput.trim() || loading}
                                            className="w-full bg-indigo-500 text-white p-6 rounded-[2rem] font-black tracking-widest uppercase flex justify-center items-center gap-3 shadow-[0_10px_30px_rgba(99,102,241,0.4)] disabled:opacity-50 transition-all text-xl"
                                        >
                                            Submit <Send className="w-6 h-6" />
                                        </motion.button>
                                    </div>
                                )}

                                {question.type === 'q_and_a' && (
                                    <div className="flex flex-col gap-6 w-full">
                                        <textarea
                                            value={textInput}
                                            onChange={(e) => setTextInput(e.target.value)}
                                            placeholder="Ask a question..."
                                            rows={4}
                                            className="w-full bg-slate-800/80 border-2 border-slate-700 p-4 md:p-6 rounded-[1.5rem] md:rounded-[2rem] focus:border-indigo-400 focus:ring-4 focus:ring-indigo-400/30 outline-none transition-all text-lg md:text-xl font-medium shadow-inner resize-none"
                                        />
                                        <motion.button
                                            whileTap={{ scale: 0.95 }}
                                            onClick={() => textInput.trim() && submitVote(textInput.trim())}
                                            disabled={!textInput.trim() || loading}
                                            className="w-full bg-indigo-500 text-white p-6 rounded-[2rem] font-black tracking-widest uppercase flex justify-center items-center gap-3 shadow-[0_10px_30px_rgba(99,102,241,0.4)] disabled:opacity-50 transition-all text-xl"
                                        >
                                            Ask <Send className="w-6 h-6" />
                                        </motion.button>
                                        <p className="text-center text-slate-500 font-bold mt-2">You can ask multiple questions!</p>
                                    </div>
                                )}

                                {question.type === 'info' && (
                                    <div className="flex flex-col items-center justify-center p-10 bg-indigo-900/20 border border-indigo-500/20 rounded-[2rem] mt-10">
                                        <Info className="w-20 h-20 text-indigo-400 mb-6" />
                                        <p className="text-2xl font-black text-indigo-200 text-center">Please look at the presentation screen.</p>
                                    </div>
                                )}

                                {question.type === 'image' && (
                                    <div className="flex flex-col items-center justify-center p-10 bg-indigo-900/20 border border-indigo-500/20 rounded-[2rem] mt-10">
                                        <ImageIcon className="w-20 h-20 text-indigo-400 mb-6" />
                                        <p className="text-2xl font-black text-indigo-200 text-center">Please look at the presentation screen.</p>
                                    </div>
                                )}
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Reaction Bar & Footer (Fixed Bottom) */}
            {question ? (
                <div className="fixed bottom-0 left-0 w-full bg-slate-900/90 backdrop-blur-xl border-t border-white/10 p-4 md:p-6 pb-safe flex flex-col items-center gap-4 z-50">
                    <div className="flex justify-center gap-3 md:gap-6 w-full">
                        {REACTIONS.map(emoji => (
                            <motion.button
                                key={emoji}
                                whileHover={{ scale: 1.2, y: -5 }}
                                whileTap={{ scale: 0.8 }}
                                onClick={() => sendReaction(emoji)}
                                className="text-2xl sm:text-3xl md:text-4xl bg-white/5 p-3 md:p-4 rounded-full border border-white/10 hover:bg-white/10 hover:border-white/30 transition-colors shadow-lg"
                            >
                                {emoji}
                            </motion.button>
                        ))}
                    </div>
                    <div className="text-slate-500 font-medium text-xs md:text-sm tracking-widest opacity-80 text-center pointer-events-none">
                        Build with ❤️ 1st & 2nd Year BCA & BBA
                    </div>
                </div>
            ) : (
                <div className="fixed bottom-4 left-0 w-full flex justify-center z-50 pointer-events-none">
                    <div className="text-slate-500 font-medium text-xs md:text-sm tracking-widest opacity-80 text-center">
                        Build with ❤️ 1st & 2nd Year BCA & BBA
                    </div>
                </div>
            )}
        </div>
    )
}
