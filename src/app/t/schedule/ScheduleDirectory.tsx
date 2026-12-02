'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import ProfileActions from './ProfileActions';
import { categories, professionals, type ProfessionalCategory, type Professional } from './professionals';

export default function ScheduleDirectory() {
  const [category, setCategory] = useState<ProfessionalCategory | 'All'>('All');
  const [search, setSearch] = useState('');
  const [memberProfiles, setMemberProfiles] = useState<Professional[]>([]);
  useEffect(() => { fetch('/api/public/profiles').then(r => r.ok ? r.json() : Promise.reject()).then(({profiles}) => setMemberProfiles((profiles || []).map((p: any) => ({slug:p.slug,name:p.displayName,category:p.category,specialty:p.specialty,city:p.city || 'Online',rating:'New',reviews:0,price:Math.round(p.priceCents/100),experience:p.yearsExperience,avatar:p.avatarEmoji || '✦',bio:p.bio || p.headline || 'Professional profile',credentials:[],tags:[p.specialty],availability:p.availability?.length ? p.availability.map((a:any)=>`${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][a.weekday]} ${a.startTime}–${a.endTime}`).join(' · ') : 'Availability not set',isUserProfile:true,headline:p.headline,timezone:p.timezone,portfolio:p.portfolio || []})))) .catch(() => {}); }, []);
  const allProfiles = useMemo(() => [...memberProfiles, ...professionals], [memberProfiles]);
  const visible = useMemo(() => allProfiles.filter(p =>
    (category === 'All' || p.category === category) &&
    (search.trim() === '' || `${p.name} ${p.specialty} ${p.city} ${p.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase().trim()))
  ), [category, search, allProfiles]);

  return <main className="schedule-shell">
    <header className="schedule-header">
      <Link className="brand-mark" href="/t">FORMA<span>·</span>STUDIO</Link>
      <nav><Link href="/t">Booking</Link><Link className="nav-current" href="/t/schedule">Schedule</Link><Link href="/t/profile">Create profile</Link></nav>
    </header>
    <section className="schedule-hero">
      <div className="hero-copy">
        <p className="eyebrow">YOUR NEXT STEP STARTS HERE</p>
        <h1>Find the right<br/><span>professional.</span></h1>
        <p className="hero-description">Explore specialists, connect with a coach, or book a focused session—at your pace.</p>
      </div>
      <div className="hero-art" aria-hidden="true"><span className="art-ring ring-one"/><span className="art-ring ring-two"/><div className="art-card"><span>✦</span><strong>Make time<br/>for yourself.</strong><small>One session can start a lot.</small></div></div>
    </section>
    <section className="directory-section">
      <div className="section-heading"><div><p className="eyebrow">THE DIRECTORY</p><h2>Browse professionals</h2></div><p className="results-count">{visible.length} profiles</p></div>
      <div className="filter-row" role="group" aria-label="Filter by professional category">
        <button type="button" className={category === 'All' ? 'filter-chip active' : 'filter-chip'} onClick={() => setCategory('All')}>All <span>{allProfiles.length}</span></button>
        {categories.map(c => <button type="button" key={c} className={category === c ? 'filter-chip active' : 'filter-chip'} onClick={() => setCategory(c)}>{c}<span>{allProfiles.filter(p => p.category === c).length}</span></button>)}
      </div>
      <label className="search-box"><span aria-hidden="true">⌕</span><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, specialty or city" aria-label="Search professionals"/>{search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search">×</button>}</label>
      <div className="profile-grid">
        {visible.map(profile => <article className="profile-card" key={profile.slug}>
          <Link href={`/t/schedule/${profile.slug}`} className="profile-card-link" aria-label={`Open full profile for ${profile.name}`}>
            <div className="card-topline"><span className="category-label">{profile.category.slice(0,-1) === 'Doctor' ? 'Doctor' : profile.category === 'Fitness Coaches' ? 'Fitness coach' : profile.category === 'Coaches' ? 'Coach' : 'Consultant'}</span><span className="rating">{profile.isUserProfile ? 'New profile' : <>★ {profile.rating} <small>({profile.reviews})</small></>}</span></div>
            <div className="avatar" aria-hidden="true">{profile.avatar}</div>
            <h3>{profile.name}</h3><p className="specialty">{profile.specialty}</p><p className="location">⌖ {profile.city}</p>
            <p className="card-bio">{profile.bio}</p>
            <div className="card-bottom"><span className="price">₹{profile.price.toLocaleString('en-IN')} <small>/ session</small></span><span className="view-profile">Full profile ↗</span></div>
          </Link>
          <ProfileActions profile={profile}/>
        </article>)}
      </div>
      {visible.length === 0 && <div className="empty-state"><h3>No profiles found</h3><p>Try another name, specialty or category.</p><button type="button" className="button button-secondary" onClick={() => {setSearch('');setCategory('All');}}>Clear filters</button></div>}
      <p className="demo-disclaimer">Sample cards are fictional demo data. Member-created profiles are submitted by their owners and are not independently credential-verified. Always verify professional qualifications before booking.</p>
    <footer className="schedule-footer"><span>FORMA·STUDIO</span><span>Make space for what matters.</span></footer>
  </section>
  </main>;
}
