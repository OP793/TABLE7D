import type { AgeAnswer } from '../lib/storage'

interface Props {
  answer: AgeAnswer
  onAnswer: (answer: AgeAnswer) => void
}

export function AgeGate({ answer, onAnswer }: Props) {
  if (answer === 'no') {
    return (
      <main className="gate">
        <div className="gate__brand">NCL Deals</div>
        <h1 className="gate__question">Sorry, this app is only for people aged 18 or over.</h1>
        <p className="gate__note">
          It lists deals on alcohol, so we can't show it to you. For honest advice about alcohol, visit{' '}
          <a href="https://www.drinkaware.co.uk" target="_blank" rel="noreferrer">
            drinkaware.co.uk
          </a>
          .
        </p>
        <button type="button" className="link-button" onClick={() => onAnswer(null)}>
          I tapped the wrong answer
        </button>
      </main>
    )
  }

  return (
    <main className="gate">
      <div className="gate__brand">NCL Deals</div>
      <h1 className="gate__question">This app lists alcohol deals. Are you 18 or over?</h1>
      <div className="gate__buttons">
        <button type="button" className="btn btn--primary btn--lg" onClick={() => onAnswer('yes')}>
          Yes, I'm 18 or over
        </button>
        <button type="button" className="btn btn--ghost btn--lg" onClick={() => onAnswer('no')}>
          No
        </button>
      </div>
      <p className="gate__note">Your answer is saved on this phone only.</p>
    </main>
  )
}
