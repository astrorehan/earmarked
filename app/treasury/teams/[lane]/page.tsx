import { TeamPage } from '@/components/treasury/pages/teams'

export default async function Page({ params }: PageProps<'/treasury/teams/[lane]'>) {
  const { lane } = await params
  return <TeamPage lane={decodeURIComponent(lane)} />
}
