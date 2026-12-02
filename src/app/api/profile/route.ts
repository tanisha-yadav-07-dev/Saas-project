import { z } from 'zod';
import { query } from '@/lib/db';
import { requireProfileOwner } from '@/lib/profile-auth';
import { HttpError } from '@/lib/errors';

const validTz = (tz: string) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };
const Body = z.object({
  displayName: z.string().trim().min(2).max(80),
  category: z.enum(['Doctors','Fitness Coaches','Coaches','Consultants']),
  specialty: z.string().trim().min(2).max(100),
  headline: z.string().trim().max(160).default(''),
  bio: z.string().trim().max(3000).default(''),
  city: z.string().trim().max(100).default(''),
  timezone: z.string().refine(validTz),
  priceCents: z.number().int().min(0).max(100000000),
  yearsExperience: z.number().int().min(0).max(80),
  profileVisible: z.boolean(),
  avatarEmoji: z.string().trim().max(8).default('✦'),
  availability: z.array(z.object({ weekday: z.number().int().min(0).max(6), startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) })).max(7),
}).refine(b => new Set(b.availability.map(a=>a.weekday)).size === b.availability.length, { path:['availability'], message:'Choose each weekday once' })
 .refine(b => b.availability.every(a=>a.startTime<a.endTime), { path:['availability'], message:'End time must be after start time' })
 .refine(b => !b.profileVisible || (b.headline.trim().length >= 5 && b.bio.trim().length >= 30 && b.city.trim().length >= 2 && b.availability.length > 0), { path:['profileVisible'], message:'To publish, add a headline, a 30-character bio, your city and at least one availability window' });

function slugify(name: string) {
  const base = name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,48);
  return base.length >= 3 ? base : `${base || 'my'}-profile`;
}

export async function GET() {
  try {
    const { userId } = await requireProfileOwner();
    const profile = (await query('SELECT * FROM professional_profiles WHERE user_id = $1', [userId])).rows[0] ?? null;
    const availability = profile ? (await query('SELECT weekday, to_char(start_time,\'HH24:MI\') AS "startTime", to_char(end_time,\'HH24:MI\') AS "endTime" FROM professional_availability WHERE user_id = $1 ORDER BY weekday', [userId])).rows : [];
    const portfolio = profile ? (await query('SELECT id, file_name AS "fileName", content_type AS "contentType", byte_size AS "byteSize", created_at AS "createdAt" FROM professional_portfolio WHERE user_id = $1 ORDER BY created_at DESC', [userId])).rows : [];
    return Response.json({ profile, availability, portfolio });
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error:e.message }, { status:e.status });
    console.error('Profile GET failed', e instanceof Error ? e.name : 'UnknownError');
    return Response.json({ error:'Unable to load profile' }, { status:500 });
  }
}

export async function PUT(req: Request) {
  try {
    const { userId } = await requireProfileOwner();
    const body = Body.parse(await req.json());
    let slug = slugify(body.displayName);
    const existing = (await query('SELECT slug FROM professional_profiles WHERE user_id = $1', [userId])).rows[0] as {slug:string}|undefined;
    if (existing) slug = existing.slug;
    else {
      const taken = (await query('SELECT 1 FROM professional_profiles WHERE slug = $1', [slug])).rowCount;
      if (taken) slug = `${slug}-${userId.slice(0,6)}`;
    }
    await query(
      `INSERT INTO professional_profiles (user_id,slug,display_name,category,specialty,headline,bio,city,timezone,price_cents,years_experience,profile_visible,avatar_emoji)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (user_id) DO UPDATE SET display_name=EXCLUDED.display_name,category=EXCLUDED.category,specialty=EXCLUDED.specialty,
       headline=EXCLUDED.headline,bio=EXCLUDED.bio,city=EXCLUDED.city,timezone=EXCLUDED.timezone,price_cents=EXCLUDED.price_cents,
       years_experience=EXCLUDED.years_experience,profile_visible=EXCLUDED.profile_visible,avatar_emoji=EXCLUDED.avatar_emoji,updated_at=now()`,
      [userId,slug,body.displayName,body.category,body.specialty,body.headline,body.bio,body.city,body.timezone,body.priceCents,body.yearsExperience,body.profileVisible,body.avatarEmoji],
    );
    await query('DELETE FROM professional_availability WHERE user_id = $1', [userId]);
    for (const slot of body.availability) await query('INSERT INTO professional_availability(user_id,weekday,start_time,end_time) VALUES($1,$2,$3,$4)', [userId,slot.weekday,slot.startTime,slot.endTime]);
    return Response.json({ ok:true, slug, profileUrl:`/t/schedule/${slug}` });
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error:e.message }, { status:e.status });
    if (e instanceof z.ZodError) return Response.json({ error:'Please check the profile fields', fields:e.flatten().fieldErrors }, { status:400 });
    console.error('Profile PUT failed', e instanceof Error ? e.name : 'UnknownError');
    return Response.json({ error:'Unable to save profile' }, { status:500 });
  }
}
