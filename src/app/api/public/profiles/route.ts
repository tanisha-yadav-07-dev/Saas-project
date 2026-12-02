import { query } from '@/lib/db';
import { publicRoute } from '@/lib/guard';

export const GET = publicRoute(async () => {
  const profiles=(await query(`SELECT p.slug,p.display_name AS "displayName",p.category,p.specialty,p.headline,p.bio,p.city,p.timezone,p.price_cents AS "priceCents",p.years_experience AS "yearsExperience",p.avatar_emoji AS "avatarEmoji",p.updated_at AS "updatedAt",u.id AS "userId"
    FROM professional_profiles p JOIN users u ON u.id=p.user_id WHERE p.profile_visible=true ORDER BY p.updated_at DESC LIMIT 200`)).rows;
  const ids=profiles.map((p:any)=>p.userId);
  if(!ids.length)return Response.json({profiles:[]});
  const slots=(await query(`SELECT user_id AS "userId",weekday,to_char(start_time,'HH24:MI') AS "startTime",to_char(end_time,'HH24:MI') AS "endTime" FROM professional_availability WHERE user_id=ANY($1::uuid[]) ORDER BY weekday`,[ids])).rows;
  const portfolio=(await query(`SELECT id,user_id AS "userId",file_name AS "fileName",content_type AS "contentType",byte_size AS "byteSize" FROM professional_portfolio WHERE user_id=ANY($1::uuid[]) ORDER BY created_at DESC`,[ids])).rows;
  return Response.json({profiles:profiles.map((p:any)=>{const {userId,...publicProfile}=p;return {...publicProfile,availability:slots.filter((s:any)=>s.userId===userId),portfolio:portfolio.filter((f:any)=>f.userId===userId)}})},{headers:{'Cache-Control':'public, max-age=60, stale-while-revalidate=300'}});
});
