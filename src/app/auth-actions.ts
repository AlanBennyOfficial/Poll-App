'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

export async function login(prevState: { error: string } | null, formData: FormData) {
    const password = formData.get('password')
    const callbackUrl = formData.get('callbackUrl') as string || '/presenter/new'
    
    const adminPassword = process.env.ADMIN_PASSWORD
    if (!adminPassword) {
        return { error: 'Server configuration error. ADMIN_PASSWORD is not set.' }
    }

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

export async function verifyPresenterPassword(password: string): Promise<{ success: boolean; error?: string }> {
    const adminPassword = process.env.ADMIN_PASSWORD
    if (!adminPassword) {
        return { success: false, error: 'Server configuration error. ADMIN_PASSWORD is not set.' }
    }

    if (password === adminPassword) {
        const cookieStore = await cookies()
        cookieStore.set('presenter-auth', 'authenticated', {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 7, // 1 week
            path: '/',
        })
        return { success: true }
    }

    return { success: false, error: 'Invalid password. Please try again.' }
}
