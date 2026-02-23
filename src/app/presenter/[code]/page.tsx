import PresenterHub from '@/components/PresenterHub'

interface PageProps {
    params: Promise<{ code: string }>
}

export default async function PresenterPage({ params }: PageProps) {
    const resolvedParams = await params
    return <PresenterHub code={resolvedParams.code} />
}
