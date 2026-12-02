import 'server-only';
import { readSession } from '@/lib/auth';
import { query } from '@/lib/db';
import { HttpError } from '@/lib/errors';

/** Authenticated marketplace users can manage only their own professional profile. This grants no organization or admin role. */
export async function requireProfileOwner(){
 const userId=await readSession();
 if(!userId)throw new HttpError(401,'Please sign in first');
 const row=(await query('SELECT email FROM users WHERE id=$1',[userId])).rows[0] as {email:string}|undefined;
 if(!row)throw new HttpError(401,'Your account could not be found. Please sign in again.');
 return {userId,email:row.email};
}
