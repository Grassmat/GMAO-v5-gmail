import { currentUser, replyError } from '../../../../lib/auth';
import { readDocument } from '../../../../lib/maintenance/documents';
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await currentUser(request);
    const { id } = await context.params;
    const { document, object } = await readDocument(user, id);
    const mode = new URL(request.url).searchParams.get('download') === '1' ? 'attachment' : 'inline';
    const contentType = ['image/jpeg','image/png','image/webp','image/gif'].includes(document.content_type) ? document.content_type : 'application/pdf';
    const extension = contentType === 'image/jpeg' ? 'jpg' : contentType.split('/')[1];
    return new Response(object.body, { headers: {
      'Content-Type': contentType,
      'Content-Length': String(document.size),
      'Content-Disposition': `${mode}; filename="document.${extension}"; filename*=UTF-8''${encodeURIComponent(document.name)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
    } });
  } catch (error) { return replyError(error); }
}
