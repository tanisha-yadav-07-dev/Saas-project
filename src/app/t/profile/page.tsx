import { redirect } from 'next/navigation';
import { readSession } from '@/lib/auth';
import ProfileBuilder from './ProfileBuilder';
export const metadata={title:'Build your professional profile | Slotwise'};
export default async function ProfilePage(){const userId=await readSession();if(!userId)redirect('/login?next=/t/profile');return <ProfileBuilder/>;}
