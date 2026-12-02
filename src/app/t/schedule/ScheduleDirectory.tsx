'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import ProfileActions from './ProfileActions';
import { categories, professionals, type ProfessionalCategory } from './professionals';

export default function ScheduleDirectory() {
  const [category, setCategory] = useState<ProfessionalCategory | 'All'>('All');
  const [search, setSearch] = useState('');
  const visible = useMemo(() => professionals.filter(p =>
    (category === 'All' || p.category === category) &&
    (search.trim() === '' || `${p.name} ${p.specialty} ${p.city} ${p.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase().trim()))
  ), [category, search]);

  return <main className="schedule-shell">
    <header className="schedule-header">
      <Link className="brand-mark" href="/t">FORMA<span>·</span>STUDIO</Link>
      <nav><Link href="/t">Booking</Link><Link className="nav-current" href="/t/schedule">Schedule</Link></nav>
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
        <button type="button" className={category === 'All' ? 'filter-chip active' : 'filter-chip'} onClick={() => setCategory('All')}>All <span>{professionals.length}</span></button>
        {categories.map(c => <button type="button" key={c} className={category === c ? 'filter-chip active' : 'filter-chip'} onClick={() => setCategory(c)}>{c}<span>{professionals.filter(p => p.category === c).length}</span></button>)}
      </div>
      <label className="search-box"><span aria-hidden="true">⌕</span><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, specialty or city" aria-label="Search professionals"/>{search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search">×</button>}</label>
      <div className="profile-grid">
        {visible.map(profile => <article className="profile-card" key={profile.slug}>
          <Link href={`/t/schedule/${profile.slug}`} className="profile-card-link" aria-label={`Open full profile for ${profile.name}`}>
            <div className="card-topline"><span className="category-label">{profile.category.slice(0,-1) === 'Doctor' ? 'Doctor' : profile.category === 'Fitness Coaches' ? 'Fitness coach' : profile.category === 'Coaches' ? 'Coach' : 'Consultant'}</span><span className="rating">★ {profile.rating} <small>({profile.reviews})</small></span></div>
            <div className="avatar" aria-hidden="true">{profile.avatar}</div>
            <h3>{profile.name}</h3><p className="specialty">{profile.specialty}</p><p className="location">⌖ {profile.city}</p>
            <p className="card-bio">{profile.bio}</p>
            <div className="card-bottom"><span className="price">₹{profile.price.toLocaleString('en-IN')} <small>/ session</small></span><span className="view-profile">Full profile ↗</span></div>
          </Link>
          <ProfileActions profile={profile}/>
        </article>)}
      </div>
      {visible.length === 0 && <div className="empty-state"><h3>No profiles found</h3><p>Try another name, specialty or category.</p><button type="button" className="button button-secondary" onClick={() => {setSearch('');setCategory('All');}}>Clear filters</button></div>}
      <p className="demo-disclaimer">All 28 profiles, ratings, credentials and availability shown here are fictional sample data for the product demo. They do not represent real or verified providers.</p>
    <footer className="schedule-footer"><span>FORMA·STUDIO</span><span>Make space for what matters.</span></footer>
  </section>
  </main>;
}
