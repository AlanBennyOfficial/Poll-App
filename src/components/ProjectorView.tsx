'use client'

import { useState, useEffect, useMemo } from 'react'
import { supabase } from '@/lib/supabase'
import { motion, AnimatePresence } from 'framer-motion'
import { Loader2, Users, LayoutDashboard, MessageSquare } from 'lucide-react'
import type { Session, Question, Response } from '@/lib/types'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import Confetti from 'react-confetti'
import { QRCodeSVG } from 'qrcode.react'
import { getLocalIp } from '@/app/actions'

const COLORS = ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#ec4899']

const DOT_RADIUS = 14
const DOT_GAP = 6
const DOT_SPACING = DOT_RADIUS * 2 + DOT_GAP

// Mentimeter-style dot cluster chart component
function DotClusterChart({ options, counts, colors }: { options: string[], counts: Record<string, number>, colors: string[] }) {
    const dotPositions = useMemo(() => {
        return options.map((opt, optIdx) => {
            const count = counts[opt] || 0
            
            // Calculate a grid: centered pyramid bottom-up
            const maxCols = Math.max(Math.ceil(Math.sqrt(count)), 1)
            const dots: { cx: number, cy: number, key: string }[] = []
            
            const rows: number[][] = []
            for (let i = 0; i < count; i++) {
                const rowIndex = Math.floor(i / maxCols)
                if (!rows[rowIndex]) rows[rowIndex] = []
                rows[rowIndex].push(i)
            }
            
            rows.forEach((rowItems, rowIndex) => {
                const rowWidth = (rowItems.length - 1) * DOT_SPACING
                const startX = -rowWidth / 2 // Center row horizontally around 0
                rowItems.forEach((globalIndex, colIndex) => {
                    dots.push({
                        cx: startX + colIndex * DOT_SPACING,
                        cy: -rowIndex * (DOT_SPACING * 0.9), // slightly tighter vertical spacing
                        key: `${opt}-${globalIndex}`,
                    })
                })
            })
            
            return { opt, optIdx, count, dots, maxCols }
        })
    }, [options, counts])

    const maxCount = Math.max(...options.map(o => counts[o] || 0), 1)
    const maxRows = Math.ceil(Math.sqrt(maxCount))
    // Increased padding to account for shifting the cluster upwards
    const svgHeight = maxRows * DOT_SPACING + 160

    return (
        <div className="w-full h-full flex flex-col items-center justify-center px-8">
            <svg width="100%" height={svgHeight} viewBox={`0 0 1000 ${svgHeight}`} preserveAspectRatio="xMidYMax meet">
                {dotPositions.map(({ opt, optIdx, count, dots }) => {
                    const centerX = (optIdx + 0.5) * (1000 / options.length)
                    const baseX = centerX

                    const baseY = svgHeight - 70
                    // Shift dots cluster upwards so they sit completely above the count badge
                    const dotBaseY = baseY - 35

                    return (
                        <g key={opt}>
                            {/* Dots */}
                            {dots.map((dot, dotIdx) => (
                                <motion.circle
                                    key={dot.key}
                                    cx={baseX + dot.cx}
                                    cy={dotBaseY + dot.cy}
                                    r={DOT_RADIUS}
                                    fill={colors[optIdx % colors.length]}
                                    initial={{ scale: 0, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 0.9 }}
                                    transition={{
                                        type: "spring",
                                        stiffness: 300,
                                        damping: 20,
                                        delay: dotIdx * 0.04,
                                    }}
                                    style={{ filter: `drop-shadow(0 2px 4px rgba(0,0,0,0.3))` }}
                                />
                            ))}
                            {/* Count badge */}
                            {count > 0 && (
                                <motion.g
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ delay: 0.2, type: "spring" }}
                                >
                                    <circle cx={centerX} cy={baseY + 6} r={16} fill="rgba(0,0,0,0.6)" />
                                    <text x={centerX} y={baseY + 12} textAnchor="middle" fill="#fff" fontSize="16" fontWeight="900">{count}</text>
                                </motion.g>
                            )}
                            {/* Label */}
                            <text x={centerX} y={svgHeight - 12} textAnchor="middle" fill="#fff" fontSize="18" fontWeight="900" opacity={0.9}>
                                {opt.length > 18 ? opt.slice(0, 16) + '…' : opt}
                            </text>
                        </g>
                    )
                })}
            </svg>
        </div>
    )
}

export default function ProjectorView({ code }: { code: string }) {
    const [session, setSession] = useState<Session | null>(null)
    const [questions, setQuestions] = useState<Question[]>([])
    const [activeQuestion, setActiveQuestion] = useState<Question | null>(null)
    const [responses, setResponses] = useState<Response[]>([])
    const [loading, setLoading] = useState(true)
    const [chartType, setChartType] = useState<'bar' | 'pie' | 'dot'>('bar')
    const [showConfetti, setShowConfetti] = useState(false)
    const [windowSize, setWindowSize] = useState({ width: 0, height: 0 })
    const [reactions, setReactions] = useState<{ id: number, emoji: string, x: number }[]>([])
    const [localIp, setLocalIp] = useState<string>('')
    const [showUi, setShowUi] = useState(true)
    const [focusedQA, setFocusedQA] = useState<string | null>(null)

    useEffect(() => {
        getLocalIp().then(ip => setLocalIp(ip));
    }, [])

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

    useEffect(() => {
        if (!session) return

        const responseSub = supabase
            .channel('public:responses-projector')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'responses' }, (payload) => {
                if (payload.new.session_id === session.id) {
                    setResponses(prev => [...prev, payload.new as Response])
                }
            })
            .subscribe()

        const sessionSub = supabase
            .channel('public:sessions-projector')
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sessions' }, (payload) => {
                if (payload.new.id === session.id) {
                    setSession(payload.new as Session)
                    const active = questions.find(q => q.id === payload.new.active_question_id)
                    if (active) setActiveQuestion(active)
                }
            })
            .subscribe()

        // Subscribe to newly created questions dynamically from dashboard
        const questionsSub = supabase
            .channel('public:questions-projector')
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

        // Confetti broadcast listener
        const confettiSub = supabase
            .channel(`confetti-${session.id}`)
            .on('broadcast', { event: 'trigger_confetti' }, () => {
                setShowConfetti(true)
                setTimeout(() => setShowConfetti(false), 8000)
            })
            .subscribe()

        const chartTypeSub = supabase
            .channel(`chart_type-${session.id}`)
            .on('broadcast', { event: 'set_chart' }, (payload) => {
                setChartType(payload.payload.type)
            })
            .subscribe()

        const focusSub = supabase
            .channel(`qa_focus-${session.id}`)
            .on('broadcast', { event: 'focus' }, (payload) => {
                setFocusedQA(payload.payload.responseId)
            })
            .subscribe()

        return () => {
            supabase.removeChannel(responseSub)
            supabase.removeChannel(sessionSub)
            supabase.removeChannel(questionsSub)
            supabase.removeChannel(reactionSub)
            supabase.removeChannel(confettiSub)
            supabase.removeChannel(chartTypeSub)
            supabase.removeChannel(focusSub)
        }
    }, [session, questions])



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
            await supabase.from('sessions').update({ active_question_id: data.id }).eq('id', session.id);
            setActiveQuestion(data as Question);
        }
    }

    // Keyboard navigation decoupled to not recreate channels on every slide change
    useEffect(() => {
        if (!session || !questions.length) return;

        const handleKeyDown = async (e: KeyboardEvent) => {
            const currentIndex = activeQuestion ? questions.findIndex(q => q.id === activeQuestion.id) : -1;

            if (['ArrowRight', 'ArrowDown', ' '].includes(e.key)) {
                e.preventDefault();
                if (!activeQuestion) {
                    setActiveQuestion(questions[0]);
                    await supabase.from('sessions').update({ active_question_id: questions[0].id }).eq('id', session.id);
                } else if (currentIndex >= 0 && currentIndex < questions.length - 1) {
                    setActiveQuestion(questions[currentIndex + 1]);
                    await supabase.from('sessions').update({ active_question_id: questions[currentIndex + 1].id }).eq('id', session.id);
                } else if (currentIndex === questions.length - 1) {
                    setActiveQuestion(null);
                    await supabase.from('sessions').update({ active_question_id: null }).eq('id', session.id); // loop back or end
                }
            } else if (['ArrowLeft', 'ArrowUp'].includes(e.key)) {
                e.preventDefault();
                if (currentIndex > 0) {
                    setActiveQuestion(questions[currentIndex - 1]);
                    await supabase.from('sessions').update({ active_question_id: questions[currentIndex - 1].id }).eq('id', session.id);
                } else if (currentIndex === 0) {
                    setActiveQuestion(null);
                    await supabase.from('sessions').update({ active_question_id: null }).eq('id', session.id); // go back to landing
                }
            } else if (e.key === 'c' || e.key === 'C') {
                e.preventDefault();
                setShowConfetti(true);
                setTimeout(() => setShowConfetti(false), 8000);
            } else if (e.key === 'd' || e.key === 'D') {
                e.preventDefault();
                setChartType(prev => prev === 'bar' ? 'pie' : prev === 'pie' ? 'dot' : 'bar');
            } else if (e.key === 'h' || e.key === 'H') {
                e.preventDefault();
                setShowUi(prev => !prev);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [session, questions, activeQuestion]);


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

        const totalResponses = relevantResponses.length

        const chartData = activeQuestion.options.map((opt, i) => ({
            name: opt,
            value: counts[opt],
            fill: COLORS[i % COLORS.length],
            x: i,
            y: counts[opt]
        }))

        return (
            <div className="w-full h-full max-w-[1400px] mx-auto flex flex-col items-center">
                <div className="w-full flex-1 min-h-[500px] max-h-[800px]">
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={chartType}
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 1.05 }}
                            transition={{ duration: 0.6, type: "spring" }}
                            className="w-full h-full pt-10"
                        >
                            {chartType === 'bar' && (
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart key={`bar-${totalResponses}`} data={chartData} layout="vertical" margin={{ top: 20, right: 100, left: 100, bottom: 20 }}>
                                        <XAxis type="number" hide />
                                        <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fill: '#fff', fontSize: '1.2vw', fontWeight: '900' }} width={250} />
                                        <Tooltip cursor={{ fill: 'rgba(255,255,255,0.05)' }} contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '12px', color: '#fff', fontSize: '1vw', fontWeight: 'bold' }} />
                                        <Bar dataKey="value" radius={[0, 16, 16, 0]} barSize={60} animationDuration={800} animationBegin={0}>
                                            {chartData.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={entry.fill} />
                                            ))}
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            )}

                            {chartType === 'pie' && (
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart key={`pie-${totalResponses}`}>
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
                                            animationDuration={800}
                                            animationBegin={0}
                                            labelLine={false}
                                            // eslint-disable-next-line @typescript-eslint/no-explicit-any
                                            label={(props: any) => {
                                                const { cx, cy, midAngle = 0, innerRadius, outerRadius, percent = 0, name, fill, x, y, textAnchor } = props;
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
                                                
                                                // Offset for text and dot
                                                const isRight = x > cx;
                                                const dotX = lineEndX + (isRight ? 10 : -10);
                                                const textX = dotX + (isRight ? 12 : -12);

                                                return (
                                                    <g>
                                                        {/* Custom subtle clean line */}
                                                        <line x1={lineStartX} y1={lineStartY} x2={lineEndX} y2={lineEndY} stroke="rgba(255,255,255,0.3)" strokeWidth={1.5} />
                                                        
                                                        {/* Mentimeter style dot next to label */}
                                                        <circle cx={dotX} cy={lineEndY} r={5} fill={fill} />

                                                        {/* Outer Label text */}
                                                        <text x={textX} y={lineEndY} fill="#fff" textAnchor={textAnchor} dominantBaseline="central" fontSize="1.2vw" fontWeight="900" style={{ textShadow: '0px 2px 4px rgba(0,0,0,0.8)' }}>
                                                            {name}
                                                        </text>

                                                        {/* Inner Percentage */}
                                                        <text x={innerX} y={innerY} fill="#fff" textAnchor="middle" dominantBaseline="central" fontSize="1.5vw" fontWeight="900" style={{ textShadow: '0px 2px 4px rgba(0,0,0,0.5)' }}>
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
                                        <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '16px', color: '#fff', fontSize: '1vw', fontWeight: 'bold', padding: '1vw 1.5vw' }} />
                                    </PieChart>
                                </ResponsiveContainer>
                            )}

                            {chartType === 'dot' && (
                                <DotClusterChart options={activeQuestion.options} counts={counts} colors={COLORS} />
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
            <div className="flex-1 flex justify-center items-center w-full h-[50vh] mx-auto p-4">
                {textData.length > 0 ? (
                    <div className="flex flex-wrap justify-center items-center gap-6 max-w-7xl content-center max-h-full overflow-hidden">
                        {textData.map((w, i) => {
                            const size = Math.min(Math.max((Math.pow(1.5, w.value) * 30), 30), 200)
                            return (
                                <motion.span
                                    key={w.text}
                                    initial={{ scale: 0, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 1 }}
                                    transition={{ type: "spring", stiffness: 100, delay: i * 0.05 }}
                                    className="font-black tracking-tighter mix-blend-screen drop-shadow-2xl"
                                    style={{
                                        fontSize: `${size}px`,
                                        color: COLORS[i % COLORS.length],
                                        opacity: Math.min(0.5 + (w.value * 0.2), 1),
                                        padding: '4px 12px',
                                        backgroundColor: 'rgba(255,255,255,0.05)',
                                        borderRadius: '16px'
                                    }}
                                >
                                    {w.text}
                                </motion.span>
                            )
                        })}
                    </div>
                ) : (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-white/40 text-[2vw] font-black tracking-wider uppercase flex flex-col gap-6 items-center">
                        <Users className="w-[4vw] h-[4vw] opacity-50" />
                        Waiting for responses...
                    </motion.div>
                )}
            </div>
        )
    }

    const renderInfo = () => {
        return (
            <div className="w-full flex-1 flex items-center justify-center p-8">
                {activeQuestion?.options && activeQuestion.options[0] && (
                    <h2 className="text-[2.5vw] font-semibold leading-relaxed text-indigo-100 text-center w-[80%] whitespace-pre-wrap mix-blend-screen opacity-90">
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
                        className="max-w-[50vw] max-h-[50vh] object-contain rounded-3xl shadow-2xl border-4 border-white/10"
                    />
                )}
            </div>
        )
    }

    const renderQA = () => {
        const qResponses = responses.filter(r => r.question_id === activeQuestion?.id)

        if (focusedQA) {
            const focusedR = qResponses.find(r => r.id === focusedQA);
            if (focusedR) {
                return (
                    <motion.div
                        key="focused-qa"
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        transition={{ type: "spring" }}
                        className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-xl flex flex-col items-center justify-center p-16"
                    >
                        <div className="bg-white/10 p-16 rounded-[4rem] border border-white/20 shadow-[0_0_150px_rgba(255,255,255,0.15)] flex flex-col items-center max-w-[80%] pointer-events-auto">
                            <MessageSquare className="w-[8vw] h-[8vw] text-indigo-400 mb-8 opacity-80 drop-shadow-lg" />
                            <p className="text-[5vw] font-black text-white leading-tight text-center tracking-tight drop-shadow-2xl">
                                "{focusedR.answer}"
                            </p>
                            <div className="flex gap-8 mt-12">
                                <button 
                                    onClick={() => createTruthOrLiePoll(activeQuestion!.title, focusedR.answer)}
                                    className="bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-black text-3xl py-6 px-12 rounded-3xl transition"
                                >
                                    Start Truth or Lie Poll
                                </button>
                                <button 
                                    onClick={() => broadcastFocus(null)}
                                    className="bg-slate-600 hover:bg-slate-500 text-white font-black text-3xl py-6 px-12 rounded-3xl transition"
                                >
                                    Close
                                </button>
                            </div>
                        </div>
                    </motion.div>
                )
            }
        }

        return (
            <div className="w-full flex-1 flex flex-col items-center justify-start p-8 overflow-y-auto custom-scrollbar">
                {qResponses.length > 0 ? (
                    <div className="columns-2 md:columns-3 lg:columns-4 gap-8 w-[80%] pt-8">
                        <AnimatePresence>
                            {qResponses.map((r, i) => (
                                <motion.div
                                    key={r.id}
                                    initial={{ opacity: 0, scale: 0.8, y: 20 }}
                                    animate={{ opacity: 1, scale: 1, y: 0 }}
                                    onClick={() => broadcastFocus(r.id)}
                                    transition={{ delay: i * 0.05, type: "spring" }}
                                    className="break-inside-avoid mb-6 bg-white/10 backdrop-blur-md border border-white/20 p-6 rounded-3xl shadow-xl shadow-black/20 cursor-pointer hover:bg-white/20 transition"
                                >
                                    <MessageSquare className="w-[2vw] h-[2vw] text-indigo-400 mb-4 opacity-50" />
                                    <p className="text-[1.5vw] font-bold text-white leading-tight">"{r.answer}"</p>
                                </motion.div>
                            ))}
                        </AnimatePresence>
                    </div>
                ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-white/40 mt-32">
                        <MessageSquare className="w-[4vw] h-[4vw] mb-8 opacity-30" />
                        <h2 className="text-[2vw] font-black">Awaiting Questions</h2>
                    </div>
                )}
            </div>
        )
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-black flex items-center justify-center text-indigo-500">
                <Loader2 className="w-32 h-32 animate-spin" />
            </div>
        )
    }

    if (!session) {
        return (
            <div className="min-h-screen bg-black flex items-center justify-center text-white text-2xl font-bold">
                Presentation {code} not found.
            </div>
        )
    }

    const displayHost = "poll-app-livid.vercel.app";
    const joinUrl = `http://${displayHost}`;

    return (
        <div className="min-h-screen bg-black flex overflow-hidden fixed inset-0">
            {showConfetti && <Confetti width={windowSize.width} height={windowSize.height} recycle={true} numberOfPieces={800} gravity={0.15} />}

            {/* Floating Emojis */}
            <AnimatePresence>
                {reactions.map(r => (
                    <motion.div
                        key={r.id}
                        initial={{ opacity: 0, y: '100vh', scale: 0.5 }}
                        animate={{ opacity: [0, 1, 1, 0], y: '-20vh', scale: [0.5, 1.2, 1, 1] }}
                        transition={{ duration: 4, ease: "easeOut" }}
                        className="fixed bottom-0 text-[10rem] md:text-[15rem] pointer-events-none z-[100] drop-shadow-2xl"
                        style={{ left: `${r.x}%` }}
                    >
                        {r.emoji}
                    </motion.div>
                ))}
            </AnimatePresence>

            <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-br from-indigo-950 via-purple-900 to-black z-0 opacity-80" />

            {/* QR Code Top Left - Heart Shaped Accent */}
            {showUi && (
                <div className="absolute top-8 left-8 z-[60] bg-black/40 backdrop-blur-lg p-4 rounded-[2rem] border border-fuchsia-500/30 shadow-[0_0_50px_rgba(236,72,153,0.3)] flex flex-col items-center gap-3 group">
                    <p className="text-fuchsia-200 font-black text-[1vw] max-text-lg uppercase tracking-widest opacity-90 drop-shadow-md">Scan to join</p>
                    <div className="bg-white p-2 rounded-2xl shadow-inner flex items-center justify-center relative overflow-hidden transition-transform group-hover:scale-105 duration-500">
                        <img src="/qr-code.png" alt="Scan to join" className="w-[10vw] h-[10vw] max-w-[150px] max-h-[150px] object-contain drop-shadow-sm" />
                    </div>
                </div>
            )}

            {/* Join Link Bottom Center */}
            {showUi && (
                <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-[60] bg-black/40 backdrop-blur-lg px-8 py-4 rounded-[2rem] border border-white/20 shadow-2xl flex items-center gap-4">
                    <p className="text-white font-bold text-[1.5vw] uppercase tracking-widest opacity-80">Join at</p>
                    <p className="text-[2.5vw] font-black tracking-widest text-indigo-400 drop-shadow-[0_0_15px_rgba(129,140,248,0.5)]">{displayHost}</p>
                </div>
            )}

            {/* Main Content Full Screen */}
            <main className="flex-1 p-24 relative flex flex-col items-center justify-center !pb-24 z-10 w-full">
                {activeQuestion ? (
                    <motion.div
                        key={activeQuestion.id}
                        initial={{ opacity: 0, scale: 0.9, y: 20 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{ type: 'spring', damping: 20, stiffness: 80 }}
                        className="w-full flex-1 flex flex-col items-center min-h-full"
                    >
                        <h1 className="text-[3.5vw] font-black leading-[1.2] text-white drop-shadow-[0_10px_30px_rgba(0,0,0,0.5)] text-center mb-6 px-12 w-[90%] tracking-tight">
                            {activeQuestion.title}
                        </h1>

                        <div className="w-full flex-1 flex flex-col items-center justify-center">
                            {activeQuestion.type === 'poll' && renderPollResults()}
                            {activeQuestion.type === 'word_cloud' && renderWordCloud()}
                            {activeQuestion.type === 'info' && renderInfo()}
                            {activeQuestion.type === 'image' && renderImage()}
                            {activeQuestion.type === 'q_and_a' && renderQA()}
                        </div>

                        {/* Responses counter */}
                        {(activeQuestion.type === 'poll' || activeQuestion.type === 'word_cloud' || activeQuestion.type === 'q_and_a') && (
                            <div className="absolute bottom-8 right-8 flex items-center gap-4 bg-white/10 backdrop-blur-2xl px-6 py-4 rounded-full border border-white/20 shadow-[0_10px_40px_rgba(0,0,0,0.5)] z-10">
                                <Users className="w-[2vw] h-[2vw] text-white opacity-80" />
                                <span className="font-black text-[2vw] text-white">
                                    {responses.filter(r => r.question_id === activeQuestion.id).length}
                                </span>
                            </div>
                        )}
                    </motion.div>
                ) : (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="flex flex-col items-center justify-center mt-auto mb-auto"
                    >
                        <h2 className="text-[6vw] font-black text-transparent bg-clip-text bg-gradient-to-br from-indigo-300 to-fuchsia-300 drop-shadow-[0_0_50px_rgba(217,70,239,0.3)] px-4 leading-normal pb-4 text-center tracking-tighter">Adios Amigos 2.0!</h2>
                    </motion.div>
                )}
            </main>
        </div>
    )
}
