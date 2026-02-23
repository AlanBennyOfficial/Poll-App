import ProjectorView from '@/components/ProjectorView'

interface PageProps {
    params: Promise<{ code: string }>
}

export default async function PresenterProjectorPage({ params }: PageProps) {
    const resolvedParams = await params
    return <ProjectorView code={resolvedParams.code} />
}
