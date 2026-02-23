import PresenterView from '@/components/PresenterView'

interface PageProps {
    params: Promise<{ code: string }>
}

export default async function PresenterPage({ params }: PageProps) {
    const resolvedParams = await params
    return <PresenterView code={resolvedParams.code} />
}
