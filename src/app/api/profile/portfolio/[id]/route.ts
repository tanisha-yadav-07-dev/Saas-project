import { query } from '@/lib/db';
import { requireProfileOwner } from '@/lib/profile-auth';
import { HttpError } from '@/lib/errors';

export async function GET(_req: Request,{params}:{params:Promise<{id:string}>}) {
  try {
    const {userId}=await requireProfileOwner();
    const {id}=await params;
    const file=(await query('SELECT file_name,content_type,file_data FROM professional_portfolio WHERE id=$1 AND user_id=$2',[id,userId])).rows[0] as {file_name:string;content_type:string;file_data:Buffer}|undefined;
    if(!file) throw new HttpError(404,'Portfolio item not found');
    return new Response(new Uint8Array(file.file_data),{headers:{'Content-Type':file.content_type,'Content-Disposition':`attachment; filename="${file.file_name.replace(/[\"\\\r\n]/g,'_')}"`,'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'}});
  } catch(e) {
    if(e instanceof HttpError) return Response.json({error:e.message},{status:e.status});
    return Response.json({error:'Unable to retrieve file'},{status:500});
  }
}
