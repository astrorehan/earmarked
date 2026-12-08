'use client'

import { useId, useState } from 'react'
import { Icon } from '@/components/ui'

export type FaqItem = {
  question: string
  answer: string
}

export function FaqList({ items }: { items: FaqItem[] }) {
  const baseId = useId()
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  return (
    <div className="faq-list">
      {items.map(({ question, answer }, index) => {
        const isOpen = openIndex === index
        const triggerId = `${baseId}-q-${index}`
        const panelId = `${baseId}-a-${index}`
        return (
          <div className="faq-item" data-open={isOpen || undefined} key={question}>
            <button
              type="button"
              id={triggerId}
              className="faq-trigger"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpenIndex(isOpen ? null : index)}
            >
              <span>{question}</span>
              <Icon name="chevron" size={18} className="faq-chevron" />
            </button>
            <div
              id={panelId}
              role="region"
              aria-labelledby={triggerId}
              aria-hidden={!isOpen}
              className="faq-panel"
              data-open={isOpen || undefined}
            >
              <div className="faq-panel-inner">
                <p>{answer}</p>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
