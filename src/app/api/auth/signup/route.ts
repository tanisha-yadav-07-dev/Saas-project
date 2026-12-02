import { z } from 'zod';
import { HttpError, publicRoute } from '@/lib/guard';
import { hashPassword, createSession } from '@/lib/auth';
import { query } from '@/lib/db';

const Body=z.object({email:z.string().trim().email().max(254).transform(v=>v.toLowerCase()),password:z.string().min(12).max(128)});
export const POST=publicRoute(async req=>{
 const parsed=Body.safeParse(await req.json());
 if(!parsed.success)throw new HttpError(400,'Use a valid email and a password with at least 12 characters.');
 const passwordHash=await hashPassword(parsed.data.password);
 try{
  const user=(await query('INSERT INTO users(email,password_hash) VALUES($1,$2) RETURNING id',[parsed.data.email,passwordHash])).rows[0] as {id:string};
  await createSession(user.id);
  return Response.json({ok:true},{status:201});
 }catch(e){if((e as {code?:string}).code==='23505')throw new HttpError(409,'An account with this email already exists. Sign in instead.');throw e;}
});
