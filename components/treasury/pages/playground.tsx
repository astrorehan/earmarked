'use client'

import { useState, type KeyboardEvent } from 'react'
import { useSearchParams } from 'next/navigation'
import { PlayIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { Icon } from '@/components/ui'
import { WorkspacePage } from '@/components/workspace/shell'
import { Sandbox } from '../sandbox'
import { TreasuryStory } from '../story/treasury-story'
import { type StoryEdition } from '@/lib/story'
import '../story/story.css'

type PlaygroundTab = 'story' | 'sandbox'

export function PlaygroundPage() {
  const params = useSearchParams()
  const initialTab: PlaygroundTab =
    params.get('mode') === 'sandbox' || params.get('tab') === 'free-play' ? 'sandbox' : 'story'
  const storyParam = params.get('story')
  const initialEdition: StoryEdition =
    storyParam === 'release5' || storyParam === 'earmarks' || storyParam === 'r5' ? 'release5' : 'core'
  const [tab, setTab] = useState<PlaygroundTab>(initialTab)

  function openFreePlay() {
    setTab('sandbox')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const next: PlaygroundTab | undefined = event.key === 'ArrowRight' || event.key === 'ArrowLeft'
      ? (tab === 'story' ? 'sandbox' : 'story')
      : event.key === 'Home' ? 'story' : event.key === 'End' ? 'sandbox' : undefined
    if (!next) return
    event.preventDefault()
    setTab(next)
    document.getElementById(next === 'story' ? 'tab-story' : 'tab-sandbox')?.focus()
  }

  return (
    <WorkspacePage
      eyebrow="Demo · Runs in your browser"
      title={tab === 'story' ? 'Watch a treasury run' : 'Free play'}
      description={
        tab === 'story'
          ? 'Watch a shared fund run through donor earmarks, partial approvals, anti-splitting escalation, team freezes, emergency reserves and an AI agent with hard limits. No wallet needed, and nothing is sent to Onyx.'
          : 'Switch between team roles to file requests, verify receipt fingerprints, approve, block, or collect payouts. Everything runs locally in your browser with no wallet needed.'
      }
      actions={
        <div className="playground-tabs" role="tablist" aria-label="Demo mode">
          <button
            type="button"
            role="tab"
            id="tab-story"
            aria-selected={tab === 'story'}
            aria-controls="panel-story"
            tabIndex={tab === 'story' ? 0 : -1}
            className="playground-tab"
            onClick={() => setTab('story')}
            onKeyDown={onTabKeyDown}
          >
            <HugeiconsIcon icon={PlayIcon} size={15} strokeWidth={2.2} aria-hidden />
            Watch a treasury run
          </button>
          <button
            type="button"
            role="tab"
            id="tab-sandbox"
            aria-selected={tab === 'sandbox'}
            aria-controls="panel-sandbox"
            tabIndex={tab === 'sandbox' ? 0 : -1}
            className="playground-tab"
            onClick={() => setTab('sandbox')}
            onKeyDown={onTabKeyDown}
          >
            <Icon name="flask" size={15} />
            Free play
          </button>
        </div>
      }
    >
      {tab === 'story' ? (
        <div role="tabpanel" id="panel-story" aria-labelledby="tab-story">
          <TreasuryStory initialEdition={initialEdition} onTryYourself={openFreePlay} />
        </div>
      ) : (
        <div role="tabpanel" id="panel-sandbox" aria-labelledby="tab-sandbox">
          <Sandbox intro={false} />
        </div>
      )}
    </WorkspacePage>
  )
}
