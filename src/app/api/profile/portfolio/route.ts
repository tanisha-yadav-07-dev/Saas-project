import { createHash, randomUUID } from 'node:crypto';
import { query } from '@/lib/db';
import { requireProfileOwner } from '@/lib/profile-auth';
import { HttpError } from '@/lib/errors';

const MAX_BYTES = 6 * 1024 * 1024;
const allowed = new Set(['application/pdf','image/jpeg','image/png','image/webp','video/mp4']);
const safeName = (name: string) => name.replace(/[\\/\0\r\n]/g,'_').replace(/[^\p{L}\p{N}._ ()-]/gu,'_').slice(0,180) || 'portfolio-file';

export async function POST(req: Request) {
  try {
    const { userId } = await requireProfileOwner();
    const form = await req.formData();
    const value = form.get('file');
    if (!(value instanceof File)) throw new HttpError(400,'Select a portfolio file');
    if (!allowed.has(value.type)) throw new HttpError(415,'Upload PDF, JPG, PNG, WebP or MP4 only');
    if (value.size < 1 || value.size > MAX_BYTES) throw new HttpError(413,'Each portfolio file must be 6 MB or smaller');
    const count = (await query('SELECT count(*)::int AS n FROM professional_portfolio WHERE user_id = $1',[userId])).rows[0].n as number;
    if (count >= 8) throw new HttpError(409,'Portfolio limit is 8 files');
    const bytes = Buffer.from(await value.arrayBuffer());
    const id = randomUUID();
    await query('INSERT INTO professional_portfolio(id,user_id,file_name,content_type,byte_size,content_sha256,file_data) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,userId,safeName(value.name),value.type,value.size,createHash('sha256').update(bytes).digest('hex'),bytes]);
    return Response.json({ id, fileName:safeName(value.name), byteSize:value.size },{status:201});
  } catch(e) {
    if(e instanceof HttpError) return Response.json({error:e.message},{status:e.status});
    console.error('Portfolio upload failed',e instanceof Error?e.name:'UnknownError');
    return Response.json({error:'Unable to upload portfolio file'},{status:500});
  }
}

export async function DELETE(req: Request) {
  try {
    const { userId } = await requireProfileOwner();
    const id = new URL(req.url).searchParams.get('id');
    if (!id) throw new HttpError(400,'File id is required');
    const r = await query('DELETE FROM professional_portfolio WHERE id=$1 AND user_id=$2',[id,userId]);
    if (!r.rowCount) throw new HttpError(404,'Portfolio item not found');
    return Response.json({ok:true});
  } catch(e) {
    if(e instanceof HttpError) return Response.json({error:e.message},{status:e.status});
    return Response.json({error:'Unable to remove portfolio item'},{status:500});
  }
}
