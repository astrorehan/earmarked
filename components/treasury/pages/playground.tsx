'use client'

import type { KeyboardEvent } from 'react'
import { usePageQuery } from '@/components/page-query'
import { Icon } from '@/components/ui'
import { WorkspacePage } from '@/components/workspace/shell'
import { Sandbox } from '../sandbox'
import { GuidedDemo } from '../story/guided-demo'
import { TreasuryStory } from '../story/treasury-story'
import '../story/story.css'

const modes = [
  {
    id: 'guided', name: 'Guided demo', icon: 'book', title: 'Run a community fund',
    description: 'Follow a sample donation. No wallet needed.',
  },
  {
    id: 'story', name: 'Advanced', icon: 'play', title: 'Advanced walkthrough',
    description: 'Watch simulated approvals, spending limits and refunds. Pause or jump to any chapter.',
  },
  {
    id: 'sandbox', name: 'Free play', icon: 'flask', title: 'Free play',
    description: 'Practice on a separate 1.00 GNOT fund. Switch roles to request, approve, block or collect a payment.',
  },
] as const

type PlaygroundTab = typeof modes[number]['id']

export function PlaygroundPage() {
  const params = usePageQuery()
  const story = params.get('story')
  const earmarks = story === 'release5' || story === 'earmarks' || story === 'r5'
  const tab: PlaygroundTab = params.get('mode') === 'sandbox' || params.get('tab') === 'free-play'
    ? 'sandbox' : earmarks || story === 'core' ? 'story' : 'guided'
  const current = modes.findIndex((mode) => mode.id === tab)
  const chapter = params.get('chapter')

  function switchMode(next: PlaygroundTab, topic?: string) {
    if (next === tab) return
    const url = new URL(window.location.href)
    for (const key of ['mode', 'tab', 'story', 'chapter']) url.searchParams.delete(key)
    if (next === 'sandbox') url.searchParams.set('mode', 'sandbox')
    if (next === 'story') url.searchParams.set('story', 'release5')
    if (topic) url.searchParams.set('chapter', topic)
    window.history.replaceState(null, '', url)
    document.getElementById(`tab-${next}`)?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const count = modes.length
    const next = event.key === 'ArrowRight' ? (current + 1) % count
      : event.key === 'ArrowLeft' ? (current + count - 1) % count
      : event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : undefined
    if (next === undefined) return
    event.preventDefault()
    switchMode(modes[next].id)
  }

  return (
    <WorkspacePage
      title={modes[current].title}
      description={modes[current].description}
      actions={
        <div className="playground-tabs" role="tablist" aria-label="Demo mode">
          {modes.map(({ id, name, icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              className="playground-tab"
              onClick={() => switchMode(id)}
              onKeyDown={onTabKeyDown}
            >
              <Icon name={icon} size={16} />
              {name}
            </button>
          ))}
        </div>
      }
    >
      <div role="tabpanel" id="panel-guided" aria-labelledby="tab-guided" hidden={tab !== 'guided'}>
        <GuidedDemo onExplore={(topic) => switchMode('story', topic)} />
      </div>
      <div role="tabpanel" id="panel-story" aria-labelledby="tab-story" hidden={tab !== 'story'}>
        {tab === 'story' && (
          <TreasuryStory
            key={`${story}-${chapter}`}
            initialEdition={earmarks ? 'release5' : 'core'}
            chapter={chapter}
            onTryYourself={() => switchMode('sandbox')}
          />
        )}
      </div>
      <div role="tabpanel" id="panel-sandbox" aria-labelledby="tab-sandbox" hidden={tab !== 'sandbox'}>
        {tab === 'sandbox' && <Sandbox intro={false} />}
      </div>
    </WorkspacePage>
  )
}
