'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { PauseIcon, PlayIcon, RefreshIcon, ShieldAlertIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { Avatar } from '@/components/avatar'
import { CoinAmount } from '@/components/budget-card'
import { Icon, Status } from '@/components/ui'
import { formatGnot, percentageOf } from '@/lib/budget'
import {
  buildStory,
  formatStoryClock,
  initialStoryStep,
  SPEND_LIMIT_LABELS,
  type StoryData,
} from '@/lib/story'
import { StoryStage } from './stage'
import './story.css'

const PLACEHOLDER_SCENES = [
  { index: 0, title: 'Fund opens', shortTitle: 'Fund opens', startStep: 0, startMs: 0 },
  { index: 1, title: 'Hosting bill', shortTitle: 'Hosting bill', startStep: 1, startMs: 4200 },
  { index: 2, title: 'Audit milestone', shortTitle: 'Audit milestone', startStep: 4, startMs: 11400 },
  { index: 3, title: 'Reserve shield', shortTitle: 'Reserve shield', startStep: 9, startMs: 22100 },
  { index: 4, title: 'Outage response', shortTitle: 'Outage response', startStep: 10, startMs: 26900 },
  { index: 5, title: 'Final tally', shortTitle: 'Wrap-up', startStep: 16, startMs: 41200 },
]

export function TreasuryStory({ onTryYourself }: { onTryYourself: () => void }) {
  const [story, setStory] = useState<StoryData | null>(null)
  const [stepIndex, setStepIndex] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState<1 | 3>(1)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [fallbackStep] = useState(initialStoryStep)
  // A scene chosen before the story finished building; it is applied as soon as the story is ready.
  const wantedScene = useRef<number | null>(null)

  useEffect(() => {
    let cancelled = false
    void buildStory().then((built) => {
      if (cancelled) return
      setStory(built)
      const wanted = wantedScene.current
      wantedScene.current = null
      const scene = wanted === null ? undefined : built.scenes[wanted]
      if (scene) {
        setStepIndex(scene.startStep)
        setElapsedMs(scene.startMs)
        if (wanted === built.scenes.length - 1) setPlaying(false)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  const steps = story?.steps ?? [fallbackStep]
  const scenes = story?.scenes ?? PLACEHOLDER_SCENES
  const totalDurationMs = story?.totalDurationMs ?? 41_200
  const currentStep = steps[Math.min(stepIndex, steps.length - 1)] ?? fallbackStep
  const isAtEnd = story !== null && stepIndex >= steps.length - 1

  // Advance automatically through steps while playing.
  useEffect(() => {
    if (!story || !playing) return
    const step = story.steps[stepIndex]
    if (!step || stepIndex >= story.steps.length - 1) return

    const delay = Math.max(350, Math.round(step.durationMs / speed))
    const startWall = Date.now()
    const baseMs = step.startMs

    const tick = window.setInterval(() => {
      const progressed = Math.min(step.durationMs, (Date.now() - startWall) * speed)
      setElapsedMs(baseMs + progressed)
    }, 200)

    const timer = window.setTimeout(() => {
      const next = stepIndex + 1
      const nextStep = story.steps[next]
      setStepIndex(next)
      setElapsedMs(nextStep.startMs)
      if (next >= story.steps.length - 1) setPlaying(false)
    }, delay)

    return () => {
      window.clearInterval(tick)
      window.clearTimeout(timer)
    }
  }, [story, playing, stepIndex, speed])

  function togglePlay() {
    if (isAtEnd) {
      setStepIndex(0)
      setElapsedMs(0)
      setPlaying(true)
      return
    }
    setPlaying((value) => !value)
  }

  function restart() {
    setStepIndex(0)
    setElapsedMs(0)
    setPlaying(true)
  }

  function jumpToScene(sceneIdx: number) {
    const scene = scenes[sceneIdx]
    if (!scene) return
    if (!story) wantedScene.current = sceneIdx
    const targetStep = story ? scene.startStep : 0
    setStepIndex(targetStep)
    setElapsedMs(scene.startMs)
    if (sceneIdx === scenes.length - 1) {
      setPlaying(false)
    }
  }

  const visibleLog = steps.slice(0, Math.min(stepIndex + 1, steps.length)).reverse()

  return (
    <div className="story-shell">
      <div className="story-main">
        <StoryStage
          step={currentStep}
          playing={playing && !isAtEnd}
          elapsedMs={elapsedMs}
          totalDurationMs={totalDurationMs}
          speed={speed}
          onTryYourself={onTryYourself}
        />

        {/* Plain-English Live Event Log */}
        <section className="story-log-panel" aria-labelledby="story-log-heading">
          <div className="story-log-head">
            <h2 id="story-log-heading">Event log</h2>
            <small>Every step runs on the real fund rules in your browser.</small>
          </div>
          <ol className="story-log-list" reversed>
            {visibleLog.map((entry) => {
              const isCurrent = entry.index === currentStep.index
              const isBlocked = Boolean(entry.refused || entry.kind === 'veto')
              return (
                <li
                  key={entry.index}
                  className="story-log-item"
                  data-current={isCurrent || undefined}
                  data-blocked={isBlocked || undefined}
                >
                  <Avatar address={entry.actorName} size={28} label={entry.actorName} />
                  <div className="story-log-body">
                    <strong>{entry.logTitle}</strong>
                    <p>{entry.logDetail}</p>
                  </div>
                  <div className="story-log-meta">
                    <span className="story-log-time">{formatStoryClock(entry.startMs)}</span>
                    {isBlocked ? (
                      <Status tone="amber">
                        <HugeiconsIcon icon={ShieldAlertIcon} size={13} strokeWidth={2.2} aria-hidden />
                        {entry.kind === 'veto' ? 'Blocked' : 'Refused'}
                      </Status>
                    ) : entry.amount !== undefined ? (
                      <CoinAmount value={String(entry.amount)} />
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      </div>

      {/* Right Control & Guardrail Rail */}
      <aside className="story-rail" aria-label="Story controls">
        <section className="story-card" aria-label="Playback controls">
          <div className="story-controls-row">
            <div className="story-speed" role="group" aria-label="Playback speed">
              <button
                type="button"
                className="story-speed-btn"
                aria-pressed={speed === 1}
                onClick={() => setSpeed(1)}
              >
                1×
              </button>
              <button
                type="button"
                className="story-speed-btn"
                aria-pressed={speed === 3}
                onClick={() => setSpeed(3)}
              >
                3×
              </button>
            </div>

            <button
              type="button"
              className="story-btn story-btn-primary"
              onClick={togglePlay}
              aria-label={isAtEnd ? 'Replay story' : playing ? 'Pause story' : 'Play story'}
            >
              <HugeiconsIcon
                icon={playing && !isAtEnd ? PauseIcon : PlayIcon}
                size={15}
                strokeWidth={2.2}
                aria-hidden
              />
              {isAtEnd ? 'Replay' : playing ? 'Pause' : 'Play'}
            </button>

            <button
              type="button"
              className="story-btn"
              onClick={restart}
              aria-label="Restart story"
            >
              <HugeiconsIcon icon={RefreshIcon} size={15} strokeWidth={2} aria-hidden />
              Restart
            </button>
          </div>

          <div className="story-dots-row">
            <span className="label-mono">Scenes</span>
            <div className="story-dots" role="group" aria-label="Jump to scene">
              {scenes.map((scene) => (
                <button
                  key={scene.index}
                  type="button"
                  className="story-dot"
                  aria-label={`Scene ${scene.index + 1}: ${scene.title}`}
                  aria-current={currentStep.sceneIndex === scene.index ? 'step' : undefined}
                  data-past={currentStep.sceneIndex > scene.index || undefined}
                  title={`Scene ${scene.index + 1}: ${scene.title}`}
                  onClick={() => jumpToScene(scene.index)}
                />
              ))}
            </div>
          </div>

          <ol className="story-chapters" aria-label="Story chapters">
            {scenes.map((scene) => (
              <li key={scene.index}>
                <button
                  type="button"
                  className="story-chapter"
                  aria-current={currentStep.sceneIndex === scene.index ? 'step' : undefined}
                  onClick={() => jumpToScene(scene.index)}
                >
                  <span className="story-chapter-main">
                    <span className="story-chapter-num">{scene.index + 1}</span>
                    <span>{scene.title}</span>
                  </span>
                  <span className="story-chapter-time">{formatStoryClock(scene.startMs)}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>

        <section className="story-card" aria-label="Rule in focus">
          <div className="story-rule-head">
            <h3>Rule in focus</h3>
            <Status tone={currentStep.refused || currentStep.kind === 'veto' ? 'amber' : 'green'}>
              {currentStep.ruleBadge}
            </Status>
          </div>
          <p className="story-rule-note">{currentStep.ruleNote}</p>

          {currentStep.spendCheck && (
            <div className="story-limit-bars" aria-label="Spending limit check for 0.20 GNOT">
              {currentStep.spendCheck.limits.map((limit) => {
                const isBinding = limit.key === currentStep.spendCheck?.bindingConstraint
                const pct = percentageOf(String(limit.room), '300000')
                return (
                  <div
                    key={limit.key}
                    className="story-limit-row"
                    data-binding={isBinding || undefined}
                  >
                    <div className="story-limit-row-top">
                      <span>{SPEND_LIMIT_LABELS[limit.key]}</span>
                      <strong>
                        {formatGnot(String(limit.room))}
                        {isBinding ? ' · Blocked' : ''}
                      </strong>
                    </div>
                    <div className="story-limit-track" aria-hidden>
                      <span style={{ width: `${Math.max(6, pct)}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className="story-card" aria-label="Next steps">
          <div className="story-rule-head">
            <h3>Take the wheel</h3>
          </div>
          <p className="story-rule-note">
            Switch roles to test your own rules in Free play, or inspect a live fund on Onyx.
          </p>
          <div className="story-rail-ctas">
            <button type="button" className="button button-small" onClick={onTryYourself}>
              Try it yourself <Icon name="arrow" size={15} />
            </button>
            <Link href="/treasury" className="button button-outline button-small">
              See a real fund on Onyx <Icon name="external" size={15} />
            </Link>
          </div>
        </section>
      </aside>
    </div>
  )
}
