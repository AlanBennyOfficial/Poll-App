import DashboardView from '@/components/DashboardView'

interface PageProps {
    params: Promise<{ code: string }>
}

export default async function PresenterDashboardPage({ params }: PageProps) {
    const resolvedParams = await params
    return <DashboardView code={resolvedParams.code} />
}
