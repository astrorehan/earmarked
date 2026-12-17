'use client'

// "Who it's for": four small night scenes. Light is the money. Every lantern is one approval, and the prize, the jar, the
// tree or the hall only lights up once that template's rule is met. The cards take turns replaying it.
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import type { SetupTemplateId } from '@/lib/setup-plan'
import { Ambient } from './ambient'
import { FUND_7_URL } from './live-program'
import { ArrowWire, BranchWire, HallWire, JarWire, LanternPip, SignatureWire, TrophyWire } from './use-case-icons'
import { Scene, SCENES, type SceneName } from './use-case-scene'
import './use-cases.css'

type UseCase = {
  scene: SceneName
  templateId: SetupTemplateId
  icon: ReactNode
  audience: string
  question: string
  body: string
  cta: string
  /** The card's light, and the dark ground its picture fades into. */
  glow: string
  ground: string
  /** People who can vote, drawn as lanterns. */
  votes: number
  /** One line for each number of lights that are on, from none to all. */
  story: readonly string[]
  proof?: { label: string; href: string }
}

const USE_CASES: readonly UseCase[] = [
  {
    scene: 'hackathon',
    templateId: 'hackathon-prize-pool',
    icon: <TrophyWire />,
    audience: 'Hackathon organizers',
    question: 'Running a hackathon?',
    body: 'Judges release each award. Month\u00a03 and month\u00a06 payouts wait for their next review.',
    cta: 'Start from the hackathon template',
    glow: '#ffc56b',
    ground: '#0b1a17',
    votes: 3,
    story: [
      'An award waits for the judges',
      'One judge approves',
      'Two of three approve',
      'Award released',
      'Month 3 reviewed and paid',
      'Month 6 reviewed and paid',
    ],
    proof: { label: 'Testnet Fund #7 was set up from this template in one signature.', href: FUND_7_URL },
  },
  {
    scene: 'team',
    templateId: 'hackathon-team',
    icon: <JarWire />,
    audience: 'Hackathon teams',
    question: 'Building as a team?',
    body: "One team fund instead of one teammate's wallet. A second teammate approves every payback.",
    cta: 'Start a team fund',
    glow: '#72e0ad',
    ground: '#0a1a17',
    votes: 2,
    story: ['Someone fronted a cost', 'The receipt is filed', 'A second teammate approves', 'Paid back'],
  },
  {
    scene: 'oss',
    templateId: 'oss-project-budget',
    icon: <BranchWire />,
    audience: 'Open-source maintainers',
    question: 'Maintaining open source?',
    body: 'Two of three maintainers approve each milestone. Stipends are approved once, then paid every period.',
    cta: 'Start an open-source budget',
    glow: '#b59cff',
    ground: '#0b171b',
    votes: 3,
    story: ['A milestone is ready', 'One maintainer approves', 'Two of three approve', 'Milestone paid'],
  },
  {
    scene: 'dao',
    templateId: 'gno-grant-program',
    icon: <HallWire />,
    audience: 'DAOs and grant programs',
    question: 'Running a DAO or a grant program?',
    body: 'Fund it from the GovDAO treasury. A committee approves each grant. Add an AI agent and it stays inside its own cap.',
    cta: 'Start a grant program',
    glow: '#8fd0ff',
    ground: '#0a181c',
    votes: 3,
    story: ['A grant waits for the committee', 'One reviewer approves', 'Two of three approve', 'Grant released'],
  },
]

const ALL_ON = USE_CASES.map((item) => SCENES[item.scene].lights.length)
/** When each light comes on, in milliseconds after a show starts. */
const BEATS = [520, 1380, 2260, 4300, 5600] as const
/** Quiet time between one card's show and the next card's. */
const REST_MS = 4200

/** Resolves once every picture in the card can be painted, or has failed. */
function picturesReady(card: HTMLElement) {
  const decoded = (image: HTMLImageElement) => image.decode().catch(() => undefined)
  return Promise.all(
    [...card.querySelectorAll('img')].map((image) =>
      image.complete
        ? decoded(image)
        : new Promise((done) => {
            image.addEventListener('load', () => done(decoded(image)), { once: true })
            image.addEventListener('error', done, { once: true })
          }),
    ),
  )
}

/**
 * Runs the light shows. The server renders every light on. Once the script runs, cards that are still out of sight go dark
 * and light up the first time they are seen; after that the visible cards take turns. Reduced motion keeps them all lit.
 */
function useLightShows(cards: { current: (HTMLElement | null)[] }) {
  const [lit, setLit] = useState<readonly number[]>(ALL_ON)
  const [payouts, setPayouts] = useState<readonly number[]>(() => ALL_ON.map(() => 0))

  const pay = useCallback((card: number) => setPayouts((now) => now.map((count, index) => (index === card ? count + 1 : count))), [])

  // Faces are drawn over the pictures, so they wait for them.
  useEffect(() => {
    for (const element of cards.current) {
      if (!element) continue
      element.setAttribute('data-loading', '')
      void picturesReady(element).then(() => element.removeAttribute('data-loading'))
    }
  }, [cards])

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timers = new Set<number>()
    const seen = new Set<number>()
    const ready = new Set<number>()
    const visible = new Set<number>()
    let stopped = false
    let last = -1
    let queueEnd = 0
    let turn = 0

    const set = (card: number, count: number) => setLit((now) => (now[card] === count ? now : now.map((value, index) => (index === card ? count : value))))
    const later = (ms: number, run: () => void) => {
      const id = window.setTimeout(() => {
        timers.delete(id)
        run()
      }, ms)
      timers.add(id)
      return id
    }
    const play = (card: number, delay = 0) => {
      const { lights, funded } = SCENES[USE_CASES[card].scene]
      later(delay, () => set(card, 0))
      lights.forEach((_, index) =>
        later(delay + BEATS[index], () => {
          set(card, index + 1)
          if (index + 1 === funded) pay(card)
        }),
      )
      last = card
      const end = delay + BEATS[lights.length - 1]
      window.clearTimeout(turn)
      timers.delete(turn)
      turn = later(end + REST_MS, next)
    }
    const busy = (card: number) => cards.current[card]?.matches(':hover, :focus-within') ?? true
    const next = () => {
      const order = USE_CASES.map((_, index) => (last + 1 + index) % USE_CASES.length)
      const card = order.find((index) => visible.has(index) && ready.has(index) && !busy(index))
      if (card === undefined || document.hidden) turn = later(REST_MS, next)
      else play(card)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const card = cards.current.indexOf(entry.target as HTMLElement)
          entry.target.toggleAttribute('data-asleep', !entry.isIntersecting)
          if (entry.intersectionRatio >= 0.35) {
            visible.add(card)
            if (!seen.has(card)) {
              seen.add(card)
              set(card, 0)
              void picturesReady(entry.target as HTMLElement).then(() => {
                if (stopped) return
                ready.add(card)
                // Cards that arrive together light up one after another.
                const now = performance.now()
                const delay = Math.max(0, queueEnd - now)
                queueEnd = now + delay + 650
                play(card, delay)
              })
            }
          } else {
            visible.delete(card)
            if (!entry.isIntersecting && !seen.has(card)) set(card, 0)
          }
        }
      },
      { threshold: [0, 0.35] },
    )
    for (const element of cards.current) if (element) observer.observe(element)
    return () => {
      stopped = true
      observer.disconnect()
      for (const id of timers) window.clearTimeout(id)
    }
  }, [cards, pay])

  return { lit, payouts, pay }
}

/** Every pair of eyes in the section looks at the pointer while it is nearby. */
function useGaze(section: { current: HTMLElement | null }) {
  useEffect(() => {
    const root = section.current
    if (!root || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const faces = [...root.querySelectorAll<SVGGElement>('[data-gaze]')]
    let frame = 0
    let x = 0
    let y = 0
    const look = () => {
      frame = 0
      for (const face of faces) {
        const box = face.getBoundingClientRect()
        const dx = x - (box.left + box.width / 2)
        const dy = y - (box.top + box.height / 2)
        const far = Math.hypot(dx, dy) || 1
        const pull = Math.min(1, far / 140)
        face.style.setProperty('--look-x', ((dx / far) * pull).toFixed(3))
        face.style.setProperty('--look-y', ((dy / far) * pull).toFixed(3))
      }
    }
    const onMove = (event: globalThis.PointerEvent) => {
      x = event.clientX
      y = event.clientY
      if (!frame) frame = requestAnimationFrame(look)
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) window.addEventListener('pointermove', onMove, { passive: true })
      else window.removeEventListener('pointermove', onMove)
    })
    observer.observe(root)
    return () => {
      observer.disconnect()
      window.removeEventListener('pointermove', onMove)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [section])
}

/** Where the pointer is on a card, for the torch and the shift of the picture behind the glass. */
function trackPointer(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== 'mouse') return
  const box = event.currentTarget.getBoundingClientRect()
  const x = (event.clientX - box.left) / box.width
  const y = (event.clientY - box.top) / box.height
  event.currentTarget.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
  event.currentTarget.style.setProperty('--my', `${(y * 100).toFixed(1)}%`)
  event.currentTarget.style.setProperty('--tilt-x', (0.5 - x).toFixed(3))
  event.currentTarget.style.setProperty('--tilt-y', (0.5 - y).toFixed(3))
}

export function UseCasesSection() {
  const section = useRef<HTMLElement>(null)
  const cards = useRef<(HTMLElement | null)[]>([])
  const { lit, payouts, pay } = useLightShows(cards)
  useGaze(section)

  return (
    <section
      ref={section}
      id="use-cases"
      className="wrap landing-section use-cases-section ambient-host below-fold"
      aria-labelledby="use-cases-title"
    >
      <Ambient place="use-cases" />
      <div className="section-heading use-cases-head">
        <p className="label-mono">/ Who it&apos;s for</p>
        <h2 id="use-cases-title" className="text-title">
          Money more than one person puts in.
        </h2>
        <p className="use-cases-lead">Pick your situation. Each one opens a template you can change before you sign once.</p>
      </div>

      <div className="use-cases-grid">
        {USE_CASES.map((item, index) => {
          const { funded } = SCENES[item.scene]
          const on = lit[index]
          const released = on >= funded
          return (
            <article
              key={item.templateId}
              ref={(element) => {
                cards.current[index] = element
              }}
              className="use-case-card"
              data-scene={item.scene}
              data-released={released || undefined}
              style={{ '--uc-glow': item.glow, '--uc-ground': item.ground } as CSSProperties}
              onPointerMove={trackPointer}
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse' && released) pay(index)
              }}
              onClick={() => {
                if (released) pay(index)
              }}
            >
              <div className="uc-frame dark-surface">
                <Scene name={item.scene} lit={on} payout={payouts[index]} />
                <p className="label-mono uc-audience">
                  {item.icon}
                  {item.audience}
                </p>
                <div className="uc-copy">
                  <p className="uc-story" aria-hidden>
                    <span className="uc-pips">
                      {Array.from({ length: item.votes }, (_, vote) => (
                        <LanternPip key={vote} on={vote < Math.min(on, 2)} />
                      ))}
                    </span>
                    <span key={on} className="uc-line">
                      {item.story[on]}
                    </span>
                  </p>
                  <h3 className="use-case-title">{item.question}</h3>
                  <p className="use-case-body">{item.body}</p>
                  <div className="use-case-footer">
                    <Link href={`/treasury?setup=${item.templateId}`} className="button button-pill pill-fx use-case-cta">
                      {item.cta} <ArrowWire />
                    </Link>
                    {item.proof && (
                      <Link href={item.proof.href} className="use-case-proof">
                        <SignatureWire />
                        <span>{item.proof.label}</span>
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
