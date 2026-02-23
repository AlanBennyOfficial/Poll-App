'use client'

import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { LayoutDashboard, MonitorPlay } from 'lucide-react'

export default function PresenterHub({ code }: { code: string }) {
    const router = useRouter()

    return (
        <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-8 relative overflow-hidden text-white">
            <div className="absolute inset-0 bg-gradient-to-br from-indigo-900/30 via-purple-900/20 to-black z-0" />

            <motion.div
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                className="z-10 w-full max-w-4xl pt-10"
            >
                <h1 className="text-6xl font-black text-center mb-16 tracking-tight drop-shadow-md">Presenter Hub</h1>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full">
                    {/* Dashboard Option */}
                    <button
                        onClick={() => router.push(`/presenter/${code}/dashboard`)}
                        className="group bg-slate-800/50 hover:bg-indigo-600/20 border-2 border-slate-700 hover:border-indigo-400 p-12 rounded-[2rem] transition-all flex flex-col items-center justify-center gap-6 shadow-2xl backdrop-blur-md"
                    >
                        <LayoutDashboard className="w-32 h-32 text-indigo-400 group-hover:scale-110 transition-transform duration-500" />
                        <h2 className="text-4xl font-black text-white">Create Mode</h2>
                        <p className="text-slate-400 font-medium text-center text-lg">Prepare questions, manage presentation sequence, and view controls privately.</p>
                    </button>

                    {/* Projector Option */}
                    <button
                        onClick={() => router.push(`/presenter/${code}/projector`)}
                        className="group bg-slate-800/50 hover:bg-emerald-600/20 border-2 border-slate-700 hover:border-emerald-400 p-12 rounded-[2rem] transition-all flex flex-col items-center justify-center gap-6 shadow-2xl backdrop-blur-md"
                    >
                        <MonitorPlay className="w-32 h-32 text-emerald-400 group-hover:scale-110 transition-transform duration-500" />
                        <h2 className="text-4xl font-black text-white">Projector Mode</h2>
                        <p className="text-slate-400 font-medium text-center text-lg">Display the big-screen visualizations for your live audience.</p>
                    </button>
                </div>
            </motion.div>
        </div>
    )
}
