/**
 * The four night scenes behind the use-case cards. We model and render them ourselves (scripts/use-case-art); every light
 * is its own picture, so the page can switch it on: first the lanterns that vote, then the money they release.
 * Gnome eyes are drawn here instead of in the render, because they blink, smile and follow the pointer.
 */
import type { CSSProperties } from 'react'

/** An eye on the scene's 1000-wide frame: centre, then half width and half height. */
type Eye = readonly [x: number, y: number, rx: number, ry: number]

type SceneSpec = {
  width: number
  height: number
  /** A tiny copy of the moonlit picture (WebP, base64), stretched behind the card while the real one loads. */
  blur: string
  /** Lights in the order they come on. */
  lights: readonly string[]
  /** How many lights are on once the money is released. */
  funded: number
  cast: readonly (readonly [Eye, Eye])[]
  robot?: { eyes: readonly [Eye, Eye] }
  /** Where the money shines from, in percent of the frame. */
  glow: readonly [x: number, y: number]
  /** Coins paid out: start, end and the top of the arc, in percent of the frame. */
  coins: readonly { from: readonly [number, number]; to: readonly [number, number]; lift: number }[]
  motes: readonly (readonly [x: number, y: number, size: number, delay: number])[]
  /** Labels over things in the picture that light up by themselves. */
  labels?: readonly { text: string; light: string; at: readonly [number, number] }[]
}

export const SCENES = {
  hackathon: {
    width: 1920,
    height: 868,
    blur: 'UklGRpgAAABXRUJQVlA4IIwAAADwBACdASooABIAPu1urVEppqQjqrgKATAdiUOAAbYy9wI0KNwn1UqKuivmCONPSXAA/uNNWYMZ3ccRGUFHqk4Q3GabZrqqJlJIbTqyXB56pcjMLNqOt0wzzG8u79DIXT3xdtKgXwuJaX94qwlPdr0hHzcAfESI9tQQ7wz7Wdpnf0h57EU3D2aeU4AAAA==',
    lights: ['lamp-1', 'lamp-2', 'fund', 'month-3', 'month-6'],
    funded: 3,
    cast: [
      [[427.2, 276.1, 3.44, 4.53], [452.7, 274.9, 3.38, 4.49]],
      [[516.1, 285.2, 3.75, 4.85], [544, 284.2, 3.69, 4.82]],
      [[598.9, 276.7, 3.64, 4.55], [626, 276.3, 3.62, 4.54]],
    ],
    glow: [71.2, 42],
    labels: [
      { text: 'Month 3', light: 'month-3', at: [85.9, 51] },
      { text: 'Month 6', light: 'month-6', at: [93.6, 46.4] },
    ],
    coins: [
      { from: [70.4, 35], to: [57, 92], lift: 24 },
      { from: [71.6, 35], to: [70.5, 98], lift: 30 },
      { from: [72.6, 35], to: [84, 96], lift: 26 },
    ],
    motes: [[66, 40, 4, 0], [69, 26, 3, 1.3], [72.5, 30, 5, 2.6], [75.5, 38, 3, 0.7], [78, 44, 4, 3.4], [64, 52, 3, 2], [74, 22, 3, 4.1]],
  },
  team: {
    width: 920,
    height: 850,
    blur: 'UklGRoIAAABXRUJQVlA4IHYAAACQBACdASoYABYAPu1oqVAppaOiqA1RMB2JQBdgAr5kK0cF6TbMx6O1+usGMgAA/u6Erstz2z/KpqKO1BeTTr99j6XvhpZ5jFf2TaMUuhLCsl9UXuGp5s3TqgVGeaUG61vvh09VHHNnU4m4I0ZAI9ZuLmmFsAAA',
    lights: ['lamp-1', 'lamp-2', 'fund'],
    funded: 3,
    cast: [
      [[206, 527.3, 8.41, 11.05], [268.2, 522, 8.09, 10.84]],
      [[731.8, 522, 8.23, 10.84], [794, 527.3, 8.56, 11.05]],
      [[475.9, 449, 7.85, 9.64], [534.5, 449, 7.85, 9.64]],
    ],
    glow: [50, 70],
    coins: [
      { from: [49, 59], to: [31, 66], lift: 20 },
      { from: [51, 59], to: [29, 72], lift: 27 },
    ],
    motes: [[39, 62, 5, 0], [35, 48, 4, 1.2], [60, 58, 5, 2.2], [63, 68, 4, 0.6], [41, 74, 4, 3.1], [66, 46, 4, 2.7], [58, 30, 4, 3.8]],
  },
  oss: {
    width: 920,
    height: 850,
    blur: 'UklGRoYAAABXRUJQVlA4IHoAAABQBACdASoYABYAPu1ur1IppiQiqAgBMB2JQBOgAszFOFKIij6IG3KxYNnAAP7uE9y00Ol1iP/L/gWKI2XdSDxrRg0mfPRW9mPvnU4SZpvBoDIIHyWpMt80alVKdQhn2n+naTdZSoP65c/VVJ+WrJG75TKEbT9KpgLAAA==',
    lights: ['lamp-1', 'lamp-2', 'fund'],
    funded: 3,
    cast: [
      [[208.1, 562.4, 7.64, 9.86], [264.7, 558.8, 7.4, 9.7]],
      [[735.3, 558.8, 7.5, 9.7], [791.9, 562.4, 7.76, 9.86]],
    ],
    glow: [50.5, 34],
    coins: [
      { from: [33.4, 47], to: [31, 76], lift: 8 },
      { from: [67.6, 41], to: [66, 76], lift: 9 },
    ],
    motes: [[46, 20, 4, 0], [55, 14, 5, 1.4], [62, 26, 4, 2.4], [38, 36, 5, 0.8], [70, 32, 4, 3.2], [28, 34, 4, 2], [51, 44, 4, 3.9]],
  },
  dao: {
    width: 920,
    height: 850,
    blur: 'UklGRpYAAABXRUJQVlA4IIoAAAAwBQCdASoYABYAPu1urlIppiQiqAgBMB2JQA8ZwEX08qKXX2LcBX6NXZHRvRcT8PZmwAD+6+h6ytcrHcTc0C8cNEMAlfmDhiZjezCQf6RK4czcgYUc2JU5t//IrfmzY5bHXjXcTCDBzuD/UKqvdsIWbyyoiH54IM1/nHD/NSbrN88XpHuD8J2AAAA=',
    lights: ['lamp-1', 'lamp-2', 'fund'],
    funded: 3,
    cast: [
      [[174.4, 567, 7.51, 9.58], [230, 563.2, 7.28, 9.42]],
      [[775.1, 563.2, 7.39, 9.42], [830.8, 567, 7.63, 9.58]],
    ],
    robot: { eyes: [[601, 650.6, 5.4, 8], [637, 651, 5.4, 8]] },
    glow: [50, 52],
    coins: [
      { from: [49, 56], to: [39, 88], lift: 14 },
      { from: [51, 56], to: [52, 92], lift: 20 },
    ],
    motes: [[44, 42, 4, 0], [50, 36, 5, 1.5], [57, 44, 4, 2.6], [40, 54, 4, 0.9], [60, 54, 4, 3.3], [47, 24, 4, 2.1], [54, 18, 3, 3.9]],
  },
} as const satisfies Record<string, SceneSpec>

export type SceneName = keyof typeof SCENES

function Layer({ scene, name, className, on }: { scene: SceneName; name: string; className: string; on?: boolean }) {
  const { width, height } = SCENES[scene]
  const file = `/landing/scenes/${scene}-${name}`
  return (
    <picture className={className} data-light={name} data-on={on || undefined}>
      <source type="image/avif" srcSet={`${file}.avif`} />
      <img src={`${file}.webp`} alt="" width={width} height={height} loading="lazy" decoding="async" draggable={false} />
    </picture>
  )
}

/** A smile is the avatar's happy eye: one short arc where the bead was. */
function smile([x, y, rx, ry]: Eye) {
  const n = (value: number) => Math.round(value * 10) / 10
  return `M${n(x - rx * 1.35)} ${n(y + ry * 0.42)}Q${n(x)} ${n(y - ry * 1.35)} ${n(x + rx * 1.35)} ${n(y + ry * 0.42)}`
}

function Eyes({ eyes, index, robot }: { eyes: readonly [Eye, Eye]; index: number; robot?: boolean }) {
  const [left, right] = eyes
  const reach = left[2]
  return (
    <g
      className={robot ? 'uc-face uc-face-robot' : 'uc-face'}
      data-gaze
      style={{ '--reach': `${(reach * 0.62).toFixed(2)}px`, '--blink': `${(3.7 + ((index * 1.37) % 2.4)).toFixed(2)}s`, '--wait': `${(-index * 1.9).toFixed(1)}s` } as CSSProperties}
    >
      <g className="uc-open">
        {eyes.map(([x, y, rx, ry], side) => (
          <g key={side} className="uc-eye">
            {robot ? (
              <rect x={x - rx} y={y - ry} width={rx * 2} height={ry * 2} rx={rx} />
            ) : (
              <>
                <ellipse cx={x} cy={y} rx={rx} ry={ry} />
                <circle className="uc-glint" cx={x - rx * 0.3} cy={y - ry * 0.36} r={rx * 0.3} />
              </>
            )}
          </g>
        ))}
      </g>
      <path className="uc-smile" d={`${smile(left)}${smile(right)}`} strokeWidth={reach * 0.72} />
    </g>
  )
}

/** One coin on a thrown arc: it drifts sideways at an even pace while it rises and falls. */
function Coin({ from, to, lift, index }: SceneSpec['coins'][number] & { index: number }) {
  return (
    <span
      className="uc-coin"
      style={
        {
          left: `${from[0]}%`,
          top: `${from[1]}%`,
          '--dx': `${to[0] - from[0]}cqw`,
          '--up': `${-lift}cqh`,
          '--down': `${to[1] - from[1]}cqh`,
          '--after': `${index * 130}ms`,
        } as CSSProperties
      }
    >
      <i>
        <b />
      </i>
    </span>
  )
}

export function Scene({ name, lit, payout }: { name: SceneName; lit: number; payout: number }) {
  const scene: SceneSpec = SCENES[name]
  return (
    <div className="uc-scene" aria-hidden>
      <div className="uc-lens" style={{ backgroundImage: `url(data:image/webp;base64,${scene.blur})` }}>
        <Layer scene={name} name="base" className="uc-base" />
        {scene.lights.map((light, index) => (
          <Layer key={light} scene={name} name={light} className="uc-light" on={index < lit} />
        ))}
        <svg className="uc-cast" viewBox={`0 0 1000 ${((1000 * scene.height) / scene.width).toFixed(1)}`} focusable="false">
          {scene.cast.map((eyes, index) => (
            <Eyes key={index} eyes={eyes} index={index + name.length} />
          ))}
          {scene.robot && <Eyes eyes={scene.robot.eyes} index={5} robot />}
        </svg>
        {scene.labels?.map(({ text, light, at }) => (
          <span key={text} className="uc-month" data-label={light} style={{ left: `${at[0]}%`, top: `${at[1]}%` }} data-on={lit > scene.lights.indexOf(light) || undefined}>
            {text}
          </span>
        ))}
        <span className="uc-motes" style={{ '--gx0': `${scene.glow[0]}%`, '--gy0': `${scene.glow[1]}%` } as CSSProperties}>
          {scene.motes.map(([x, y, size, delay], index) => (
            <i key={index} style={{ left: `${x}%`, top: `${y}%`, width: size, height: size, animationDelay: `${-delay}s` }} />
          ))}
        </span>
        {payout > 0 && (
          <span key={payout} className="uc-payout">
            {scene.coins.map((coin, index) => (
              <Coin key={index} {...coin} index={index} />
            ))}
          </span>
        )}
      </div>
      <span className="uc-torch" />
    </div>
  )
}
