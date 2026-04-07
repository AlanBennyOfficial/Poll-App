'use client'

import { useActionState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { login } from '@/app/auth-actions'
import { Lock, ArrowRight } from 'lucide-react'

function LoginForm() {
    const searchParams = useSearchParams()
    const callbackUrl = searchParams.get('callbackUrl') || '/presenter/new'
    
    const [state, action, isPending] = useActionState(login, null)

    return (
        <form action={action} className="space-y-6">
            <input type="hidden" name="callbackUrl" value={callbackUrl} />
            
            <div>
                <label htmlFor="password" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Administrator Password
                </label>
                <input
                    type="password"
                    id="password"
                    name="password"
                    required
                    className="mt-1 block w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/50 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                    placeholder="Enter password..."
                />
            </div>
            
            {state?.error && (
                <div className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 p-3 rounded-lg border border-red-100 dark:border-red-900/50">
                    {state.error}
                </div>
            )}
            
            <button
                type="submit"
                disabled={isPending}
                className="w-full flex items-center justify-center py-3 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed group"
            >
                {isPending ? (
                    <span className="flex items-center">
                        <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span>
                        Authenticating...
                    </span>
                ) : (
                    <span className="flex items-center">
                        Sign In
                        <ArrowRight className="w-4 h-4 ml-2 group-hover:translate-x-1 transition-transform" />
                    </span>
                )}
            </button>
        </form>
    )
}

export default function LoginPage() {
    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-900 p-4">
            <div className="max-w-md w-full p-8 bg-white dark:bg-gray-800 rounded-2xl shadow-xl border border-gray-100 dark:border-gray-700">
                <div className="flex flex-col items-center mb-8">
                    <div className="w-14 h-14 bg-blue-100 dark:bg-blue-900/40 rounded-full flex items-center justify-center mb-4">
                        <Lock className="w-7 h-7 text-blue-600 dark:text-blue-400" />
                    </div>
                    <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Presenter Access</h2>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 text-center">
                        You need administrative privileges to view or edit the presentation hub and slides.
                    </p>
                </div>
                
                <Suspense fallback={<div className="h-[200px] flex items-center justify-center"><span className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></span></div>}>
                    <LoginForm />
                </Suspense>
            </div>
        </div>
    )
}
