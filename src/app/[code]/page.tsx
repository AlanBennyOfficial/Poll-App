import AudienceView from '@/components/AudienceView'

interface PageProps {
    params: Promise<{ code: string }>
}

export default async function AudiencePage({ params }: PageProps) {
    const resolvedParams = await params
    return <AudienceView code={resolvedParams.code} />
}
