import type { CSSProperties } from 'react'

export function BlurInWords({
  lines,
  stagger = 0.08,
  className,
}: {
  lines: string[]
  stagger?: number
  className?: string
}) {
  const fullText = lines.join(' ')
  let wordIndex = 0

  return (
    <h1 className={className} aria-label={fullText}>
      {lines.map((line, lineIdx) => {
        const words = line.split(' ')
        return (
          <span key={lineIdx} className="blur-line" aria-hidden>
            {words.map((word, idx) => {
              const delay = wordIndex * stagger
              wordIndex += 1
              return (
                <span
                  key={`${lineIdx}-${idx}`}
                  className="blur-word"
                  style={{ '--word-delay': `${delay}s` } as CSSProperties}
                >
                  {word}
                  {idx < words.length - 1 ? '\u00a0' : ''}
                </span>
              )
            })}
          </span>
        )
      })}
    </h1>
  )
}
