import { env } from 'cloudflare:workers';
import { database } from '../store';
import { AppError, allowReadSite, allowSite, type User } from '../auth';

export const MAX_PDF_BYTES = 50 * 1024 * 1024;
export type MachineDocument = {
  id: string; machine: string; site: string; name: string;
  object_key: string; folder: string | null; content_type: string; size: number; actor: string; created: string;
};
function bucket() {
  if (!env.BUCKET) throw new AppError('Le stockage des documents est indisponible. Réessayez.', 503);
  return env.BUCKET;
}
export async function machineForDocuments(user: User, id: string) {
  const machine = await database().prepare("SELECT id,site FROM records WHERE id=? AND kind='machine'")
    .bind(id).first<{ id: string; site: string }>();
  if (!machine) throw new AppError('Machine introuvable.', 404);
  allowReadSite(user, machine.site);
  return machine;
}
export async function listDocuments(user: User, machineId: string) {
  await machineForDocuments(user, machineId);
  const result = await database().prepare('SELECT id,machine,name,size,actor,created,folder,content_type FROM machine_documents WHERE machine=? ORDER BY created DESC,id DESC')
    .bind(machineId).all();
  return result.results;
}
export async function uploadDocument(user: User, machineId: string, file: File, uploadId = crypto.randomUUID(), folder: string | null = null) {
  const machine = await machineForDocuments(user, machineId);
  allowSite(user, machine.site);
  const {name, type, extension} = await validateMachineFile(file);
  if(typeof uploadId!=='string'||!/^[a-f0-9-]{36}$/.test(uploadId))throw new AppError('Identifiant d’envoi invalide.');
  const id=uploadId,existing=await database().prepare('SELECT machine,name FROM machine_documents WHERE id=?').bind(id).first<{machine:string;name:string}>();
  if(existing){if(existing.machine!==machineId)throw new AppError('Identifiant de document déjà utilisé.',409);return {id,name:existing.name};}
  await checkFolder(machineId, folder);
  const key = `machine-documents/${machine.id}/${id}/${crypto.randomUUID()}.${extension}`;
  const storage = bucket();
  await storage.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: type } });
  try {
    await database().prepare('INSERT INTO machine_documents(id,machine,site,name,object_key,size,actor,created,folder,content_type) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .bind(id, machine.id, machine.site, name, key, file.size, user.name, new Date().toISOString(), folder, type).run();
  } catch (error) {
    try { await storage.delete(key); } catch (cleanupError) { console.error('Document cleanup failed', cleanupError); }
    const committed=await database().prepare('SELECT machine,name FROM machine_documents WHERE id=?').bind(id).first<{machine:string;name:string}>();
    if(committed?.machine===machineId)return {id,name:committed.name};
    throw error;
  }
  return { id, name };
}
async function validateMachineFile(file: File) {
  const extension=file.name.split('.').pop()?.toLowerCase();
  if(extension==='pdf')return {name:await validatePdf(file),type:'application/pdf',extension};
  if(!file.size)throw new AppError('Le fichier est vide.');
  if(file.size>MAX_PDF_BYTES)throw new AppError('Le fichier dépasse la limite de 50 Mo.',413);
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const ascii=(start:number,end:number)=>String.fromCharCode(...bytes.slice(start,end));
  const type=(extension==='jpg'||extension==='jpeg')&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'image/jpeg'
    :extension==='png'&&[137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b)?'image/png'
    :extension==='webp'&&ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP'?'image/webp'
    :extension==='gif'&&['GIF87a','GIF89a'].includes(ascii(0,6))?'image/gif':null;
  if(!type||!extension)throw new AppError('Choisissez un PDF ou une image JPEG, PNG, WebP ou GIF valide.');
  return {name:file.name.replace(/[\x00-\x1f\x7f/\\]/g,'_').slice(0,200),type,extension};
}

async function checkFolder(machine:string,folder:string|null) {
  if(folder!==null&&!await database().prepare('SELECT id FROM machine_document_folders WHERE machine=? AND id=?').bind(machine,folder).first())
    throw new AppError('Ce dossier n’appartient pas à cette machine.',404);
}
export async function listDocumentFolders(user:User,machine:string) {
  await machineForDocuments(user,machine);
  return (await database().prepare('SELECT id,name FROM machine_document_folders WHERE machine=? ORDER BY name COLLATE NOCASE,id').bind(machine).all()).results;
}
export async function organizeDocuments(user:User,input:unknown) {
  if(!input||typeof input!=='object')throw new AppError('Action invalide.');
  const {machine,action,id,name,folder}=input as Record<string,unknown>;
  if(typeof machine!=='string')throw new AppError('Machine obligatoire.');
  const record=await machineForDocuments(user,machine);
  allowSite(user,record.site);
  const db=database();
  if(action==='move'){
    if(typeof id!=='string'||(folder!==null&&typeof folder!=='string'))throw new AppError('Document ou dossier invalide.');
    await checkFolder(machine,folder);
    const result=await db.prepare('UPDATE machine_documents SET folder=? WHERE id=? AND machine=?').bind(folder,id,machine).run();
    if(!result.meta.changes)throw new AppError('Document introuvable.',404);
    return;
  }
  if(action!=='create-folder'&&action!=='rename-folder')throw new AppError('Action invalide.');
  const title=typeof name==='string'?name.trim():'';
  if(!title||title.length>80||/[\x00-\x1f\x7f/\\]/.test(title))throw new AppError('Nom de dossier invalide (80 caractères maximum, sans barre oblique).');
  if(action==='rename-folder'&&typeof id!=='string')throw new AppError('Dossier obligatoire.');
  try{
    if(action==='create-folder'){
      const folderId=crypto.randomUUID();
      await db.prepare('INSERT INTO machine_document_folders(id,machine,name) VALUES(?,?,?)').bind(folderId,machine,title).run();
      return folderId;
    }
    const result=await db.prepare('UPDATE machine_document_folders SET name=? WHERE machine=? AND id=?').bind(title,machine,id).run();
    if(!result.meta.changes)throw new AppError('Dossier introuvable.',404);
  }catch(error){
    if(String(error).includes('UNIQUE constraint failed'))throw new AppError('Un dossier porte déjà ce nom sur cette machine.',409);
    throw error;
  }
}

export async function validatePdf(file: File) {
  if (!file.name.toLowerCase().endsWith('.pdf') || file.size === 0) throw new AppError('Choisissez un fichier PDF non vide.');
  if (file.size > MAX_PDF_BYTES) throw new AppError('Le PDF dépasse la limite de 50 Mo.', 413);
  const signature = new TextDecoder().decode(await file.slice(0, 5).arrayBuffer());
  if (signature !== '%PDF-') throw new AppError('Le fichier choisi n’est pas un PDF valide.');
  return file.name.replace(/[\x00-\x1f\x7f/\\]/g, '_').slice(0, 200);
}
export async function readDocument(user: User, id: string) {
  const document = await database().prepare('SELECT * FROM machine_documents WHERE id=?').bind(id).first<MachineDocument>();
  if (!document) throw new AppError('Document introuvable.', 404);
  await machineForDocuments(user, document.machine);
  allowReadSite(user, document.site);
  const object = await bucket().get(document.object_key);
  if (!object) throw new AppError('Le fichier est indisponible. Contactez l’administrateur.', 503);
  return { document, object };
}

// Bound multipart parsing as well as the individual PDF size.
export async function documentFormData(request: Request, limit = MAX_PDF_BYTES + 64 * 1024, limitMessage = 'Le PDF dépasse la limite de 50 Mo.') {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.startsWith('multipart/form-data;')) throw new AppError('Formulaire de document invalide.');
  const reader = request.body?.getReader();
  if (!reader) throw new AppError('Aucun fichier reçu.');
  let size = 0,exceeded=false;
  // Forward bounded chunks into the multipart parser without a second full request copy.
  const stream=new ReadableStream<Uint8Array>({
    async pull(controller){
      try{const chunk=await reader.read();if(chunk.done){controller.close();return;}
        size+=chunk.value.byteLength;
        if(size>limit){exceeded=true;await reader.cancel();controller.error(new AppError(limitMessage,413));return;}
        controller.enqueue(chunk.value);
      }catch(error){controller.error(error);}
    },cancel(reason){return reader.cancel(reason);}
  });
  try { return await new Response(stream, { headers: { 'Content-Type': contentType } }).formData(); }
  catch { if(exceeded)throw new AppError(limitMessage,413);throw new AppError('Le fichier n’a pas pu être reçu. Réessayez.'); }
}
