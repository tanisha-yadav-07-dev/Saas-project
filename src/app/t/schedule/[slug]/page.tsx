import { notFound } from 'next/navigation';
import '../schedule.css';
import ProfessionalDetails from './ProfessionalDetails';
import { professionals, type Professional } from '../professionals';
import { query } from '@/lib/db';

export function generateStaticParams() {
  return professionals.map(profile => ({ slug: profile.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const sample = professionals.find(item => item.slug === slug);
  if(sample)return {title:`${sample.name} | FORMA·STUDIO`};
  const profile=(await query('SELECT display_name FROM professional_profiles WHERE slug=$1 AND profile_visible=true',[slug])).rows[0] as {display_name:string}|undefined;
  return {title:profile?`${profile.display_name} | FORMA·STUDIO`:'Professional profile'};
}

export default async function ProfessionalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const sample = professionals.find(item => item.slug === slug);
  if(sample)return <ProfessionalDetails profile={sample}/>;
  const row=(await query(`SELECT user_id,slug,display_name,category,specialty,headline,bio,city,timezone,price_cents,years_experience,avatar_emoji FROM professional_profiles WHERE slug=$1 AND profile_visible=true`,[slug])).rows[0] as any;
  if(!row)notFound();
  const slots=(await query(`SELECT weekday,to_char(start_time,'HH24:MI') AS start_time,to_char(end_time,'HH24:MI') AS end_time FROM professional_availability WHERE user_id=$1 ORDER BY weekday`,[row.user_id])).rows;
  const portfolio=(await query(`SELECT id,file_name AS "fileName",content_type AS "contentType",byte_size AS "byteSize" FROM professional_portfolio WHERE user_id=$1 ORDER BY created_at DESC`,[row.user_id])).rows;
  const days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const profile:Professional={slug:row.slug,name:row.display_name,category:row.category,specialty:row.specialty,city:row.city||'Online',rating:'New',reviews:0,price:Math.round(row.price_cents/100),experience:row.years_experience,avatar:row.avatar_emoji||'✦',bio:row.bio||row.headline||'Professional profile',credentials:[],tags:[row.specialty],availability:slots.length?slots.map((s:any)=>`${days[s.weekday]} ${s.start_time}–${s.end_time}`).join(' · '):'Availability not set',isUserProfile:true,headline:row.headline,timezone:row.timezone,portfolio};
  return <ProfessionalDetails profile={profile}/>;
}
