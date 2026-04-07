'use client'

import { useState, useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { motion, AnimatePresence } from 'framer-motion'
import { Loader2, LayoutDashboard, Play, Type, Image as ImageIcon, MessageSquare, Plus, X, MonitorPlay, BarChart } from 'lucide-react'
import type { Session, Question, QuestionType, Response } from '@/lib/types'

export default function DashboardView({ code }: { code: string }) {
    const [session, setSession] = useState<Session | null>(null)
    const [questions, setQuestions] = useState<Question[]>([])
    const [responses, setResponses] = useState<Response[]>([])
    const [activeQuestion, setActiveQuestion] = useState<Question | null>(null)
    const [loading, setLoading] = useState(true)
    const [chartType, setChartType] = useState<'bar' | 'pie' | 'dot'>('bar')
    const [focusedQA, setFocusedQA] = useState<string | null>(null)

    // Slide Editor State
    const [isCreatingSlide, setIsCreatingSlide] = useState(false)
    const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null)
    const [newSlideType, setNewSlideType] = useState<QuestionType>('poll')
    const [newSlideTitle, setNewSlideTitle] = useState('')
    const [newSlideOptions, setNewSlideOptions] = useState('')
    const [isSavingSlide, setIsSavingSlide] = useState(false)
    const [slideToDeleteId, setSlideToDeleteId] = useState<string | null>(null)

    const questionsRef = useRef<Question[]>([])

    useEffect(() => {
        questionsRef.current = questions
    }, [questions])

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

    const activateQuestion = async (q: Question) => {
        if (!session) return
        await supabase.from('sessions').update({ active_question_id: q.id }).eq('id', session.id)
        setActiveQuestion(q)
    }

    useEffect(() => {
        if (!session) return

        // Powerpoint-like Keyboard Navigation in Dashboard
        const handleKeyDown = (e: KeyboardEvent) => {
            if (isCreatingSlide) return; // disable when typing in modal
            if (!questions.length) return;
            const currentIndex = questions.findIndex(q => q.id === activeQuestion?.id);

            if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ') {
                if (currentIndex < questions.length - 1) {
                    activateQuestion(questions[currentIndex + 1]);
                } else if (currentIndex === questions.length - 1) {
                    supabase.from('sessions').update({ active_question_id: null }).eq('id', session.id);
                    setActiveQuestion(null);
                }
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                if (currentIndex > 0) {
                    activateQuestion(questions[currentIndex - 1]);
                }
            }
        };
        window.addEventListener('keydown', handleKeyDown);

        const sessionSub = supabase
            .channel('public:sessions')
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sessions' }, (payload) => {
                if (payload.new.id === session.id) {
                    setSession(payload.new as Session)
                    const activeQ = questionsRef.current.find(q => q.id === payload.new.active_question_id)
                    if (activeQ) setActiveQuestion(activeQ)
                    else if (!payload.new.active_question_id) setActiveQuestion(null)
                }
            })
            .subscribe()

        const responseSub = supabase
            .channel('public:responses-dashboard')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'responses' }, (payload) => {
                if (payload.new.session_id === session.id) {
                    setResponses(prev => [...prev, payload.new as Response])
                }
            })
            .subscribe()

        const focusSub = supabase
            .channel(`qa_focus-${session.id}`)
            .on('broadcast', { event: 'focus' }, (payload) => {
                setFocusedQA(payload.payload.responseId)
            })
            .subscribe()

        const questionsSub = supabase
            .channel('public:questions-dash')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'questions' }, (payload) => {
                if (payload.new.session_id === session.id) {
                    setQuestions(prev => [...prev, payload.new as Question])
                }
            })
            .subscribe()

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            supabase.removeChannel(questionsSub)
            supabase.removeChannel(sessionSub)
            supabase.removeChannel(responseSub)
            supabase.removeChannel(focusSub)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [session, activeQuestion, isCreatingSlide])

    const handleCreateSlide = async () => {
        if (!session || !newSlideTitle) return
        setIsSavingSlide(true)

        let options: string[] | null = null;
        if (newSlideType === 'poll') {
            options = newSlideOptions.split(',').map(s => s.trim()).filter(Boolean);
            if (options.length === 0) options = ['Option 1', 'Option 2'];
        } else if (newSlideType === 'info' || newSlideType === 'image') {
            options = [newSlideOptions];
        }

        if (editingQuestionId) {
            const { data: updatedQ } = await supabase.from('questions').update({
                title: newSlideTitle,
                type: newSlideType,
                options
            }).eq('id', editingQuestionId).select().single();
            if (updatedQ) {
                setIsCreatingSlide(false)
                setEditingQuestionId(null)
                setNewSlideTitle('')
                setNewSlideOptions('')
                setQuestions(prev => prev.map(q => q.id === updatedQ.id ? updatedQ as Question : q))
                if (activeQuestion?.id === updatedQ.id) setActiveQuestion(updatedQ as Question)
            }
            setIsSavingSlide(false)
            return;
        }

        const { data: newQ } = await supabase.from('questions').insert({
            session_id: session.id,
            title: newSlideTitle,
            type: newSlideType,
            options,
            is_active: false
        }).select().single();

        if (newQ) {
            setIsCreatingSlide(false)
            setNewSlideTitle('')
            setNewSlideOptions('')
            if (questions.length === 0) {
                activateQuestion(newQ as Question)
            }
        }
        setIsSavingSlide(false)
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
        broadcastFocus(null);
        
        const title = `"${Math.max(questionAnswer.length, 0) > 30 ? questionAnswer.slice(0, 30) + '...' : questionAnswer}" - Truth or Lie?`
        
        const { data } = await supabase.from('questions').insert({
            session_id: session.id,
            title,
            type: 'poll',
            options: ['Truth', 'Lie'],
            is_active: true
        }).select().single()

        if (data) {
            activateQuestion(data as Question)
        }
        setIsSavingSlide(false);
    }

    const openEditModal = (q: Question) => {
        setIsCreatingSlide(true);
        setEditingQuestionId(q.id);
        setNewSlideType(q.type);
        setNewSlideTitle(q.title);
        setNewSlideOptions(q.options ? q.options.join(', ') : '');
    }

    const deleteQuestion = async () => {
        if (!slideToDeleteId) return;
        const qId = slideToDeleteId;
        setSlideToDeleteId(null);
        await supabase.from('questions').delete().eq('id', qId);
        setQuestions(prev => prev.filter(q => q.id !== qId));
        if (activeQuestion?.id === qId) {
            setActiveQuestion(null);
            if (session) {
                await supabase.from('sessions').update({ active_question_id: null }).eq('id', session.id);
            }
        }
    }

    const moveQuestion = async (index: number, direction: 'up' | 'down') => {
        if (direction === 'up' && index === 0) return;
        if (direction === 'down' && index === questions.length - 1) return;

        const targetIndex = direction === 'up' ? index - 1 : index + 1;
        const currentQ = { ...questions[index] };
        const targetQ = { ...questions[targetIndex] };

        // Swap timestamps in local state instantly for UI feel
        const tempTime = currentQ.created_at;
        currentQ.created_at = targetQ.created_at;
        targetQ.created_at = tempTime;

        // Sort local array
        const newQuestions = [...questions];
        newQuestions[index] = currentQ;
        newQuestions[targetIndex] = targetQ;
        newQuestions.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
        setQuestions(newQuestions);

        // Commit swaps to database
        await Promise.all([
            supabase.from('questions').update({ created_at: currentQ.created_at }).eq('id', currentQ.id),
            supabase.from('questions').update({ created_at: targetQ.created_at }).eq('id', targetQ.id)
        ]);
    }

    const triggerConfetti = async () => {
        if (!session) return;
        const channel = supabase.channel(`confetti-${session.id}`)
        await channel.send({
            type: 'broadcast',
            event: 'trigger_confetti',
            payload: {}
        })
    }

    const toggleChartType = async (type: 'bar' | 'pie' | 'dot') => {
        if (!session) return;
        setChartType(type);
        const channel = supabase.channel(`chart_type-${session.id}`)
        await channel.send({
            type: 'broadcast',
            event: 'set_chart',
            payload: { type }
        })
    }

    const openProjectorScreen = () => {
        window.open(`/presenter/${code}/projector`, '_blank');
    }

    const getIcon = (type: string) => {
        switch (type) {
            case 'poll': return <BarChart className="w-4 h-4" />;
            case 'word_cloud': return <Type className="w-4 h-4" />;
            case 'info': return <Type className="w-4 h-4" />;
            case 'image': return <ImageIcon className="w-4 h-4" />;
            case 'q_and_a': return <MessageSquare className="w-4 h-4" />;
            default: return <Play className="w-4 h-4" />;
        }
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-slate-900 flex items-center justify-center text-indigo-500">
                <Loader2 className="w-20 h-20 animate-spin" />
            </div>
        )
    }

    if (!session) {
        return (
            <div className="min-h-screen bg-slate-900 flex items-center justify-center text-white text-2xl font-bold">
                Session {code} not found. Please click the Back button and try again.
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-slate-950 flex overflow-hidden">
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
                                <h3 className="text-3xl font-black">{editingQuestionId ? 'Edit Slide' : 'Add New Slide'}</h3>
                                <button onClick={() => { setIsCreatingSlide(false); setEditingQuestionId(null); setNewSlideTitle(''); setNewSlideOptions(''); }} className="text-slate-400 hover:text-white bg-slate-800 p-2 rounded-full">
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
                                    {isSavingSlide ? 'Saving...' : (editingQuestionId ? 'Save Changes' : 'Create Slide')}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Confirm Delete Modal */}
            <AnimatePresence>
                {slideToDeleteId && (
                    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.9, opacity: 0 }}
                            className="bg-slate-900 border border-red-500/30 p-8 rounded-[2rem] shadow-2xl w-full max-w-sm text-center text-white"
                        >
                            <h3 className="text-3xl font-black mb-4">Delete Slide?</h3>
                            <p className="text-slate-400 mb-8 font-medium text-lg">Are you sure you want to delete this slide? This action cannot be undone.</p>
                            <div className="flex gap-4">
                                <button onClick={() => setSlideToDeleteId(null)} className="flex-1 bg-slate-800 hover:bg-slate-700 text-white font-bold py-4 rounded-xl transition-all">Cancel</button>
                                <button onClick={deleteQuestion} className="flex-1 bg-red-600 hover:bg-red-500 text-white font-bold py-4 rounded-xl shadow-lg transition-all">Delete</button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Complete Screen Slide Manager */}
            <main className="flex-1 w-full bg-slate-950 p-10 flex flex-col gap-8 h-screen overflow-hidden">
                <header className="flex items-center justify-between border-b border-white/10 pb-6 shrink-0">
                    <div className="flex items-center gap-4 text-white font-black text-4xl drop-shadow-lg tracking-tight">
                        <LayoutDashboard className="w-12 h-12 text-indigo-400" />
                        Create Mode
                    </div>

                    <div className="flex gap-4">
                        <button
                            onClick={() => {
                                if (questions.length > 0 && (!session || !session.active_question_id)) {
                                    activateQuestion(questions[0])
                                }
                                openProjectorScreen()
                            }}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white px-6 md:px-8 py-4 rounded-2xl font-bold uppercase tracking-widest flex items-center gap-3 shadow-[0_0_20px_rgba(16,185,129,0.4)] transition-all transform hover:scale-105"
                        >
                            <Play className="w-6 h-6" /> Start Presentation
                        </button>
                        <button
                            onClick={openProjectorScreen}
                            className="bg-indigo-600 hover:bg-indigo-500 text-white px-6 md:px-8 py-4 rounded-2xl font-bold uppercase tracking-widest flex items-center gap-3 shadow-[0_0_20px_rgba(99,102,241,0.4)] transition-all transform hover:scale-105"
                        >
                            <MonitorPlay className="w-6 h-6" /> Projector
                        </button>
                    </div>
                </header>

                <div className="flex flex-1 gap-10 overflow-hidden min-h-0">
                    {/* Left: Slides List */}
                    <div className="w-1/3 bg-slate-900/50 rounded-3xl border border-white/10 p-6 flex flex-col min-h-0">
                        <button
                            onClick={() => { setIsCreatingSlide(true); setEditingQuestionId(null); setNewSlideTitle(''); setNewSlideOptions(''); }}
                            className="w-full border-2 border-dashed border-indigo-400/50 hover:border-indigo-400 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 font-black tracking-widest uppercase py-6 rounded-2xl transition-all flex justify-center items-center gap-3 shadow-inner mb-6 shrink-0"
                        >
                            <Plus className="w-6 h-6" /> Add Slide
                        </button>

                        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-4">
                            {questions.map((q, idx) => {
                                const isActive = session?.active_question_id === q.id
                                return (
                                    <div key={q.id} className={`p-6 rounded-2xl border-2 transition-all duration-300 relative group cursor-pointer ${isActive ? 'bg-indigo-600/30 border-indigo-400 shadow-[0_0_20px_rgba(99,102,241,0.3)]' : 'bg-slate-900 border-white/5 hover:border-white/20'}`} onClick={() => activateQuestion(q)}>

                                        {/* Hover controls for reordering and deleting */}
                                        <div className="absolute top-2 right-2 flex gap-1 bg-slate-950 p-1 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity drop-shadow-lg z-10" onClick={e => e.stopPropagation()}>
                                            <button onClick={() => openEditModal(q)} className="p-1 hover:bg-indigo-500/20 text-indigo-400 rounded"><span className="text-xs px-1 font-bold">EDIT</span></button>
                                            <button onClick={() => moveQuestion(idx, 'up')} disabled={idx === 0} className="p-1 hover:bg-slate-800 rounded disabled:opacity-30 text-white"><span className="text-lg leading-none">↑</span></button>
                                            <button onClick={() => moveQuestion(idx, 'down')} disabled={idx === questions.length - 1} className="p-1 hover:bg-slate-800 rounded disabled:opacity-30 text-white"><span className="text-lg leading-none">↓</span></button>
                                            <button onClick={() => setSlideToDeleteId(q.id)} className="p-1 hover:bg-red-500/20 text-red-400 rounded"><X className="w-4 h-4" /></button>
                                        </div>

                                        <div className="flex justify-between items-start mb-3">
                                            <div className="text-xs uppercase font-black tracking-widest text-indigo-300 font-mono inline-flex items-center gap-2 bg-black/40 px-3 py-1.5 rounded-lg z-0">
                                                {getIcon(q.type)}
                                                {idx + 1}. {q.type.replace('_', ' ')}
                                            </div>
                                            {isActive && <div className="text-xs font-black bg-emerald-500 text-white px-3 py-1 rounded-full uppercase tracking-widest animate-pulse z-0 mt-1 mr-8 group-hover:mr-16 transition-all">Live</div>}
                                        </div>
                                        <div className={`font-bold text-white line-clamp-2 ${isActive ? 'text-xl' : 'text-lg opacity-80'} pr-8`}>{q.title}</div>
                                    </div>
                                )
                            })}
                        </div>
                    </div>

                    {/* Right: Selected Slide Controls and Preview */}
                    <div className="w-2/3 bg-slate-900/30 rounded-3xl border border-white/10 p-8 flex flex-col items-center justify-center text-center overflow-y-auto">
                        {activeQuestion ? (
                            <div className="max-w-3xl w-full">
                                <h2 className="text-5xl font-black text-white mb-8 leading-tight">{activeQuestion.title}</h2>
                                {activeQuestion.type === 'poll' && (
                                    <div className="bg-slate-900 p-8 rounded-3xl border border-white/10 mb-8">
                                        <p className="text-slate-400 uppercase tracking-widest font-bold mb-4">Poll Options</p>
                                        <div className="flex flex-wrap gap-4 justify-center">
                                            {activeQuestion.options?.map((opt, i) => (
                                                <div key={i} className="bg-indigo-600/20 text-indigo-200 border border-indigo-500/30 px-6 py-3 rounded-full font-bold">{opt}</div>
                                            ))}
                                        </div>
                                        <div className="mt-8 pt-8 border-t border-white/10">
                                            <p className="text-slate-400 uppercase tracking-widest font-bold mb-4">Projector Chart Toggle</p>
                                            <div className="flex justify-center gap-4">
                                                <button onClick={() => toggleChartType('bar')} className={`px-6 py-3 rounded-xl font-bold transition-all ${chartType === 'bar' ? 'bg-indigo-500 text-white shadow-lg' : 'bg-white/5 text-white/50 hover:bg-white/10 hover:text-white'}`}>Bar Chart</button>
                                                <button onClick={() => toggleChartType('pie')} className={`px-6 py-3 rounded-xl font-bold transition-all ${chartType === 'pie' ? 'bg-indigo-500 text-white shadow-lg' : 'bg-white/5 text-white/50 hover:bg-white/10 hover:text-white'}`}>Pie Chart</button>
                                                <button onClick={() => toggleChartType('dot')} className={`px-6 py-3 rounded-xl font-bold transition-all ${chartType === 'dot' ? 'bg-indigo-500 text-white shadow-lg' : 'bg-white/5 text-white/50 hover:bg-white/10 hover:text-white'}`}>Dot Chart</button>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {activeQuestion.type === 'q_and_a' && (
                                    <div className="bg-slate-900 border border-white/10 p-4 rounded-3xl mt-4 w-full h-auto min-h-[400px] flex flex-col items-center justify-start overflow-y-auto custom-scrollbar relative">
                                        {focusedQA && (
                                            <div className="fixed inset-0 z-[100] bg-slate-950/95 flex flex-col items-center justify-center p-8 backdrop-blur-md">
                                                {responses.filter(r => r.question_id === activeQuestion.id).find(r => r.id === focusedQA) && (
                                                    <div className="bg-slate-800 p-12 rounded-[2rem] shadow-[0_0_100px_rgba(0,0,0,0.8)] max-w-4xl text-center flex flex-col items-center gap-8 border border-white/10 w-[90%]">
                                                        <MessageSquare className="w-20 h-20 text-indigo-400 opacity-50" />
                                                        <p className="text-3xl font-black text-white leading-relaxed">
                                                            &quot;{responses.filter(r => r.question_id === activeQuestion.id).find(r => r.id === focusedQA)?.answer}&quot;
                                                        </p>
                                                        <div className="flex gap-4 mt-6">
                                                            <button 
                                                                onClick={() => createTruthOrLiePoll(activeQuestion.title, responses.filter(r => r.question_id === activeQuestion.id).find(r => r.id === focusedQA)?.answer || '')}
                                                                className="bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-bold py-4 px-8 rounded-xl transition text-xl"
                                                            >
                                                                Start Truth or Lie Poll
                                                            </button>
                                                            <button 
                                                                onClick={() => broadcastFocus(null)}
                                                                className="bg-slate-600 hover:bg-slate-500 text-white font-bold py-4 px-8 rounded-xl transition text-xl"
                                                            >
                                                                Close
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                        {responses.filter(r => r.question_id === activeQuestion.id).length > 0 ? (
                                            <div className="columns-2 gap-4 w-full pt-2">
                                                <AnimatePresence>
                                                    {responses.filter(r => r.question_id === activeQuestion.id).map((r) => (
                                                        <motion.div
                                                            key={r.id}
                                                            initial={{ opacity: 0, scale: 0.8, y: 20 }}
                                                            animate={{ opacity: 1, scale: 1, y: 0 }}
                                                            onClick={() => broadcastFocus(r.id)}
                                                            className={`break-inside-avoid mb-4 bg-slate-800 border p-4 text-left rounded-2xl shadow-md hover:border-indigo-500 cursor-pointer transition ${focusedQA === r.id ? 'border-indigo-400 ring-2 ring-indigo-500' : 'border-slate-700'}`}
                                                        >
                                                            <MessageSquare className="w-5 h-5 text-indigo-400 mb-2 opacity-70" />
                                                            <p className="text-lg font-bold text-white leading-tight">&quot;{r.answer}&quot;</p>
                                                        </motion.div>
                                                    ))}
                                                </AnimatePresence>
                                            </div>
                                        ) : (
                                            <div className="flex-1 flex flex-col items-center justify-center text-white/40 mt-16">
                                                <MessageSquare className="w-16 h-16 mb-4 opacity-30" />
                                                <h2 className="text-xl font-bold">Awaiting Questions</h2>
                                            </div>
                                        )}
                                    </div>
                                )}

                                <div className="mt-auto pt-10 flex gap-4 w-full">
                                    <button
                                        onClick={triggerConfetti}
                                        className="flex-1 py-5 px-6 bg-gradient-to-r from-pink-600 via-fuchsia-600 to-indigo-600 hover:hue-rotate-15 text-white font-black text-xl tracking-widest uppercase rounded-2xl shadow-[0_0_30px_rgba(217,70,239,0.3)] transition-all border-2 border-fuchsia-400/50 transform hover:scale-[1.02] active:scale-95"
                                    >
                                        🎉 Trigger Confetti
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center opacity-40">
                                <LayoutDashboard className="w-40 h-40 mb-8 text-white drop-shadow-2xl" />
                                <h3 className="text-4xl font-black text-white tracking-widest uppercase">Select or create a slide</h3>
                            </div>
                        )}
                    </div>
                </div>
            </main>
        </div>
    )
}
