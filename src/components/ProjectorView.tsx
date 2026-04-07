'use client'

import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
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

// Maximum number of emoji reactions visible on screen at once
const MAX_VISIBLE_REACTIONS = 30
// How long each reaction lives on screen (ms)
const REACTION_LIFETIME = 4000
// Minimum interval between processing batched reactions (ms)
const REACTION_BATCH_INTERVAL = 100
// Response batching interval (ms) — batch DB inserts into one state update
const RESPONSE_BATCH_INTERVAL = 200

// Mentimeter-style dot cluster chart component — uses CSS transitions instead of per-dot Framer Motion
function DotClusterChart({ options, counts, colors }: { options: string[], counts: Record<string, number>, colors: string[] }) {
    const dotPositions = useMemo(() => {
        return options.map((opt, optIdx) => {
            const count = counts[opt] || 0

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
                const startX = -rowWidth / 2
                rowItems.forEach((globalIndex, colIndex) => {
                    dots.push({
                        cx: startX + colIndex * DOT_SPACING,
                        cy: -rowIndex * (DOT_SPACING * 0.9),
                        key: `${opt}-${globalIndex}`,
                    })
                })
            })

            return { opt, optIdx, count, dots, maxCols }
        })
    }, [options, counts])

    const maxCount = Math.max(...options.map(o => counts[o] || 0), 1)
    const maxRows = Math.ceil(Math.sqrt(maxCount))
    const svgHeight = maxRows * DOT_SPACING + 160

    return (
        <div className="w-full h-full flex flex-col items-center justify-center px-8">
            <svg width="100%" height={svgHeight} viewBox={`0 0 1000 ${svgHeight}`} preserveAspectRatio="xMidYMax meet">
                {dotPositions.map(({ opt, optIdx, count, dots }) => {
                    const centerX = (optIdx + 0.5) * (1000 / options.length)
                    const baseX = centerX
                    const baseY = svgHeight - 70
                    const dotBaseY = baseY - 35

                    return (
                        <g key={opt}>
                            {/* Use plain SVG circles with CSS transition instead of motion.circle */}
                            {dots.map((dot) => (
                                <circle
                                    key={dot.key}
                                    cx={baseX + dot.cx}
                                    cy={dotBaseY + dot.cy}
                                    r={DOT_RADIUS}
                                    fill={colors[optIdx % colors.length]}
                                    opacity={0.9}
                                    style={{
                                        filter: `drop-shadow(0 2px 4px rgba(0,0,0,0.3))`,
                                        transition: 'cx 0.3s ease, cy 0.3s ease, r 0.3s ease',
                                    }}
                                />
                            ))}
                            {/* Count badge */}
                            {count > 0 && (
                                <g>
                                    <circle cx={centerX} cy={baseY + 6} r={16} fill="rgba(0,0,0,0.6)" />
                                    <text x={centerX} y={baseY + 12} textAnchor="middle" fill="#fff" fontSize="16" fontWeight="900">{count}</text>
                                </g>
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

// Lightweight emoji float — uses CSS animation instead of Framer Motion
const reactionKeyframes = `
@keyframes floatUp {
    0% { opacity: 0; transform: translateY(0) scale(0.5); }
    10% { opacity: 1; transform: translateY(-10vh) scale(1.2); }
    50% { opacity: 1; transform: translateY(-50vh) scale(1); }
    100% { opacity: 0; transform: translateY(-120vh) scale(1); }
}
`;

function FloatingReaction({ emoji, x, duration }: { emoji: string; x: number; duration: number }) {
    return (
        <div
            className="fixed bottom-0 text-[10rem] md:text-[15rem] pointer-events-none z-[100] drop-shadow-2xl"
            style={{
                left: `${x}%`,
                animation: `floatUp ${duration}ms ease-out forwards`,
                willChange: 'transform, opacity',
            }}
        >
            {emoji}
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

    // Refs for stable access in callbacks without re-creating subscriptions
    const questionsRef = useRef<Question[]>([])
    const activeQuestionRef = useRef<Question | null>(null)
    const sessionRef = useRef<Session | null>(null)

    // Keep refs in sync
    useEffect(() => { questionsRef.current = questions }, [questions])
    useEffect(() => { activeQuestionRef.current = activeQuestion }, [activeQuestion])
    useEffect(() => { sessionRef.current = session }, [session])

    // ── Reaction batching system ──
    // Incoming reactions are queued and flushed at a controlled rate
    const reactionQueueRef = useRef<{ emoji: string }[]>([])
    const reactionIdRef = useRef(0)
    const reactionTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

    // Start the reaction flush interval once
    useEffect(() => {
        reactionTimerRef.current = setInterval(() => {
            if (reactionQueueRef.current.length === 0) return

            // Take up to 3 reactions per tick to smooth out bursts
            const batch = reactionQueueRef.current.splice(0, 3)

            setReactions(prev => {
                const now = Date.now()
                const newItems = batch.map(item => ({
                    id: reactionIdRef.current++,
                    emoji: item.emoji,
                    x: Math.random() * 80 + 10,
                    _born: now,
                }))

                // Combine, cap at MAX_VISIBLE_REACTIONS (keep newest)
                const combined = [...prev, ...newItems]
                if (combined.length > MAX_VISIBLE_REACTIONS) {
                    return combined.slice(combined.length - MAX_VISIBLE_REACTIONS)
                }
                return combined
            })
        }, REACTION_BATCH_INTERVAL)

        return () => {
            if (reactionTimerRef.current) clearInterval(reactionTimerRef.current)
        }
    }, [])

    // Clean up expired reactions periodically
    useEffect(() => {
        const cleanup = setInterval(() => {
            setReactions(prev => {
                if (prev.length === 0) return prev
                // Just remove oldest ones that have been around longer than REACTION_LIFETIME
                // Since we don't store birth time in state, use a simpler approach:
                // remove the oldest entries if we're at capacity
                return prev.slice(-MAX_VISIBLE_REACTIONS)
            })
        }, REACTION_LIFETIME)

        return () => clearInterval(cleanup)
    }, [])

    // Auto-remove each reaction after its lifetime
    useEffect(() => {
        if (reactions.length === 0) return

        const timers = reactions.map(r => {
            return setTimeout(() => {
                setReactions(prev => prev.filter(item => item.id !== r.id))
            }, REACTION_LIFETIME)
        })

        return () => timers.forEach(t => clearTimeout(t))
        // Only set timers for newly added reactions — depend on length to avoid infinite loop
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reactions.length])

    // ── Response batching system ──
    const responseBatchRef = useRef<Response[]>([])
    const responseFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    const flushResponses = useCallback(() => {
        if (responseBatchRef.current.length === 0) return
        const batch = [...responseBatchRef.current]
        responseBatchRef.current = []
        setResponses(prev => [...prev, ...batch])
    }, [])

    const queueResponse = useCallback((response: Response) => {
        responseBatchRef.current.push(response)
        // Debounced flush: reset timer on each new response, flush after RESPONSE_BATCH_INTERVAL
        if (responseFlushTimerRef.current) clearTimeout(responseFlushTimerRef.current)
        responseFlushTimerRef.current = setTimeout(flushResponses, RESPONSE_BATCH_INTERVAL)
    }, [flushResponses])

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

    // ── Realtime subscriptions — created ONCE when session is set ──
    useEffect(() => {
        if (!session) return

        const responseSub = supabase
            .channel('public:responses-projector')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'responses' }, (payload) => {
                if (payload.new.session_id === session.id) {
                    // Batch responses instead of setting state on every single INSERT
                    queueResponse(payload.new as Response)
                }
            })
            .subscribe()

        const sessionSub = supabase
            .channel('public:sessions-projector')
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sessions' }, (payload) => {
                if (payload.new.id === session.id) {
                    setSession(payload.new as Session)
                    // Use ref to access latest questions without re-creating this subscription
                    const active = questionsRef.current.find(q => q.id === payload.new.active_question_id)
                    if (active) setActiveQuestion(active)
                    else if (!payload.new.active_question_id) setActiveQuestion(null)
                }
            })
            .subscribe()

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
                // Queue instead of immediate state update
                reactionQueueRef.current.push({ emoji })
            })
            .subscribe()

        const confettiSub = supabase
            .channel(`confetti-${session.id}`)
            .on('broadcast', { event: 'trigger_confetti' }, () => {
                setShowConfetti(true)
                setTimeout(() => setShowConfetti(false), 8000)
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
            supabase.removeChannel(focusSub)
        }
        // Only depend on session.id — use refs for everything else
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [session?.id])

    // Chart type broadcast listener
    useEffect(() => {
        if (!session) return
        const chartTypeSub = supabase
            .channel(`chart_type-${session.id}`)
            .on('broadcast', { event: 'set_chart' }, (payload) => {
                setChartType(payload.payload.type)
            })
            .subscribe()
        return () => { supabase.removeChannel(chartTypeSub) }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [session?.id])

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

    // Keyboard navigation — uses refs to avoid re-creating on every slide change
    useEffect(() => {
        if (!session) return;

        const handleKeyDown = async (e: KeyboardEvent) => {
            const currentQuestions = questionsRef.current;
            const currentActive = activeQuestionRef.current;
            const currentSession = sessionRef.current;
            if (!currentSession || !currentQuestions.length) return;

            const currentIndex = currentActive ? currentQuestions.findIndex(q => q.id === currentActive.id) : -1;

            if (['ArrowRight', 'ArrowDown', ' '].includes(e.key)) {
                e.preventDefault();
                if (!currentActive) {
                    setActiveQuestion(currentQuestions[0]);
                    await supabase.from('sessions').update({ active_question_id: currentQuestions[0].id }).eq('id', currentSession.id);
                } else if (currentIndex >= 0 && currentIndex < currentQuestions.length - 1) {
                    setActiveQuestion(currentQuestions[currentIndex + 1]);
                    await supabase.from('sessions').update({ active_question_id: currentQuestions[currentIndex + 1].id }).eq('id', currentSession.id);
                } else if (currentIndex === currentQuestions.length - 1) {
                    setActiveQuestion(null);
                    await supabase.from('sessions').update({ active_question_id: null }).eq('id', currentSession.id);
                }
            } else if (['ArrowLeft', 'ArrowUp'].includes(e.key)) {
                e.preventDefault();
                if (currentIndex > 0) {
                    setActiveQuestion(currentQuestions[currentIndex - 1]);
                    await supabase.from('sessions').update({ active_question_id: currentQuestions[currentIndex - 1].id }).eq('id', currentSession.id);
                } else if (currentIndex === 0) {
                    setActiveQuestion(null);
                    await supabase.from('sessions').update({ active_question_id: null }).eq('id', currentSession.id);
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
        // Only depend on session existence — everything else via refs
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [session?.id]);

    // ── Memoized computed data to avoid recalculating on every render ──
    const pollData = useMemo(() => {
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

        return { counts, totalResponses, chartData }
    }, [activeQuestion, responses])

    const responseCount = useMemo(() => {
        if (!activeQuestion) return 0
        return responses.filter(r => r.question_id === activeQuestion.id).length
    }, [activeQuestion, responses])


    const renderPollResults = () => {
        if (!activeQuestion || !activeQuestion.options || !pollData) return null

        const { counts, chartData } = pollData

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
                                    {/* Removed key={totalResponses} — this was forcing full chart unmount/remount on every vote */}
                                    <BarChart data={chartData} layout="vertical" margin={{ top: 20, right: 100, left: 100, bottom: 20 }}>
                                        <XAxis type="number" hide />
                                        <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fill: '#fff', fontSize: '1.2vw', fontWeight: '900' }} width={250} />
                                        <Tooltip cursor={{ fill: 'rgba(255,255,255,0.05)' }} contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '12px', color: '#fff', fontSize: '1vw', fontWeight: 'bold' }} />
                                        <Bar dataKey="value" radius={[0, 16, 16, 0]} barSize={60} animationDuration={400} animationBegin={0} isAnimationActive={true}>
                                            {chartData.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={entry.fill} />
                                            ))}
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            )}

                            {chartType === 'pie' && (
                                <ResponsiveContainer width="100%" height="100%">
                                    {/* Removed key={totalResponses} */}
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
                                            animationDuration={400}
                                            animationBegin={0}
                                            labelLine={false}
                                            label={(props: unknown) => {
                                                const { cx, cy, midAngle = 0, innerRadius, outerRadius, percent = 0, name, fill, x, textAnchor } = props as { cx: number, cy: number, midAngle?: number, innerRadius: number, outerRadius: number, percent?: number, name: string, fill: string, x: number, y: number, textAnchor: "inherit" | "end" | "middle" | "start" | undefined };
                                                if (percent === 0) return null;
                                                const RADIAN = Math.PI / 180;
                                                const radiusInner = innerRadius + (outerRadius - innerRadius) * 0.65;
                                                const innerX = cx + radiusInner * Math.cos(-midAngle * RADIAN);
                                                const innerY = cy + radiusInner * Math.sin(-midAngle * RADIAN);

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
                                                        <line x1={lineStartX} y1={lineStartY} x2={lineEndX} y2={lineEndY} stroke="rgba(255,255,255,0.3)" strokeWidth={1.5} />
                                                        <circle cx={dotX} cy={lineEndY} r={5} fill={fill} />
                                                        <text x={textX} y={lineEndY} fill="#fff" textAnchor={textAnchor} dominantBaseline="central" fontSize="1.2vw" fontWeight="900" style={{ textShadow: '0px 2px 4px rgba(0,0,0,0.8)' }}>
                                                            {name}
                                                        </text>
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
                                    transition={{ delay: Math.min(i * 0.05, 1), type: "spring" }}
                                    className="break-inside-avoid mb-6 bg-white/10 backdrop-blur-md border border-white/20 p-6 rounded-3xl shadow-xl shadow-black/20 cursor-pointer hover:bg-white/20 transition"
                                >
                                    <MessageSquare className="w-[2vw] h-[2vw] text-indigo-400 mb-4 opacity-50" />
                                    <p className="text-[1.5vw] font-bold text-white leading-tight">&quot;{r.answer}&quot;</p>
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
            {/* Inject CSS keyframes for reaction animation */}
            <style>{reactionKeyframes}</style>

            {showConfetti && <Confetti width={windowSize.width} height={windowSize.height} recycle={true} numberOfPieces={800} gravity={0.15} />}

            {/* Floating Emojis — lightweight CSS animations, capped count */}
            {reactions.map(r => (
                <FloatingReaction key={r.id} emoji={r.emoji} x={r.x} duration={REACTION_LIFETIME} />
            ))}

            <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-br from-indigo-950 via-purple-900 to-black z-0 opacity-80" />

            {/* QR Code Top Left */}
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
                                    {responseCount}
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
