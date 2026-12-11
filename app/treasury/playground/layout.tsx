import { TreasuryWorkspace } from '@/components/treasury/workspace'
import '@/components/treasury/styles'

export const dynamic = 'force-static'

export default function PlaygroundLayout({ children }: LayoutProps<'/treasury/playground'>) {
  return <TreasuryWorkspace>{children}</TreasuryWorkspace>
}
