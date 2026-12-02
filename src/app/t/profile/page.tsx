import { redirect } from 'next/navigation';
import { readSession } from '@/lib/auth';
import { query } from '@/lib/db';
import { isDeploymentOwner } from '@/lib/owner';
import ProfileBuilder from './ProfileBuilder';

export const metadata={title:'Build your professional profile | FORMA·STUDIO'};
export default async function ProfilePage() {
  const userId=await readSession();
  if(!userId) redirect('/login?next=/profile');
  const row=(await query('SELECT email FROM users WHERE id=$1',[userId])).rows[0] as {email:string}|undefined;
  if(!row||!isDeploymentOwner(row.email)) redirect('/login?error=owner_account_only');
  return <ProfileBuilder/>;
}
