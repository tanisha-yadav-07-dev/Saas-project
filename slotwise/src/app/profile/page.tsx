import { redirect } from 'next/navigation'
import Flash from '@/components/Flash'
import { createClient } from '@/lib/server'
import ProfileForm from '@/components/ProfileForm'
import WorkspaceShell from '@/components/WorkspaceShell'

export const metadata = { title: 'My profile · slotwise.' }

const PERSONAS = [
  { value: 'doctor', label: 'Doctor' },
  { value: 'consultant', label: 'Consultant' },
  { value: 'fitness_coach', label: 'Fitness coach' },
  { value: 'other_coach', label: 'Other coach' },
]

export default async function ProfilePage() {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login?next=%2Fprofile')

  const { data: profile, error } = await sb
    .from('member_profiles')
    .select('full_name, persona, work_start, work_end, work_tz, resume_path, resume_name')
    .eq('user_id', user.id)
    .maybeSingle()

  if (error) {
    return <WorkspaceShell email={user.email ?? 'Account'}><main className="wrap narrow dash"><h1 className="display">My profile.</h1><p className="flash err">Your profile could not be loaded. Please refresh and try again.</p></main></WorkspaceShell>
  }

  const resumePath = profile?.resume_path === `${user.id}/resume` ? profile.resume_path : null
  const { data: signedResume } = resumePath
    ? await sb.storage.from('resumes').createSignedUrl(resumePath, 60)
    : { data: null }

  return (
    <WorkspaceShell email={user.email ?? 'Account'}>
    <main className="wrap narrow dash" style={{ paddingTop: 44 }}>
      <div>
        <div className="eyebrow">Your account</div>
        <h1 className="display" style={{ fontSize: 'clamp(38px,5vw,58px)' }}>My profile.</h1>
        <p className="sub">Add or update your professional details. You can change these at any time.</p>
      </div>
      <Flash />
      <ProfileForm
        userId={user.id}
        initialProfile={{
          full_name: profile?.full_name ?? '',
          persona: profile?.persona ?? '',
          work_start: profile?.work_start ?? null,
          work_end: profile?.work_end ?? null,
          work_tz: profile?.work_tz ?? null,
          resume_path: resumePath,
          resume_name: profile?.resume_name ?? null,
        }}
        signedResumeUrl={signedResume?.signedUrl ?? null}
      />/form>
    </main>
    </WorkspaceShell>
  )
}
