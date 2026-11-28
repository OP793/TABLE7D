import { useState } from 'react'
import { Link } from 'react-router'
import { SocietiesSection } from '../components/SocietiesSection'
import { formatPrice, formatTime } from '../lib/format'
import {
  getJoined,
  getMyPlan,
  getSharedCrawl,
  joinable,
  planLabel,
  PLANS,
  SAMPLE_CREW,
  setJoined,
  setMyPlan,
  type Plan,
} from '../lib/social'

// "Your crew tonight" is sample data until the backend supports it (issue #4), so it's hidden.
const SHOW_CREW = false

export default function Friends() {
  const [plan, setPlan] = useState<Plan | null>(getMyPlan)
  const [joined, setJoinedState] = useState<string | null>(getJoined)
  const crawl = getSharedCrawl()
  const joinedFriend = SAMPLE_CREW.find((f) => f.id === joined) ?? null

  function choosePlan(next: Plan) {
    const value = plan === next ? null : next
    setPlan(value)
    setMyPlan(value)
    // Changing your own plan means you're no longer tagging along with someone.
    if (joined) {
      setJoinedState(null)
      setJoined(null)
    }
  }

  function join(friendId: string, friendPlan: Plan) {
    if (joined === friendId) {
      setJoinedState(null)
      setJoined(null)
      return
    }
    setJoinedState(friendId)
    setJoined(friendId)
    setPlan(friendPlan)
    setMyPlan(friendPlan)
  }

  return (
    <div className="page friends">
      <header>
        <h1 className="page__title">Societies</h1>
        <p className="page__subtitle">{SHOW_CREW ? 'Society nights out coming up, and what your crew is up to tonight.' : 'Society nights out coming up.'}</p>
      </header>

      <SocietiesSection />

      {SHOW_CREW && (
      <section className="friends__mine" aria-labelledby="my-plan">
        <h2 id="my-plan" className="section-title friends__crew-title">
          Your crew tonight <span className="badge badge--muted">Prototype</span>
        </h2>
        <p className="muted">What are you up to?</p>
        <div className="plan-tiles" role="group" aria-label="Your plan tonight">
          {PLANS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="plan-tile"
              aria-pressed={plan === p.id}
              onClick={() => choosePlan(p.id)}
            >
              <span className="plan-tile__label">{p.label}</span>
              <span className="plan-tile__hint">{p.hint}</span>
            </button>
          ))}
        </div>
        <p className="friends__status" aria-live="polite">
          {joinedFriend
            ? `You're joining ${joinedFriend.name}${joinedFriend.where ? ` in ${joinedFriend.where}` : ''}.`
            : plan
              ? `Your crew sees: ${planLabel(plan)}.`
              : 'Pick one so your crew knows.'}
        </p>
      </section>
      )}

      <div className="friends__grid">
        {SHOW_CREW && (
        <section aria-labelledby="crew" className="friends__crew">
          <h2 id="crew" className="section-title">
            Your crew
          </h2>
          <ul className="crew-list">
            {SAMPLE_CREW.map((friend) => (
              <li key={friend.id} className="crew-card">
                <span className="crew-card__avatar" aria-hidden="true">
                  {friend.name.slice(0, 1)}
                </span>
                <div className="crew-card__info">
                  <span className="crew-card__name">{friend.name}</span>
                  <span className="crew-card__plan">
                    {planLabel(friend.plan)}
                    {friend.where ? ` · ${friend.where}` : ''}
                  </span>
                  <span className="crew-card__since">Since {formatTime(friend.since)}</span>
                </div>
                {joinable(friend.plan) && (
                  <button
                    type="button"
                    className={joined === friend.id ? 'btn btn--primary crew-card__join' : 'btn crew-card__join'}
                    aria-pressed={joined === friend.id}
                    onClick={() => join(friend.id, friend.plan)}
                  >
                    {joined === friend.id ? 'Joined' : 'Join'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
        )}

        <aside className="friends__side">
          <section className="card">
            <h2 className="section-title">Pub crawl</h2>
            {crawl ? (
              <>
                <p>
                  You shared a crawl: {crawl.stops.length} {crawl.stops.length === 1 ? 'stop' : 'stops'},{' '}
                  {formatTime(crawl.start)}–{formatTime(crawl.end)}
                  {crawl.totalPence > 0 ? `, about ${formatPrice(crawl.totalPence)}` : ''}.
                </p>
                <ol className="friends__crawl">
                  {crawl.stops.map((s, i) => (
                    <li key={i}>
                      {formatTime(s.arrive)} {s.venueName}
                    </li>
                  ))}
                </ol>
                <Link to="/crawl" className="btn btn--block">
                  Edit the crawl
                </Link>
              </>
            ) : (
              <>
                <p className="muted">Plan a route through tonight's deals and send it to your crew.</p>
                <Link to="/crawl" className="btn btn--primary btn--block">
                  Plan a pub crawl
                </Link>
              </>
            )}
          </section>
          {SHOW_CREW && (
          <p className="prototype-note">
            Prototype: your crew is sample data and nothing is shared yet. Your choices are saved in this browser only.
          </p>
          )}
        </aside>
      </div>
    </div>
  )
}
