'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

export async function login(prevState: { error: string } | null, formData: FormData) {
    const password = formData.get('password')
    const callbackUrl = formData.get('callbackUrl') as string || '/presenter/new'
    
    // Fallback if the env variable isn't set, it uses 'pollapp2024' (but we will set it)
    const adminPassword = process.env.ADMIN_PASSWORD || 'pollapp2024'

    if (password === adminPassword) {
        const cookieStore = await cookies()
        cookieStore.set('presenter-auth', 'authenticated', {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 7, // 1 week duration for session persistence
            path: '/',
        })
        
        redirect(callbackUrl)
    }
    
    return { error: 'Invalid password. Please try again.' }
}
