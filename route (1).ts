import { AppError, currentUser, sameOrigin, json, replyError } from '../../../lib/auth';
import { listDocuments, listDocumentFolders, organizeDocuments, uploadDocument, documentFormData } from '../../../lib/maintenance/documents';
export async function GET(request: Request) {
  try {
    const user = await currentUser(request);
    const machine = new URL(request.url).searchParams.get('machine');
    if (!machine) throw new AppError('Machine obligatoire.');
    const [documents,folders]=await Promise.all([listDocuments(user,machine),listDocumentFolders(user,machine)]);
    return json({documents,folders});
  } catch (error) { return replyError(error); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const user = await currentUser(request);
    const form = await documentFormData(request,undefined,'Le fichier dépasse la limite de 50 Mo.');
    const machine = form.get('machine');
    const file = form.get('file');
    if (typeof machine !== 'string' || !(file instanceof File)) throw new AppError('Machine et fichier obligatoires.');
    const uploadId=form.get('uploadId');if(uploadId!==null&&typeof uploadId!=='string')throw new AppError('Identifiant d’envoi invalide.');
    const folder=form.get('folder');if(folder!==null&&typeof folder!=='string')throw new AppError('Dossier invalide.');
    return json({ document: await uploadDocument(user, machine, file,uploadId===null?undefined:uploadId,folder||null) });
  } catch (error) { return replyError(error); }
}

export async function PATCH(request:Request){
  try {
    sameOrigin(request);
    const user=await currentUser(request);
    const id=await organizeDocuments(user,await request.json());
    return json({id});
  } catch(error){return replyError(error);}
}
