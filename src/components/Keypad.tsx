import { useEffect, useRef } from 'react'

interface Props {
  value: string
  length?: number
  disabled?: boolean
  onChange: (value: string) => void
  onComplete: (value: string) => void
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'] as const

/** Big 4-digit keypad. Also accepts a physical keyboard. Submits on the last digit. */
export function Keypad({ value, length = 4, disabled = false, onChange, onComplete }: Props) {
  // Read the latest value from a ref so fast typing never uses a stale value.
  const valueRef = useRef(value)
  valueRef.current = value

  function set(next: string) {
    valueRef.current = next
    onChange(next)
  }

  function press(key: (typeof KEYS)[number]) {
    if (disabled) return
    const current = valueRef.current
    if (key === 'clear') return set('')
    if (key === 'back') return set(current.slice(0, -1))
    if (current.length >= length) return
    const next = current + key
    set(next)
    if (next.length === length) onComplete(next)
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      if (/^[0-9]$/.test(event.key)) press(event.key as (typeof KEYS)[number])
      else if (event.key === 'Backspace') press('back')
      else if (event.key === 'Escape') press('clear')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="keypad">
      <div className="keypad__display" aria-live="polite" aria-label={`Code entered: ${value.split('').join(' ') || 'none'}`}>
        {Array.from({ length }, (_, i) => (
          <span key={i} className={i < value.length ? 'keypad__digit keypad__digit--filled' : 'keypad__digit'}>
            {value[i] ?? ''}
          </span>
        ))}
      </div>
      <div className="keypad__keys">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            className={`keypad__key keypad__key--${key}`}
            disabled={disabled}
            onClick={() => press(key)}
            aria-label={key === 'back' ? 'Delete' : key === 'clear' ? 'Clear' : key}
          >
            {key === 'back' ? '⌫' : key === 'clear' ? 'Clear' : key}
          </button>
        ))}
      </div>
    </div>
  )
}
