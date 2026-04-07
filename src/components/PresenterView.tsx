'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { motion, AnimatePresence } from 'framer-motion'
import { Loader2, Users, LayoutDashboard, QrCode, Play, Type, Image as ImageIcon, MessageSquare, Plus, X } from 'lucide-react'
import type { Session, Question, Response, QuestionType } from '@/lib/types'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import Confetti from 'react-confetti'

const COLORS = ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#ec4899']

export default function PresenterView({ code }: { code: string }) {
    const [session, setSession] = useState<Session | null>(null)
    const [questions, setQuestions] = useState<Question[]>([])
    const [activeQuestion, setActiveQuestion] = useState<Question | null>(null)
    const [responses, setResponses] = useState<Response[]>([])
    const [loading, setLoading] = useState(true)
    const [chartType, setChartType] = useState<'bar' | 'donut' | 'scatter'>('bar')
    const [showConfetti, setShowConfetti] = useState(false)
    const [windowSize, setWindowSize] = useState({ width: 0, height: 0 })
    const [reactions, setReactions] = useState<{ id: number, emoji: string, x: number }[]>([])

    // Slide Editor State
    const [isCreatingSlide, setIsCreatingSlide] = useState(false)
    const [newSlideType, setNewSlideType] = useState<QuestionType>('poll')
    const [newSlideTitle, setNewSlideTitle] = useState('')
    const [newSlideOptions, setNewSlideOptions] = useState('')
    const [isSavingSlide, setIsSavingSlide] = useState(false)
    const [focusedQA, setFocusedQA] = useState<string | null>(null)

    useEffect(() => {
        setWindowSize({ width: window.innerWidth, height: window.innerHeight })
        const handleResize = () => setWindowSize({ width: window.innerWidth, height: window.innerHeight });
        window.addEventListener('resize', handleResize)
        return () => window.removeEventListener('resize', handleResize)
    }, [])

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
                    if (sessionData.active_question_id) {
                        const active = qData.find(q => q.id === sessionData.active_question_id)
                        if (active) setActiveQuestion(active as Question)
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

        fetchSessionData()
    }, [code])

    const activateQuestion = useCallback(async (q: Question) => {
        if (!session) return
        await supabase.from('sessions').update({ active_question_id: q.id }).eq('id', session.id)
        setActiveQuestion(q)
    }, [session])

    useEffect(() => {
        if (!session) return

        // Powerpoint-like Keyboard Navigation
        const handleKeyDown = (e: KeyboardEvent) => {
            if (isCreatingSlide) return; // disable when typing in modal
            if (!questions.length) return;
            const currentIndex = questions.findIndex(q => q.id === activeQuestion?.id);

            if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ') {
                if (currentIndex < questions.length - 1) {
                    activateQuestion(questions[currentIndex + 1]);
                }
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                if (currentIndex > 0) {
                    activateQuestion(questions[currentIndex - 1]);
                }
            }
        };
        window.addEventListener('keydown', handleKeyDown);

        const responseSub = supabase
            .channel('public:responses')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'responses' }, (payload) => {
                if (payload.new.session_id === session.id) {
                    setResponses(prev => [...prev, payload.new as Response])
                }
            })
            .subscribe()

        const sessionSub = supabase
            .channel('public:sessions')
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sessions' }, (payload) => {
                if (payload.new.id === session.id) {
                    setSession(payload.new as Session)
                    const active = questions.find(q => q.id === payload.new.active_question_id)
                    if (active) setActiveQuestion(active)
                }
            })
            .subscribe()

        // Subscribe to newly created questions dynamically from other windows or self
        const questionsSub = supabase
            .channel('public:questions')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'questions' }, (payload) => {
                if (payload.new.session_id === session.id) {
                    setQuestions(prev => [...prev, payload.new as Question])
                }
            })
            .subscribe()

        const reactionSub = supabase
            .channel(`reactions-${session.id}`)
            .on('broadcast', { event: 'reaction' }, (payload) => {
                const { emoji } = payload.payload;
                const newId = Date.now() + Math.random()
                setReactions(prev => [...prev, { id: newId, emoji, x: Math.random() * 80 + 10 }])
                setTimeout(() => setReactions(prev => prev.filter(r => r.id !== newId)), 4000)
            })
            .subscribe()

        const focusSub = supabase
            .channel(`qa_focus-${session.id}`)
            .on('broadcast', { event: 'focus' }, (payload) => {
                setFocusedQA(payload.payload.responseId)
            })
            .subscribe()

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            supabase.removeChannel(responseSub)
            supabase.removeChannel(sessionSub)
            supabase.removeChannel(questionsSub)
            supabase.removeChannel(reactionSub)
            supabase.removeChannel(focusSub)
        }
    }, [session, questions, activeQuestion, isCreatingSlide, activateQuestion])



    const handleCreateSlide = async () => {
        if (!session || !newSlideTitle) return
        setIsSavingSlide(true)

        let options: string[] | null = null;
        if (newSlideType === 'poll') {
            options = newSlideOptions.split(',').map(s => s.trim()).filter(Boolean);
            if (options.length === 0) options = ['Option 1', 'Option 2']; // Fallback
        } else if (newSlideType === 'info' || newSlideType === 'image') {
            options = [newSlideOptions];
        }

        const { data: newQ, error } = await supabase.from('questions').insert({
            session_id: session.id,
            title: newSlideTitle,
            type: newSlideType,
            options,
            is_active: false
        }).select().single();

        if (error) {
            console.error(error)
        }
        setIsSavingSlide(false)
        setIsCreatingSlide(false)
        
        if (newQ) {
            // if it's the first question, activate it
            if (questions.length === 0) {
                activateQuestion(newQ as Question)
            }
        }
    }

    const broadcastFocus = async (responseId: string | null) => {
        if (!session) return;
        setFocusedQA(responseId);
        const channel = supabase.channel(`qa_focus-${session.id}`)
        await channel.send({
            type: 'broadcast',
            event: 'focus',
            payload: { responseId }
        })
    }

    const createTruthOrLiePoll = async (currentQuestionTitle: string, questionAnswer: string) => {
        if (!session) return;
        setIsSavingSlide(true);
        // Deselect QA popout
        broadcastFocus(null);
        
        const title = `"${Math.max(questionAnswer.length, 0) > 30 ? questionAnswer.slice(0, 30) + '...' : questionAnswer}" - Truth or Lie?`
        
        const { data, error } = await supabase.from('questions').insert({
            session_id: session.id,
            title,
            type: 'poll',
            options: ['Truth', 'Lie'],
            is_active: true
        }).select().single()

        if (data) {
            // activate it
            activateQuestion(data as Question)
            // wait for active state update locally, or just rely on subscriptions
        }
        setIsSavingSlide(false);
    }

    const triggerConfetti = () => {
        setShowConfetti(true)
        setTimeout(() => setShowConfetti(false), 8000)
    }

    const renderPollResults = () => {
        if (!activeQuestion || !activeQuestion.options) return null

        const counts: Record<string, number> = {}
        activeQuestion.options.forEach(opt => counts[opt] = 0)

        const relevantResponses = responses.filter(r => r.question_id === activeQuestion.id)
        relevantResponses.forEach(r => {
            if (counts[r.answer] !== undefined) {
                counts[r.answer]++
            }
        })

        const chartData = activeQuestion.options.map((opt, i) => ({
            name: opt,
            value: counts[opt],
            fill: COLORS[i % COLORS.length],
            x: i,
            y: counts[opt]
        }))

        return (
            <div className="w-full h-full max-w-[1400px] mx-auto flex flex-col items-center">
                <div className="mb-8 flex bg-white/10 p-2 rounded-2xl backdrop-blur-md">
                    <button
                        onClick={() => setChartType('bar')}
                        className={`px-8 py-3 rounded-xl text-lg font-bold transition-all ${chartType === 'bar' ? 'bg-indigo-500 text-white shadow-lg' : 'text-slate-200 hover:text-white hover:bg-white/5'}`}
                    >
                        Bar Chart
                    </button>
                    <button
                        onClick={() => setChartType('donut')}
                        className={`px-8 py-3 rounded-xl text-lg font-bold transition-all ml-2 ${chartType === 'donut' ? 'bg-indigo-500 text-white shadow-lg' : 'text-slate-200 hover:text-white hover:bg-white/5'}`}
                    >
                        Donut Chart
                    </button>
                </div>

                <div className="w-full flex-1 min-h-[500px] max-h-[800px]">
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={chartType}
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 1.05 }}
                            transition={{ duration: 0.6, type: "spring" }}
                            className="w-full h-full"
                        >
                            {chartType === 'bar' && (
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={chartData} layout="vertical" margin={{ top: 20, right: 100, left: 100, bottom: 20 }}>
                                        <XAxis type="number" hide />
                                        <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fill: '#fff', fontSize: 32, fontWeight: '900' }} width={300} />
                                        <Tooltip cursor={{ fill: 'rgba(255,255,255,0.05)' }} contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '12px', color: '#fff', fontSize: '24px', fontWeight: 'bold' }} />
                                        <Bar dataKey="value" radius={[0, 16, 16, 0]} barSize={80} animationDuration={1500}>
                                            {chartData.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={entry.fill} />
                                            ))}
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            )}

                            {chartType === 'donut' && (
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie
                                            data={chartData}
                                            dataKey="value"
                                            nameKey="name"
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={0}
                                            outerRadius="65%"
                                            paddingAngle={0}
                                            stroke="none"
                                            animationDuration={1500}
                                            labelLine={false}
                                            // eslint-disable-next-line @typescript-eslint/no-explicit-any
                                            label={(props: any) => {
                                                const { cx, cy, midAngle = 0, innerRadius, outerRadius, percent = 0, name, fill, x, textAnchor } = props;
                                                if (percent === 0) return null;
                                                const RADIAN = Math.PI / 180;
                                                const radiusInner = innerRadius + (outerRadius - innerRadius) * 0.65;
                                                const innerX = cx + radiusInner * Math.cos(-midAngle * RADIAN);
                                                const innerY = cy + radiusInner * Math.sin(-midAngle * RADIAN);
                                                
                                                // Create a custom clean outer label position (slightly further than default x/y)
                                                const outerRadiusLine = outerRadius + 15;
                                                const lineStartX = cx + outerRadius * Math.cos(-midAngle * RADIAN);
                                                const lineStartY = cy + outerRadius * Math.sin(-midAngle * RADIAN);
                                                const lineEndX = cx + outerRadiusLine * Math.cos(-midAngle * RADIAN);
                                                const lineEndY = cy + outerRadiusLine * Math.sin(-midAngle * RADIAN);
                                                
                                                const isRight = x > cx;
                                                const dotX = lineEndX + (isRight ? 10 : -10);
                                                const textX = dotX + (isRight ? 12 : -12);

                                                return (
                                                    <g>
                                                        {/* Custom subtle clean line */}
                                                        <line x1={lineStartX} y1={lineStartY} x2={lineEndX} y2={lineEndY} stroke="rgba(255,255,255,0.3)" strokeWidth={1.5} />
                                                        
                                                        {/* Mentimeter style dot next to label */}
                                                        <circle cx={dotX} cy={lineEndY} r={5} fill={fill} />

                                                        <text x={textX} y={lineEndY} fill="#fff" textAnchor={textAnchor} dominantBaseline="central" fontSize="24px" fontWeight="900" style={{ textShadow: '0px 2px 4px rgba(0,0,0,0.8)' }}>
                                                            {name}
                                                        </text>
                                                        <text x={innerX} y={innerY} fill="#fff" textAnchor="middle" dominantBaseline="central" fontSize="28px" fontWeight="900" style={{ textShadow: '0px 2px 4px rgba(0,0,0,0.5)' }}>
                                                            {`${(percent * 100).toFixed(0)}%`}
                                                        </text>
                                                    </g>
                                                )
                                            }}
                                        >
                                            {chartData.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={entry.fill} stroke="none" />
                                            ))}
                                        </Pie>
                                        <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '16px', color: '#fff', fontSize: '24px', fontWeight: 'bold', padding: '16px 24px' }} />
                                    </PieChart>
                                </ResponsiveContainer>
                            )}
                        </motion.div>
                    </AnimatePresence>
                </div>
            </div>
        )
    }

    const renderWordCloud = () => {
        const relevantResponses = responses.filter(r => r.question_id === activeQuestion?.id)
        const textData = relevantResponses.reduce((acc, curr) => {
            const word = curr.answer.toLowerCase().trim();
            if (!word) return acc;
            const existing = acc.find(item => item.text === word);
            if (existing) {
                existing.value += 1; // Increase weight
            } else {
                acc.push({ text: word, value: 1 });
            }
            return acc;
        }, [] as { text: string, value: number }[])

        return (
            <div className="w-full flex-1 flex justify-center items-center p-8">
                {textData.length > 0 ? (
                    <div className="flex flex-wrap justify-center items-center gap-6 max-w-5xl content-center max-h-full overflow-hidden">
                        {textData.map((w, i) => {
                            const size = Math.min(Math.max((Math.pow(1.5, w.value) * 20), 24), 140)
                            return (
                                <motion.span
                                    key={w.text}
                                    initial={{ scale: 0, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 1 }}
                                    transition={{ type: "spring", stiffness: 100, delay: i * 0.05 }}
                                    className="font-black tracking-tighter drop-shadow-xl"
                                    style={{
                                        fontSize: `${size}px`,
                                        color: COLORS[i % COLORS.length],
                                        opacity: Math.min(0.5 + (w.value * 0.2), 1),
                                        padding: '4px 8px',
                                        backgroundColor: 'rgba(255,255,255,0.05)',
                                        borderRadius: '12px'
                                    }}
                                >
                                    {w.text}
                                </motion.span>
                            )
                        })}
                    </div>
                ) : (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-white/40 text-4xl font-black tracking-wider uppercase flex flex-col gap-6 items-center">
                        <Users className="w-20 h-20 opacity-50" />
                        Waiting for responses...
                    </motion.div>
                )}
            </div>
        )
    }

    const renderInfo = () => {
        return (
            <div className="w-full flex-1 flex items-center justify-center p-12">
                {activeQuestion?.options && activeQuestion.options[0] && (
                    <h2 className="text-5xl lg:text-7xl font-semibold leading-relaxed text-indigo-100 text-center max-w-6xl whitespace-pre-wrap mix-blend-screen opacity-90">
                        {activeQuestion.options[0]}
                    </h2>
                )}
            </div>
        )
    }

    const renderImage = () => {
        return (
            <div className="w-full flex-1 flex items-center justify-center p-8">
                {activeQuestion?.options && activeQuestion.options[0] && (
                    <motion.img
                        initial={{ opacity: 0, scale: 0.9, y: 30 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{ type: "spring", stiffness: 100, damping: 20 }}
                        src={activeQuestion.options[0]}
                        alt="Slide Image"
                        className="max-w-[85%] max-h-[70vh] object-contain rounded-3xl shadow-2xl border-4 border-white/10"
                    />
                )}
            </div>
        )
    }

    const renderQA = () => {
        const qResponses = responses.filter(r => r.question_id === activeQuestion?.id)

        return (
            <div className="w-full flex-1 flex flex-col items-center justify-start p-8 overflow-y-auto custom-scrollbar relative">
                {focusedQA && (
                    <div className="fixed inset-0 bg-slate-950/95 z-[100] flex flex-col items-center justify-center p-8 backdrop-blur-md">
                        {qResponses.find(r => r.id === focusedQA) && (
                            <div className="bg-slate-800 p-12 rounded-[2rem] shadow-[0_0_100px_rgba(0,0,0,0.8)] max-w-4xl text-center flex flex-col items-center gap-8 border border-white/10 w-[90%]">
                                <MessageSquare className="w-20 h-20 text-indigo-400 opacity-50" />
                                <p className="text-3xl font-black text-white leading-relaxed">
                                    "{qResponses.find(r => r.id === focusedQA)?.answer}"
                                </p>
                                <div className="flex gap-4 mt-4">
                                    <button 
                                        onClick={() => createTruthOrLiePoll(activeQuestion!.title, qResponses.find(r => r.id === focusedQA)?.answer || '')}
                                        className="bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-bold py-3 px-6 rounded-xl transition"
                                    >
                                        Start Truth or Lie Poll
                                    </button>
                                    <button 
                                        onClick={() => broadcastFocus(null)}
                                        className="bg-slate-600 hover:bg-slate-500 text-white font-bold py-3 px-6 rounded-xl transition"
                                    >
                                        Close
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                )}
                
                {qResponses.length > 0 ? (
                    <div className="columns-2 md:columns-3 gap-6 w-full pt-4">
                        <AnimatePresence>
                            {qResponses.map((r, i) => (
                                <motion.div
                                    key={r.id}
                                    initial={{ opacity: 0, scale: 0.8, y: 20 }}
                                    animate={{ opacity: 1, scale: 1, y: 0 }}
                                    onClick={() => broadcastFocus(r.id)}
                                    transition={{ delay: i * 0.05, type: "spring" }}
                                    className={`break-inside-avoid mb-6 bg-slate-800 border border-slate-700 p-6 rounded-2xl shadow-xl hover:border-indigo-500 cursor-pointer transition ${focusedQA === r.id ? 'ring-2 ring-indigo-500' : ''}`}
                                >
                                    <MessageSquare className="w-6 h-6 text-indigo-400 mb-4 opacity-70" />
                                    <p className="text-xl font-bold text-white leading-tight">"{r.answer}"</p>
                                </motion.div>
                            ))}
                        </AnimatePresence>
                    </div>
                ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-white/40 mt-16">
                        <MessageSquare className="w-16 h-16 mb-4 opacity-30" />
                        <h2 className="text-xl font-bold">Awaiting Questions</h2>
                        <p className="text-sm opacity-60">Submissions will appear here</p>
                    </div>
                )}
            </div>
        )
    }

    const getIcon = (type: string) => {
        switch (type) {
            case 'poll': return <BarChart className="w-3 h-3" />;
            case 'word_cloud': return <Type className="w-3 h-3" />;
            case 'info': return <Type className="w-3 h-3" />;
            case 'image': return <ImageIcon className="w-3 h-3" />;
            case 'q_and_a': return <MessageSquare className="w-3 h-3" />;
            default: return <Play className="w-3 h-3" />;
        }
    }

    if (loading && !session) {
        return (
            <div className="min-h-screen bg-slate-900 flex items-center justify-center text-indigo-500">
                <Loader2 className="w-20 h-20 animate-spin" />
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-indigo-950 via-purple-900 to-black flex overflow-hidden">
            {showConfetti && <Confetti width={windowSize.width} height={windowSize.height} recycle={true} numberOfPieces={500} />}

            {/* Floating Emojis */}
            <AnimatePresence>
                {reactions.map(r => (
                    <motion.div
                        key={r.id}
                        initial={{ opacity: 0, y: '100vh', scale: 0.5 }}
                        animate={{ opacity: [0, 1, 1, 0], y: '-20vh', scale: [0.5, 1.2, 1, 1] }}
                        transition={{ duration: 4, ease: "easeOut" }}
                        className="fixed bottom-0 text-7xl md:text-9xl pointer-events-none z-50 drop-shadow-2xl"
                        style={{ left: `${r.x}%` }}
                    >
                        {r.emoji}
                    </motion.div>
                ))}
            </AnimatePresence>

            {/* Editor Modal */}
            <AnimatePresence>
                {isCreatingSlide && (
                    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.9, opacity: 0 }}
                            className="bg-slate-900 border border-white/20 p-8 rounded-[2rem] shadow-2xl w-full max-w-xl text-white"
                        >
                            <div className="flex justify-between items-center mb-6">
                                <h3 className="text-3xl font-black">Add New Slide</h3>
                                <button onClick={() => setIsCreatingSlide(false)} className="text-slate-400 hover:text-white bg-slate-800 p-2 rounded-full">
                                    <X className="w-6 h-6" />
                                </button>
                            </div>

                            <div className="space-y-6">
                                <div>
                                    <label className="block text-sm font-bold text-indigo-300 mb-2 uppercase tracking-wide">Slide Type</label>
                                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                                        {[
                                            { id: 'poll', label: 'Poll' },
                                            { id: 'word_cloud', label: 'Word Cloud' },
                                            { id: 'q_and_a', label: 'Q&A' },
                                            { id: 'info', label: 'Text/Info' },
                                            { id: 'image', label: 'Image' },
                                        ].map(type => (
                                            <button
                                                key={type.id}
                                                onClick={() => setNewSlideType(type.id as QuestionType)}
                                                className={`p-3 rounded-xl border-2 font-bold text-sm transition-all ${newSlideType === type.id ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-slate-800 border-transparent text-slate-300 hover:border-indigo-500/50'}`}
                                            >
                                                {type.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-sm font-bold text-indigo-300 mb-2 uppercase tracking-wide">Main Title / Heading</label>
                                    <input
                                        type="text"
                                        value={newSlideTitle}
                                        onChange={e => setNewSlideTitle(e.target.value)}
                                        placeholder="e.g. What is your favorite..."
                                        className="w-full bg-slate-950 border border-white/10 p-4 rounded-xl focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400 outline-none text-lg font-medium"
                                    />
                                </div>

                                {newSlideType === 'poll' && (
                                    <div>
                                        <label className="block text-sm font-bold text-indigo-300 mb-2 uppercase tracking-wide">Options (Comma separated)</label>
                                        <input
                                            type="text"
                                            value={newSlideOptions}
                                            onChange={e => setNewSlideOptions(e.target.value)}
                                            placeholder="Option 1, Option 2, Option 3..."
                                            className="w-full bg-slate-950 border border-white/10 p-4 rounded-xl focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400 outline-none text-lg font-medium"
                                        />
                                    </div>
                                )}

                                {newSlideType === 'info' && (
                                    <div>
                                        <label className="block text-sm font-bold text-indigo-300 mb-2 uppercase tracking-wide">Subtext / Paragraph</label>
                                        <textarea
                                            value={newSlideOptions}
                                            onChange={e => setNewSlideOptions(e.target.value)}
                                            placeholder="Enter additional text here..."
                                            rows={3}
                                            className="w-full bg-slate-950 border border-white/10 p-4 rounded-xl focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400 outline-none text-lg font-medium resize-none"
                                        />
                                    </div>
                                )}

                                {newSlideType === 'image' && (
                                    <div>
                                        <label className="block text-sm font-bold text-indigo-300 mb-2 uppercase tracking-wide">Image URL</label>
                                        <input
                                            type="text"
                                            value={newSlideOptions}
                                            onChange={e => setNewSlideOptions(e.target.value)}
                                            placeholder="https://..."
                                            className="w-full bg-slate-950 border border-white/10 p-4 rounded-xl focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400 outline-none text-lg font-medium"
                                        />
                                    </div>
                                )}

                                <button
                                    onClick={handleCreateSlide}
                                    disabled={isSavingSlide || !newSlideTitle.trim()}
                                    className="w-full bg-emerald-500 hover:bg-emerald-400 text-white font-black text-xl py-4 rounded-xl shadow-lg disabled:opacity-50 mt-4 transition-all"
                                >
                                    {isSavingSlide ? 'Saving...' : 'Create Slide'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>


            {/* Sidebar */}
            <aside className="w-[400px] bg-slate-950/80 backdrop-blur-2xl border-r border-white/10 p-8 flex flex-col gap-6 z-40 shadow-2xl relative">
                <div className="flex items-center gap-4 text-white font-black text-3xl drop-shadow-lg tracking-tight">
                    <LayoutDashboard className="w-10 h-10 text-indigo-400" />
                    Slide Manager
                </div>

                <div className="bg-indigo-600/20 py-4 px-6 rounded-3xl border border-indigo-400/30 text-center shadow-lg backdrop-blur-md relative overflow-hidden">
                    <p className="text-indigo-200 font-bold mb-1 uppercase tracking-[0.2em] text-[10px]">Join Flow</p>
                    <div className="text-5xl font-black tracking-[0.2em] text-white mb-2 drop-shadow-md">{session?.code}</div>
                    <p className="text-xs text-indigo-200/80 flex items-center justify-center gap-2 font-bold bg-black/40 py-1.5 px-3 mx-auto w-max rounded-full backdrop-blur-sm">
                        <QrCode className="w-3 h-3" /> menti.live
                    </p>
                </div>

                <button
                    onClick={() => setIsCreatingSlide(true)}
                    className="w-full border-2 border-dashed border-indigo-400/50 hover:border-indigo-400 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 font-black tracking-widest uppercase py-4 rounded-2xl transition-all flex justify-center items-center gap-2 shadow-inner"
                >
                    <Plus className="w-6 h-6" /> Add Slide
                </button>

                <div className="flex-1 overflow-y-auto pr-4 custom-scrollbar -mr-4">
                    <p className="text-xs font-bold text-slate-500 mb-4 px-2 tracking-widest uppercase">Use Arrow Keys ⟷ to change slides</p>
                    <div className="space-y-4">
                        {questions.map((q, idx) => {
                            const isActive = session?.active_question_id === q.id
                            return (
                                <div key={q.id} className={`p-4 rounded-2xl border-2 transition-all duration-300 cursor-pointer ${isActive ? 'bg-indigo-600/30 border-indigo-400 shadow-[0_0_20px_rgba(99,102,241,0.3)]' : 'bg-slate-900/50 border-white/5 hover:border-white/20'}`} onClick={() => activateQuestion(q)}>
                                    <div className="flex justify-between items-start mb-2">
                                        <div className="text-[10px] uppercase font-black tracking-widest text-indigo-300 font-mono inline-flex items-center gap-2 opacity-80">
                                            {getIcon(q.type)}
                                            {idx + 1}. {q.type.replace('_', ' ')}
                                        </div>
                                    </div>
                                    <div className={`font-bold text-white line-clamp-2 ${isActive ? 'text-lg' : 'text-sm opacity-80'}`}>{q.title}</div>
                                </div>
                            )
                        })}
                    </div>
                </div>

                <button
                    onClick={triggerConfetti}
                    className="mt-2 py-4 px-6 bg-gradient-to-r from-pink-600 via-fuchsia-600 to-indigo-600 hover:hue-rotate-15 text-white font-black text-sm tracking-widest uppercase rounded-2xl shadow-[0_0_30px_rgba(217,70,239,0.3)] transition-all border-2 border-fuchsia-400/50 transform hover:scale-[1.02] active:scale-95"
                >
                    🎉 Celebrate Finale
                </button>
            </aside>

            {/* Main Content */}
            <main className="flex-1 p-16 relative flex flex-col items-center justify-center !pb-24">
                {activeQuestion ? (
                    <motion.div
                        key={activeQuestion.id}
                        initial={{ opacity: 0, scale: 0.9, y: 20 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{ type: 'spring', damping: 20, stiffness: 80 }}
                        className="w-full flex-1 flex flex-col items-center max-h-full"
                    >
                        <h1 className="text-6xl lg:text-7xl xl:text-[6.5rem] font-black leading-[1.1] text-white drop-shadow-[0_10px_30px_rgba(0,0,0,0.5)] text-center mb-16 px-12 max-w-[1800px] tracking-tight">
                            {activeQuestion.title}
                        </h1>

                        <div className="w-full flex-1 flex flex-col items-center justify-center">
                            {activeQuestion.type === 'poll' && renderPollResults()}
                            {activeQuestion.type === 'word_cloud' && renderWordCloud()}
                            {activeQuestion.type === 'info' && renderInfo()}
                            {activeQuestion.type === 'image' && renderImage()}
                            {activeQuestion.type === 'q_and_a' && renderQA()}
                        </div>

                        {/* Responses counter for applicable slides */}
                        {(activeQuestion.type === 'poll' || activeQuestion.type === 'word_cloud' || activeQuestion.type === 'q_and_a') && (
                            <div className="absolute bottom-12 right-12 flex items-center gap-4 bg-white/10 backdrop-blur-2xl px-6 py-4 rounded-3xl border border-white/20 shadow-[0_10px_40px_rgba(0,0,0,0.3)] hover:scale-105 transition-transform z-10">
                                <Users className="w-6 h-6 text-white opacity-80" />
                                <span className="font-black text-3xl text-white">
                                    {responses.filter(r => r.question_id === activeQuestion.id).length}
                                </span>
                            </div>
                        )}
                    </motion.div>
                ) : (
                    <div className="flex flex-col items-center justify-center opacity-30 mt-auto mb-auto">
                        <LayoutDashboard className="w-48 h-48 mb-12 text-white drop-shadow-2xl" />
                        <h2 className="text-6xl font-black text-white tracking-widest uppercase">Awaiting Presentation</h2>
                    </div>
                )}
            </main>
        </div>
    )
}
