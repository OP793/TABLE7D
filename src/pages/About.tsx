import { Link } from 'react-router'

export default function About() {
  return (
    <div className="page about">
      <header>
        <h1 className="page__title">About NCL Deals</h1>
        <p className="page__subtitle">What's cheap tonight at independent pubs and bars.</p>
      </header>

      <section className="card about__section">
        <h2>How it works</h2>
        <ol>
          <li>See the deals running tonight near you, on a map or a list.</li>
          <li>Tap a deal, then "Show at the bar" to get a 4-digit code.</li>
          <li>Show the code to the staff. They type it in and you get the deal.</li>
        </ol>
        <p>
          The app is free for students. Venues pay to feature their quiet nights and to see how many people checked in.
          Featured deals are always labelled <span className="badge badge--featured">Featured</span>.
        </p>
        <p>
          Spotted a deal? <Link to="/add">Add it</Link> with a photo of the poster or the post text. We check every deal
          before it goes live.
        </p>
      </section>

      <section className="card about__section">
        <h2>Privacy</h2>
        <ul>
          <li>"Near me" uses your location on your phone only. It's never sent to us or to venues.</li>
          <li>Venues see totals (views, saves, check-ins), never individuals.</li>
          <li>Your 18+ answer and saved deals stay on this phone.</li>
        </ul>
      </section>

      <section className="card about__section">
        <h2>Drink responsibly</h2>
        <p>
          A cheap deal is still a drink. Know your limits, eat something, and plan how you'll get home. For facts and
          advice, visit{' '}
          <a href="https://www.drinkaware.co.uk" target="_blank" rel="noreferrer">
            drinkaware.co.uk
          </a>
          .
        </p>
      </section>

      <p className="about__staff">
        Venue staff? <Link to="/venue">Open the venue dashboard</Link>
      </p>
    </div>
  )
}
