'use client';

import Link from 'next/link';
import ProfileActions from '../ProfileActions';
import type { Professional } from '../professionals';

export default function ProfessionalDetails({ profile }: { profile: Professional }) {
  return <main className="schedule-shell profile-detail-page">
    <header className="schedule-header"><Link className="brand-mark" href="/t">FORMA<span>·</span>STUDIO</Link><nav><Link href="/t">Booking</Link><Link className="nav-current" href="/t/schedule">Schedule</Link></nav></header>
    <div className="breadcrumb"><Link href="/t/schedule">← Back to professionals</Link><span>/</span><span>{profile.category}</span></div>
    <section className="profile-detail-hero">
      <div className="detail-avatar">{profile.avatar}</div>
      <div className="detail-main">
        <span className="category-label">{profile.category === 'Doctors' ? 'Doctor' : profile.category === 'Fitness Coaches' ? 'Fitness coach' : profile.category === 'Coaches' ? 'Coach' : 'Consultant'}</span>
        <h1>{profile.name}</h1><p className="detail-specialty">{profile.specialty}</p>
        <p className="location">⌖ {profile.city} · {profile.experience} years experience</p>
        <div className="detail-rating"><span>★ {profile.rating}</span> <small>{profile.reviews} demo reviews</small></div>
        <div className="detail-price">₹{profile.price.toLocaleString('en-IN')} <small>per 30-minute session</small></div>
        <ProfileActions profile={profile}/>
      </div>
      <aside className="availability-card"><p className="eyebrow">SAMPLE AVAILABILITY</p><strong>{profile.availability}</strong><p>Choose a time in the demo booking flow.</p><span className="availability-dot">● Demo schedule</span></aside>
    </section>
    <section className="detail-content-grid">
      <div className="detail-section"><p className="eyebrow">ABOUT</p><h2>Meet {profile.name.split(' ')[0]}</h2><p>{profile.bio}</p><p className="detail-demo-note">This profile is fictional and created only to demonstrate the Schedule experience.</p></div>
      <div className="detail-section"><p className="eyebrow">SPECIALTIES</p><h2>What we can explore</h2><div className="tag-list">{profile.tags.map(tag=><span key={tag}>{tag}</span>)}</div><p className="eyebrow credential-label">CREDENTIALS · DEMO</p><ul>{profile.credentials.map(item=><li key={item}>{item}</li>)}</ul></div>
    </section>
    <footer className="schedule-footer"><span>FORMA·STUDIO</span><span>Mock profile · Not a verified provider</span></footer>
  </main>;
}
