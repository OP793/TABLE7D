import type { AgeAnswer } from '../lib/storage'
import { BrandMark } from './SiteChrome'

interface Props {
  answer: AgeAnswer
  onAnswer: (answer: AgeAnswer) => void
}

function Brand() {
  return (
    <div className="gate__brand">
      <BrandMark />
      NorBea
    </div>
  )
}

export function AgeGate({ answer, onAnswer }: Props) {
  if (answer === 'no') {
    return (
      <main className="gate">
        <div className="gate__panel">
          <Brand />
          <h1 className="gate__question">Sorry, this site is only for people aged 18 or over.</h1>
          <p className="gate__note">
            It lists deals on alcohol, so we can't show it to you. For honest advice about alcohol, visit{' '}
            <a href="https://www.drinkaware.co.uk" target="_blank" rel="noreferrer">
              drinkaware.co.uk
            </a>
            .
          </p>
          <button type="button" className="link-button" onClick={() => onAnswer(null)}>
            I chose the wrong answer
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="gate">
      <div className="gate__panel">
        <Brand />
        <h1 className="gate__question">This site lists alcohol deals. Are you 18 or over?</h1>
        <div className="gate__buttons">
          <button type="button" className="btn btn--primary btn--lg" onClick={() => onAnswer('yes')}>
            Yes, I'm 18 or over
          </button>
          <button type="button" className="btn btn--ghost btn--lg" onClick={() => onAnswer('no')}>
            No
          </button>
        </div>
        <p className="gate__note">Your answer is saved in this browser only.</p>
      </div>
    </main>
  )
}
