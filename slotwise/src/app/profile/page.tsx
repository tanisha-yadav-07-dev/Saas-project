import { redirect } from 'next/navigation'
import Flash from '@/components/Flash'
import { createClient } from '@/lib/server'
import { saveMemberProfile } from '../profile-actions'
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
      <form action={saveMemberProfile} className="panel stack" encType="multipart/form-data">
        <label className="field">Full name
          <input name="name" required minLength={2} maxLength={80} defaultValue={profile?.full_name ?? ''} autoComplete="name" />
        </label>

        <label className="field">Profession
          <select name="persona" defaultValue={profile?.persona ?? ''}>
            <option value="">Choose later</option>
            {PERSONAS.map((persona) => <option key={persona.value} value={persona.value}>{persona.label}</option>)}
          </select>
        </label>

        <div>
          <h3>Working hours</h3>
          <p className="mute small">Optional. Leave both times blank if you do not want to set working hours yet.</p>
          <div className="grid3" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
            <label className="field">From
              <input type="time" name="start" defaultValue={profile?.work_start?.slice(0, 5) ?? ''} />
            </label>
            <label className="field">To
              <input type="time" name="end" defaultValue={profile?.work_end?.slice(0, 5) ?? ''} />
            </label>
            <label className="field">Time zone
              <input name="tz" defaultValue={profile?.work_tz ?? 'UTC'} maxLength={64} placeholder="Asia/Kolkata" />
            </label>
          </div>
        </div>

        <div>
          <h3>Resume</h3>
          <p className="mute small">Optional. Private to your account. PDF, DOC or DOCX, up to 5 MB.</p>
          {profile?.resume_name && (
            <p className="small">
              Current file: <b>{profile.resume_name}</b>
              {signedResume?.signedUrl && <> · <a className="view" href={signedResume.signedUrl} target="_blank" rel="noopener noreferrer">Open securely</a></>}
            </p>
          )}
          <label className="field">Upload or replace resume
            <input type="file" name="resume" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />
          </label>
        </div>

        <div className="row">
          <button className="btn blue" type="submit">Save profile</button>
          <a className="btn ghost" href="/booking">Back to exploring</a>
        </div>
      </form>
    </main>
    </WorkspaceShell>
  )
}
