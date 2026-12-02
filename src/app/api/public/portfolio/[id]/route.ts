import { query } from '@/lib/db';
import { publicRoute } from '@/lib/guard';
import { HttpError } from '@/lib/errors';

export const GET=publicRoute(async(_req,{params})=>{
 const {id}=await params;
 const file=(await query(`SELECT f.file_name,f.content_type,f.file_data FROM professional_portfolio f JOIN professional_profiles p ON p.user_id=f.user_id WHERE f.id=$1 AND p.profile_visible=true`,[id])).rows[0] as {file_name:string;content_type:string;file_data:Buffer}|undefined;
 if(!file)throw new HttpError(404,'Portfolio item not found');
 return new Response(new Uint8Array(file.file_data),{headers:{'Content-Type':file.content_type,'Content-Disposition':`attachment; filename="${file.file_name.replace(/["\\\r\n]/g,'_')}"`,'X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=300'}});
});
