'use client';
import { useState } from 'react';
import type { Professional } from './professionals';
export default function ProfileActions({profile}:{profile:Professional}){
 const [date,setDate]=useState(''),[time,setTime]=useState('10:00'),[note,setNote]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function request(){setBusy(true);setMessage('');try{const startsAt=new Date(date+'T'+time+':00').toISOString();const r=await fetch('/api/appointments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({professionalSlug:profile.slug,startsAt,note})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not send request');setMessage('Request sent. It will appear as scheduled only after the professional confirms.');}catch(e){setMessage(e instanceof Error?e.message:'Unable to send request');}finally{setBusy(false)}}
 const isBookable=!!profile.isUserProfile;
 return <div className="profile-actions" style={{display:'grid',gap:10,marginTop:18}}>
 {isBookable?<><label className="field-label">Request a date<input type="date" min={new Date().toISOString().slice(0,10)} value={date} onChange={e=>setDate(e.target.value)}/></label><label className="field-label">Preferred time<input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label><label className="field-label">Note (optional)<textarea rows={2} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)} placeholder="Anything the professional should know?"/></label><button type="button" className="primary-button" disabled={!date||busy} onClick={request}>{busy?'Sending…':'Request appointment'}</button></>:<p className="muted">Sample profile — fictional and not connected to a booking account.</p>}
 {message&&<p role="status" className="muted">{message} {message.toLowerCase().includes('sign in')&&<a href="/login">Sign in</a>}</p>}
 </div>;
}
