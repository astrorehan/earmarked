'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Avatar } from '@/components/avatar'
import { CoinAmount } from '@/components/budget-card'
import { LIVE_PROGRAM_URL } from '@/components/landing/live-program'
import { Icon, Status } from '@/components/ui'
import { formatGnot, percentageOf } from '@/lib/budget'
import {
  buildRelease5Story,
  buildStory,
  formatStoryClock,
  initialStoryStep,
  SPEND_LIMIT_LABELS,
  type StoryData,
  type StoryEdition,
} from '@/lib/story'
import { Release5Stage } from './release5-stage'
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

export function TreasuryStory({
  onTryYourself,
  initialEdition = 'core',
  chapter,
}: {
  onTryYourself: () => void
  initialEdition?: StoryEdition
  chapter?: string | null
}) {
  const [edition, setEdition] = useState<StoryEdition>(initialEdition)
  const [coreStory, setCoreStory] = useState<StoryData | null>(null)
  const release5Story = useMemo(() => buildRelease5Story(), [])
  const start = initialEdition === 'release5'
    ? release5Story.scenes.find((scene) => scene.shortTitle.toLowerCase() === chapter)
    : undefined
  const [stepIndex, setStepIndex] = useState(start?.startStep ?? 0)
  const [playing, setPlaying] = useState(!start)
  const [speed, setSpeed] = useState<1 | 3>(1)
  const [elapsedMs, setElapsedMs] = useState(start?.startMs ?? 0)
  const [fallbackStep] = useState(initialStoryStep)
  // A scene chosen before the core story finished building; it is applied as soon as the story is ready.
  const wantedScene = useRef<number | null>(null)

  useEffect(() => {
    let cancelled = false
    void buildStory().then((built) => {
      if (cancelled) return
      setCoreStory(built)
      if (edition !== 'core') return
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
  }, [edition])

  const isRelease5 = edition === 'release5'
  const activeReady = isRelease5 || coreStory !== null
  const activeSteps = isRelease5 ? release5Story.steps : (coreStory?.steps ?? [fallbackStep])
  const scenes = isRelease5 ? release5Story.scenes : (coreStory?.scenes ?? PLACEHOLDER_SCENES)
  const totalDurationMs = isRelease5 ? release5Story.totalDurationMs : (coreStory?.totalDurationMs ?? 41_200)
  const clampedStepIndex = Math.min(stepIndex, activeSteps.length - 1)
  const isAtEnd = activeReady && clampedStepIndex >= activeSteps.length - 1

  const coreStep = !isRelease5 ? ((coreStory?.steps ?? [fallbackStep])[clampedStepIndex] ?? fallbackStep) : null
  const r5Step = isRelease5 ? release5Story.steps[clampedStepIndex] : null
  const currentSceneIndex = isRelease5 ? r5Step!.sceneIndex : coreStep!.sceneIndex

  // Advance automatically through steps while playing.
  useEffect(() => {
    if (!activeReady || !playing) return
    const step = activeSteps[clampedStepIndex]
    if (!step || clampedStepIndex >= activeSteps.length - 1) return

    const delay = Math.max(350, Math.round(step.durationMs / speed))
    const startWall = Date.now()
    const baseMs = step.startMs

    const tick = window.setInterval(() => {
      const progressed = Math.min(step.durationMs, (Date.now() - startWall) * speed)
      setElapsedMs(baseMs + progressed)
    }, 200)

    const timer = window.setTimeout(() => {
      const next = clampedStepIndex + 1
      const nextStep = activeSteps[next]
      setStepIndex(next)
      setElapsedMs(nextStep.startMs)
      if (next >= activeSteps.length - 1) setPlaying(false)
    }, delay)

    return () => {
      window.clearInterval(tick)
      window.clearTimeout(timer)
    }
  }, [activeReady, activeSteps, playing, clampedStepIndex, speed])

  function switchEdition(next: StoryEdition) {
    if (next === edition) return
    wantedScene.current = null
    setEdition(next)
    setStepIndex(0)
    setElapsedMs(0)
    setPlaying(true)
  }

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

  function stepBy(delta: -1 | 1) {
    if (!activeReady) return
    const next = Math.max(0, Math.min(activeSteps.length - 1, clampedStepIndex + delta))
    setStepIndex(next)
    setElapsedMs(activeSteps[next].startMs)
    if (next >= activeSteps.length - 1) setPlaying(false)
  }

  function jumpToScene(sceneIdx: number) {
    const scene = scenes[sceneIdx]
    if (!scene) return
    if (!isRelease5 && !coreStory) wantedScene.current = sceneIdx
    const targetStep = activeReady ? scene.startStep : 0
    setStepIndex(targetStep)
    setElapsedMs(scene.startMs)
    if (sceneIdx === scenes.length - 1) {
      setPlaying(false)
    }
  }

  const visibleLog = activeSteps.slice(0, clampedStepIndex + 1).reverse()
  const activeRuleBadge = isRelease5 ? r5Step!.ruleBadge : coreStep!.ruleBadge
  const activeRuleNote = isRelease5 ? r5Step!.ruleNote : coreStep!.ruleNote
  const activeRuleWarning = isRelease5
    ? Boolean(r5Step!.refused || r5Step!.kind === 'freeze' || r5Step!.kind === 'veto')
    : Boolean(coreStep!.refused || coreStep!.kind === 'veto')

  return (
    <div className="story-shell">
      <div className="story-main">
        {isRelease5 && r5Step ? (
          <Release5Stage
            step={r5Step}
            playing={playing && !isAtEnd}
            elapsedMs={elapsedMs}
            totalDurationMs={totalDurationMs}
            onTryYourself={onTryYourself}
            onSwitchToCore={() => switchEdition('core')}
          />
        ) : coreStep ? (
          <StoryStage
            step={coreStep}
            playing={playing && !isAtEnd}
            elapsedMs={elapsedMs}
            totalDurationMs={totalDurationMs}
            speed={speed}
            onTryYourself={onTryYourself}
            onWatchRelease5={() => switchEdition('release5')}
          />
        ) : null}

        {/* Plain-English Live Event Log */}
        <section className="story-log-panel" aria-labelledby="story-log-heading">
          <div className="story-log-head">
            <h2 id="story-log-heading">Event log</h2>
            <small>
              {isRelease5
                ? 'Every step runs on the releases 5–6 earmark & escalation rules in your browser.'
                : 'Every step runs on the real fund rules in your browser.'}
            </small>
          </div>
          {/* The log scrolls, so it takes focus: keyboard users can scroll it with the arrow keys. */}
          <ol className="story-log-list" reversed tabIndex={0} aria-labelledby="story-log-heading">
            {visibleLog.map((entry) => {
              const isCurrent = entry.index === clampedStepIndex
              const isBlocked = Boolean(entry.refused || entry.kind === 'veto' || entry.kind === 'freeze')
              return (
                <li
                  key={`${edition}-${entry.index}`}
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
                        <Icon name="shieldAlert" size={13} strokeWidth={2.2} />
                        {entry.kind === 'freeze' ? 'Frozen' : entry.kind === 'veto' ? 'Blocked' : 'Refused'}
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
          {/* Headline Storyline Switcher */}
          <div className="story-edition-switch" role="group" aria-label="Choose storyline">
            <button
              type="button"
              className="story-edition-btn"
              aria-pressed={!isRelease5}
              onClick={() => switchEdition('core')}
            >
              <span>Shared fund</span>
              <small>6 scenes</small>
            </button>
            <button
              type="button"
              className="story-edition-btn"
              data-headline="true"
              aria-pressed={isRelease5}
              onClick={() => switchEdition('release5')}
            >
              <span>Releases 5–6 · Earmarks</span>
              <small>{release5Story.scenes.length} beats · 2 min</small>
            </button>
          </div>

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
              <Icon
                name={playing && !isAtEnd ? 'pause' : 'play'}
                size={15}
                strokeWidth={2.2}
              />
              {isAtEnd ? 'Replay' : playing ? 'Pause' : 'Play'}
            </button>

            <button
              type="button"
              className="story-btn"
              onClick={restart}
              aria-label="Restart story"
            >
              <Icon name="refresh" size={15} strokeWidth={2} />
              Restart
            </button>
          </div>

          <div className="story-step-nav" role="group" aria-label="Step navigation">
            <button
              type="button"
              className="story-step-btn"
              disabled={!activeReady || clampedStepIndex === 0}
              onClick={() => stepBy(-1)}
            >
              ← Previous step
            </button>
            <span className="story-step-counter">
              <span className="sr-only">Step </span>{clampedStepIndex + 1} / {activeSteps.length}
            </span>
            <button
              type="button"
              className="story-step-btn"
              disabled={!activeReady || isAtEnd}
              onClick={() => stepBy(1)}
            >
              Next step →
            </button>
          </div>

          <div className="story-dots-row">
            <span className="label-mono">{isRelease5 ? 'R5–6 beats' : 'Scenes'}</span>
            <div className="story-dots" role="group" aria-label="Jump to scene">
              {scenes.map((scene) => (
                <button
                  key={`${edition}-dot-${scene.index}`}
                  type="button"
                  className="story-dot"
                  aria-label={
                    isRelease5
                      ? `Releases 5–6 beat ${scene.index + 1}: ${scene.title}`
                      : `Scene ${scene.index + 1}: ${scene.title}`
                  }
                  aria-current={currentSceneIndex === scene.index ? 'step' : undefined}
                  data-past={currentSceneIndex > scene.index || undefined}
                  title={`${isRelease5 ? 'Beat' : 'Scene'} ${scene.index + 1}: ${scene.title}`}
                  onClick={() => jumpToScene(scene.index)}
                />
              ))}
            </div>
          </div>

          <ol className="story-chapters" aria-label="Story chapters">
            {!isRelease5 && (
              <li>
                <button
                  type="button"
                  className="story-chapter r5-headline-chapter"
                  onClick={() => switchEdition('release5')}
                >
                  <span className="story-chapter-main">
                    <span className="story-chapter-num r5-chapter-pill">R5–6</span>
                    <span>
                      <strong>Releases 5–6 · Earmarks &amp; escalation</strong>
                      <small className="r5-chapter-sub">
                        Donor earmarks, partial approval, anti-splitting, freeze &amp; AI agent
                      </small>
                    </span>
                  </span>
                  <span className="story-chapter-time">2 min →</span>
                </button>
              </li>
            )}
            {scenes.map((scene) => (
              <li key={`${edition}-chap-${scene.index}`}>
                <button
                  type="button"
                  className="story-chapter"
                  aria-current={currentSceneIndex === scene.index ? 'step' : undefined}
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
            <Status tone={activeRuleWarning ? 'amber' : 'green'}>
              {activeRuleBadge}
            </Status>
          </div>
          <p className="story-rule-note">{activeRuleNote}</p>

          {/* Core Scene 4 Spend Check Bars */}
          {!isRelease5 && coreStep?.spendCheck && (
            <div className="story-limit-bars" aria-label="Spending limit check for 0.20 GNOT">
              {coreStep.spendCheck.limits.map((limit) => {
                const isBinding = limit.key === coreStep.spendCheck?.bindingConstraint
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

          {/* Release 5 Beat 2: General room vs Earmark room breakdown */}
          {isRelease5 && r5Step?.spendCheck && r5Step.spendCheck.bindingConstraint === 'earmarked_elsewhere' && (
            <div className="story-limit-bars" aria-label="General room vs earmark room check for 0.70 GNOT">
              <div className="story-limit-row">
                <div className="story-limit-row-top">
                  <span>Maintenance earmark room</span>
                  <strong>{formatGnot(String(r5Step.spendCheck.earmarkRoom))}</strong>
                </div>
                <div className="story-limit-track" aria-hidden>
                  <span style={{ width: '4%' }} />
                </div>
              </div>
              <div className="story-limit-row" data-binding="true">
                <div className="story-limit-row-top">
                  <span>General room (after 0.10 reserve)</span>
                  <strong>{formatGnot(String(r5Step.spendCheck.generalRoom))} · Blocked</strong>
                </div>
                <div className="story-limit-track" aria-hidden>
                  <span style={{ width: `${percentageOf(String(r5Step.spendCheck.generalRoom), '900000')}%` }} />
                </div>
              </div>
              <div className="story-limit-row">
                <div className="story-limit-row-top">
                  <span>Earmarked for Reimbursements</span>
                  <strong>{formatGnot(String(r5Step.spendCheck.elsewhereEarmarked))} · Locked</strong>
                </div>
                <div className="story-limit-track" aria-hidden>
                  <span style={{ width: `${percentageOf(String(r5Step.spendCheck.elsewhereEarmarked), '900000')}%` }} />
                </div>
              </div>
            </div>
          )}

          {/* Release 5 Beat 3: Earmark-first split & partial approval return */}
          {isRelease5 && r5Step?.split && (
            <div className="story-limit-bars" aria-label="Earmark-first payment split">
              <div className="story-limit-row">
                <div className="story-limit-row-top">
                  <span>From Reimbursements earmark</span>
                  <strong>{formatGnot(String(r5Step.split.fromEarmark))}</strong>
                </div>
                <div className="story-limit-track" aria-hidden>
                  <span style={{ width: `${percentageOf(String(r5Step.split.fromEarmark), '300000')}%` }} />
                </div>
              </div>
              <div className="story-limit-row">
                <div className="story-limit-row-top">
                  <span>From general fund</span>
                  <strong>{formatGnot(String(r5Step.split.fromGeneral))}</strong>
                </div>
                <div className="story-limit-track" aria-hidden>
                  <span style={{ width: '4%' }} />
                </div>
              </div>
              {r5Step.split.released !== undefined && r5Step.split.released > 0n && (
                <div className="story-limit-row">
                  <div className="story-limit-row-top">
                    <span>Returned to earmark</span>
                    <strong>+{formatGnot(String(r5Step.split.released))}</strong>
                  </div>
                  <div className="story-limit-track" aria-hidden>
                    <span style={{ width: `${percentageOf(String(r5Step.split.released), '250000')}%` }} />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Release 5 Beat 4: Anti-splitting exposure meter */}
          {isRelease5 && r5Step?.escalation && (
            <div className="story-limit-bars" aria-label="Anti-splitting period exposure">
              <div className="story-limit-row" data-binding={r5Step.escalation.tier === 3 || undefined}>
                <div className="story-limit-row-top">
                  <span>{r5Step.escalation.recipient}’s period exposure</span>
                  <strong>
                    {formatGnot(String(r5Step.escalation.exposure))} · Tier {r5Step.escalation.tier}
                  </strong>
                </div>
                <div className="story-limit-track" aria-hidden>
                  <span
                    style={{
                      width: `${Math.min(100, percentageOf(String(r5Step.escalation.exposure), '160000'))}%`,
                    }}
                  />
                </div>
              </div>
              <div className="story-limit-row">
                <div className="story-limit-row-top">
                  <span>Standard limit (Tier 2 max)</span>
                  <strong>{formatGnot(String(r5Step.escalation.standardLimit))}</strong>
                </div>
                <div className="story-limit-track" aria-hidden>
                  <span style={{ width: `${percentageOf(String(r5Step.escalation.standardLimit), '160000')}%` }} />
                </div>
              </div>
            </div>
          )}

          {/* Release 5 Beat 6: AI agent item-cap spend check */}
          {isRelease5 && r5Step?.spendCheck && r5Step.spendCheck.bindingConstraint === 'item_cap' && (
            <div className="story-limit-bars" aria-label="AI agent spending check for 0.08 GNOT">
              <div className="story-limit-row" data-binding="true">
                <div className="story-limit-row-top">
                  <span>Item cap (per request)</span>
                  <strong>{formatGnot(String(r5Step.spendCheck.itemRoom))} · Blocked</strong>
                </div>
                <div className="story-limit-track" aria-hidden>
                  <span style={{ width: `${percentageOf(String(r5Step.spendCheck.itemRoom), '150000')}%` }} />
                </div>
              </div>
              <div className="story-limit-row">
                <div className="story-limit-row-top">
                  <span>Period budget left</span>
                  <strong>{formatGnot(String(r5Step.spendCheck.periodRoom))}</strong>
                </div>
                <div className="story-limit-track" aria-hidden>
                  <span style={{ width: `${percentageOf(String(r5Step.spendCheck.periodRoom), '150000')}%` }} />
                </div>
              </div>
              <div className="story-limit-row">
                <div className="story-limit-row-top">
                  <span>AI agent earmark free</span>
                  <strong>{formatGnot(String(r5Step.spendCheck.earmarkRoom))}</strong>
                </div>
                <div className="story-limit-track" aria-hidden>
                  <span style={{ width: `${percentageOf(String(r5Step.spendCheck.earmarkRoom), '150000')}%` }} />
                </div>
              </div>
            </div>
          )}

          {/* Release 5 Beat 6: AI agent guardian veto */}
          {isRelease5 && r5Step?.veto && (
            <div className="story-limit-bars" aria-label="Guardian veto detail">
              <div className="story-limit-row" data-binding="true">
                <div className="story-limit-row-top">
                  <span>Vetoed by {r5Step.veto.guardian}</span>
                  <strong>+{formatGnot(String(r5Step.veto.returnedAmount))} returned</strong>
                </div>
                <p className="r5-veto-quote">&ldquo;{r5Step.veto.reason}&rdquo;</p>
              </div>
            </div>
          )}

          {/* Release 5 Beat 6: Sample decision record hash */}
          {isRelease5 && r5Step?.agent?.evidenceShort && r5Step.kind === 'reserve' && r5Step.agent.payee === 'CloudHost' && (
            <div className="story-limit-bars" aria-label="Sample decision record hash">
              <div className="story-limit-row">
                <div className="story-limit-row-top">
                  <span>{r5Step.agent.evidenceLabel ?? 'Sample decision digest'}</span>
                  <strong className="mono">{r5Step.agent.evidenceShort}</strong>
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="story-card" aria-label="Next steps">
          <div className="story-rule-head">
            <h3>Take the wheel</h3>
          </div>
          <p className="story-rule-note">
            Switch roles in Free play on a separate fund with three teams, or inspect a live fund on Gno.land mainnet.
          </p>
          <div className="story-rail-ctas">
            <button type="button" className="button button-small" onClick={onTryYourself}>
              Try it yourself <Icon name="arrow" size={15} />
            </button>
            <Link href={LIVE_PROGRAM_URL} className="button button-outline button-small">
              See a real fund on Gno.land <Icon name="external" size={15} />
            </Link>
          </div>
        </section>
      </aside>
    </div>
  )
}
