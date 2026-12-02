import { z } from 'zod';
import { readSession } from '@/lib/auth';
import { query } from '@/lib/db';

const CreateBody = z.object({
  professionalSlug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/),
  startsAt: z.string().datetime(),
  note: z.string().trim().max(1000).default(''),
});

export async function GET() {
  const userId = await readSession();
  if (!userId) return Response.json({ error: 'Sign in to view appointments' }, { status: 401 });
  const rows = (await query(
    `SELECT a.id,a.requester_user_id AS "requesterUserId",a.provider_user_id AS "providerUserId",
      a.professional_slug AS "professionalSlug",a.professional_name AS "professionalName",
      a.starts_at AS "startsAt",a.duration_minutes AS "durationMinutes",a.note,a.status,
      requester.email AS "requesterEmail",provider.email AS "providerEmail",
      rp.display_name AS "requesterName",pp.display_name AS "providerName"
     FROM appointments a
     JOIN users requester ON requester.id=a.requester_user_id
     JOIN users provider ON provider.id=a.provider_user_id
     LEFT JOIN professional_profiles rp ON rp.user_id=a.requester_user_id
     LEFT JOIN professional_profiles pp ON pp.user_id=a.provider_user_id
     WHERE a.requester_user_id=$1 OR a.provider_user_id=$1
     ORDER BY a.starts_at ASC LIMIT 200`, [userId]
  )).rows;
  return Response.json({ appointments: rows });
}

export async function POST(req: Request) {
  const userId = await readSession();
  if (!userId) return Response.json({ error: 'Sign in before requesting an appointment' }, { status: 401 });
  const parsed = CreateBody.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: 'Choose a valid date and time' }, { status: 400 });
  const start = new Date(parsed.data.startsAt);
  if (start <= new Date()) return Response.json({ error: 'Choose a future date and time' }, { status: 422 });
  const profile = (await query(
    `SELECT p.user_id AS "providerUserId",p.display_name AS "professionalName"
       FROM professional_profiles p WHERE p.slug=$1 AND p.profile_visible=true`,
    [parsed.data.professionalSlug]
  )).rows[0] as { providerUserId: string; professionalName: string } | undefined;
  if (!profile) return Response.json({ error: 'This demo profile is not connected to a bookable account. Choose a published member profile.' }, { status: 422 });
  if (profile.providerUserId === userId) return Response.json({ error: 'You cannot request an appointment with your own profile' }, { status: 422 });
  const row = (await query(
    `INSERT INTO appointments(requester_user_id,provider_user_id,professional_slug,professional_name,starts_at,note)
     VALUES($1,$2,$3,$4,$5,$6) RETURNING id,status`,
    [userId,profile.providerUserId,parsed.data.professionalSlug,profile.professionalName,start,parsed.data.note]
  )).rows[0];
  return Response.json({ ok: true, appointment: row }, { status: 201 });
}
