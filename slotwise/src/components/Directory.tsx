'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { toggleSave } from '@/app/member-actions'
import { CATEGORIES, PROFILES, catLabel, inr, type CatId } from '@/lib/profiles'

export default function Directory({ saved, initialCat, initialQ }: { saved: string[]; initialCat: CatId | 'all'; initialQ: string }) {
  const [cat, setCat] = useState<CatId | 'all'>(initialCat)
  const [q, setQ] = useState(initialQ)
  const [mine, setMine] = useState(() => new Set(saved))
  const [onlySaved, setOnlySaved] = useState(false)

  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return PROFILES.filter((p) =>
      (cat === 'all' || p.cat === cat) && (!onlySaved || mine.has(p.id)) &&
      (!s || `${p.name} ${p.specialty} ${p.city} ${catLabel(p.cat)}`.toLowerCase().includes(s)))
  }, [cat, q, onlySaved, mine])

  const sync = (c: string, s: string) => {
    const p = new URLSearchParams()
    if (c !== 'all') p.set('cat', c)
    if (s) p.set('q', s)
    const qs = p.toString()
    history.replaceState(null, '', qs ? `?${qs}` : location.pathname)
  }

  async function save(id: string) {
    const on = !mine.has(id)
    setMine((m) => { const n = new Set(m); on ? n.add(id) : n.delete(id); return n })  // optimistic
    const r = await toggleSave(id, on)
    if (!r.ok) setMine((m) => { const n = new Set(m); on ? n.delete(id) : n.add(id); return n })
  }

  return (
    <>
      <div className="browse">
        <h2>Browse professionals</h2><span className="spacer" />
        <span className="mute">{list.length} profiles</span>
      </div>

      <label className="field" style={{ marginTop: 28 }} htmlFor="q">Search by name, specialty or city</label>
      <input id="q" data-tour="search" style={{ marginTop: 10 }} value={q} placeholder="e.g. yoga, doctor, Mumbai" maxLength={60}
        onChange={(e) => { setQ(e.target.value); sync(cat, e.target.value) }} />

      <div className="chips" role="tablist" aria-label="Filter by category">
        {[{ id: 'all', label: 'All' }, ...CATEGORIES].map((c) => (
          <button key={c.id} role="tab" aria-selected={cat === c.id} className={`chip ${cat === c.id ? 'on' : ''}`}
            onClick={() => { setCat(c.id as CatId | 'all'); sync(c.id, q) }}>{c.label}</button>
        ))}
        <button className={`chip ${onlySaved ? 'on' : ''}`} aria-pressed={onlySaved} onClick={() => setOnlySaved((v) => !v)}>★ Saved</button>
      </div>

      {list.length ? (
        <div className="pgrid">
          {list.map((p) => (
            <article className="pcard" key={p.id}>
              <div className="pmeta"><span className="ptag">{catLabel(p.cat)}</span><span className="rate">★ {p.rating}</span></div>
              <div className="pavatar" style={{ background: p.bg }} aria-hidden="true">{p.emoji}</div>
              <h3>{p.name}</h3>
              <div className="pspec">{p.specialty}</div>
              <div className="pcity">{p.city}</div>
              <p className="pdesc">{p.bio}</p>
              <div className="pfoot">
                <span><b>{inr(p.price)}</b> <small>/ session</small></span><span className="spacer" />
                <button className="save" aria-pressed={mine.has(p.id)} aria-label={mine.has(p.id) ? 'Remove from saved' : 'Save profile'} onClick={() => save(p.id)}>{mine.has(p.id) ? '★' : '☆'}</button>
                <Link href={`/booking/${p.id}`} className="view">View profile ↗</Link>
              </div>
              <p className="pnote">Sample profile — fictional and not connected to a booking account.</p>
            </article>
          ))}
        </div>
      ) : (
        <p className="empty">No profiles match. Try a different word or category.</p>
      )}
    </>
  )
}
