'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getSavedProfiles, toggleSave } from '@/app/member-actions'
import { CATEGORIES, PROFILES, catLabel, inr, type CatId } from '@/lib/profiles'

export default function Directory({
  saved,
  userId,
  initialCat,
  initialQ,
}: {
  saved: string[]
  userId: string
  initialCat: CatId | 'all'
  initialQ: string
}) {
  const queryClient = useQueryClient()
  const savedKey = ['saved-profiles', userId] as const
  const savedQuery = useQuery({
    queryKey: savedKey,
    queryFn: getSavedProfiles,
    initialData: saved,
    staleTime: 15_000,
    enabled: !!userId,
  })
  const mine = useMemo(() => new Set(savedQuery.data ?? saved), [savedQuery.data, saved])
  const [cat, setCat] = useState<CatId | 'all'>(initialCat)
  const [q, setQ] = useState(initialQ)
  const [onlySaved, setOnlySaved] = useState(false)
  const [saveError, setSaveError] = useState('')

  const saveMutation = useMutation({
    mutationFn: async ({ id, on }: { id: string; on: boolean }) => {
      const result = await toggleSave(id, on)
      if (!result.ok) throw new Error(`SAVE_REJECTED:${result.error}`)
      return { id, on }
    },
    onMutate: async ({ id, on }) => {
      await queryClient.cancelQueries({ queryKey: savedKey })
      const previous = queryClient.getQueryData<string[]>(savedKey) ?? saved
      queryClient.setQueryData<string[]>(savedKey, (current) => {
        const next = new Set(current ?? saved)
        if (on) next.add(id)
        else next.delete(id)
        return [...next]
      })
      setSaveError('')
      return { previous }
    },
    onError: (error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(savedKey, context.previous)
      setSaveError(error instanceof Error && error.message.startsWith('SAVE_REJECTED:') ? error.message.slice('SAVE_REJECTED:'.length) : 'Could not update saved profiles. Check your connection and try again.')
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: savedKey }),
  })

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

  function save(id: string) {
    if (!userId) {
      setSaveError('Sign in to save profiles.')
      return
    }
    if (saveMutation.isPending) return
    saveMutation.mutate({ id, on: !mine.has(id) })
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

      {saveError && <p className="flash err" role="alert" aria-live="polite">{saveError}</p>}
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
                <button className="save" type="button" disabled={saveMutation.isPending} aria-busy={saveMutation.isPending}
                  aria-pressed={mine.has(p.id)} aria-label={mine.has(p.id) ? 'Remove from saved' : 'Save profile'}
                  onClick={() => save(p.id)}>{mine.has(p.id) ? '★' : '☆'}</button>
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
