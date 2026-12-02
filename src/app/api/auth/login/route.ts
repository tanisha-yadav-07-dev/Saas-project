import { z } from 'zod';
import { HttpError, publicRoute } from '@/lib/guard';
import { createSession, destroySession, verifyPassword } from '@/lib/auth';
import { query } from '@/lib/db';
const Body=z.object({email:z.string().trim().email().max(254).transform(v=>v.toLowerCase()),password:z.string().min(1).max(128)});
export const POST=publicRoute(async req=>{
 const parsed=Body.safeParse(await req.json());
 if(!parsed.success)throw new HttpError(400,'Enter a valid email and password.');
 const user=(await query('SELECT id,password_hash FROM users WHERE email=$1',[parsed.data.email])).rows[0] as {id:string;password_hash:string}|undefined;
 if(!await verifyPassword(parsed.data.password,user?.password_hash))throw new HttpError(401,'Email or password is incorrect.');
 await createSession(user!.id);
 return Response.json({ok:true});
});
export const DELETE=publicRoute(async()=>{await destroySession();return Response.json({ok:true});});
