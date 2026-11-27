'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { FileText, Upload, Download, Folder, ImageIcon } from 'lucide-react';

type UploadItem={id:string;file:File;status:'queued'|'uploading'|'done'|'error'|'invalid';error?:string};
export function fileSelectionError(file:File){return !/\.(pdf|jpe?g|png|webp|gif)$/i.test(file.name)?'Choisissez un PDF ou une image JPEG, PNG, WebP ou GIF.':!file.size?'Le fichier est vide.':file.size>50*1024*1024?'Le fichier dépasse la limite de 50 Mo.':'';}
type Document = { id: string; name: string; size: number; actor: string; created: string; folder?: string|null; content_type?: string };
type DocumentFolder = {id:string;name:string};
export function MachineDocuments({ machine, readOnly = false, onSessionChanged }: { readOnly?: boolean; machine: string; onSessionChanged: () => void }) {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [items,setItems]=useState<UploadItem[]>([]);
  const [progress,setProgress]=useState('');
  const sending=useRef(false),generation=useRef(0),uploadAbort=useRef<AbortController|null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [folders,setFolders]=useState<DocumentFolder[]>([]);
  const [folder,setFolder]=useState('');
  const [editing,setEditing]=useState<'create-folder'|'rename-folder'|null>(null);
  const [folderName,setFolderName]=useState('');
  const [organizing,setOrganizing]=useState(false);
  const input = useRef<HTMLInputElement>(null);
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(`/api/documents?machine=${encodeURIComponent(machine)}`, { signal });
      const data = await response.json() as { documents: Document[]; folders?:DocumentFolder[]; error?: string };
      if (response.status === 401 || response.status === 428) { onSessionChanged(); return; }
      if (!response.ok) throw new Error(data.error);
      if(!signal?.aborted){setDocuments(data.documents);setFolders(data.folders||[]);}
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : 'Chargement impossible.');
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [machine, onSessionChanged]);
  useEffect(()=>{setItems([]);setDocuments([]);setFolders([]);setFolder('');setEditing(null);setOrganizing(false);setLoading(true);setUploading(false);setProgress('');uploadAbort.current=null;setNotice('');setError('');return()=>{generation.current++;uploadAbort.current?.abort();sending.current=false;};},[machine]);
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort(); }, [load]);

  const pending=items.filter(item=>item.status==='queued'||item.status==='error');
  function selectFiles(files:FileList|null){if(sending.current)return;setItems(Array.from(files||[]).map(file=>{const error=fileSelectionError(file);return {id:crypto.randomUUID(),file,status:error?'invalid':'queued',error};}));setError('');setNotice('');}
  async function upload(event: React.FormEvent) {
    event.preventDefault();if(readOnly||sending.current||!pending.length)return;
    sending.current=true;setUploading(true);setError('');setNotice('');
    const epoch=generation.current,controller=new AbortController();uploadAbort.current=controller;let success=0,failed=0;
    const update=(id:string,patch:Partial<UploadItem>)=>{if(generation.current===epoch)setItems(current=>current.map(item=>item.id===id?{...item,...patch}:item));};
    try{
      for(let index=0;index<pending.length;index++){
        if(controller.signal.aborted||generation.current!==epoch)break;
        const item=pending[index];setProgress('Envoi '+(index+1)+' / '+pending.length+' · '+item.file.name);update(item.id,{status:'uploading',error:''});
        try{
          const validation=fileSelectionError(item.file);if(validation){failed++;update(item.id,{status:'invalid',error:validation});continue;}
          const form=new FormData();form.set('machine',machine);form.set('file',item.file);form.set('uploadId',item.id);if(folder)form.set('folder',folder);
          const response=await fetch('/api/documents',{method:'POST',body:form,signal:controller.signal});const data=await response.json() as {error?:string};
          if(response.status===401||response.status===428){update(item.id,{status:'error',error:'Session expirée. Reconnectez-vous.'});onSessionChanged();break;}
          if(!response.ok)throw Error(data.error||'Envoi impossible. Réessayez ce fichier.');
          success++;update(item.id,{status:'done',error:''});
        }catch(cause){if(controller.signal.aborted)break;failed++;update(item.id,{status:'error',error:cause instanceof Error?cause.message:'Envoi impossible. Réessayez ce fichier.'});}
      }
      if(generation.current===epoch&&!controller.signal.aborted){setNotice(success+' fichier(s) ajouté(s).'+(failed?' '+failed+' fichier(s) non envoyé(s), voir le détail ci-dessous.':''));if(input.current)input.current.value='';if(success)await load(controller.signal);}
    }finally{if(generation.current===epoch){sending.current=false;setUploading(false);setProgress('');uploadAbort.current=null;}}
  }

  const visible=documents.filter(document=>(document.folder||'')===folder);
  const activeFolder=folders.find(item=>item.id===folder);
  async function organize(payload:Record<string,unknown>){
    if(readOnly||organizing||uploading)return;
    setOrganizing(true);setError('');
    const epoch=generation.current;
    try{
      const response=await fetch('/api/documents',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({machine,...payload})});
      const data=await response.json() as {id?:string;error?:string};
      if(response.status===401||response.status===428){onSessionChanged();return;}
      if(!response.ok)throw new Error(data.error||'Modification impossible.');
      if(generation.current!==epoch)return;
      setEditing(null);
      await load();
    }catch(cause){if(generation.current===epoch)setError(cause instanceof Error?cause.message:'Modification impossible.');}
    finally{if(generation.current===epoch)setOrganizing(false);}
  }

  return <section className="panel">
    <h2>Documents et photos</h2>
    <p className="muted">Rangez les notices, schémas et photos de cette machine par dossier.</p>
    <div className="machine-folder-toolbar">
      <label>Dossier affiché<select value={folder} disabled={uploading||organizing} onChange={event=>{setFolder(event.target.value);setEditing(null);}}>
        <option value="">Sans dossier</option>{folders.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      {!readOnly&&<button type="button" disabled={organizing||uploading} onClick={()=>{setFolderName('');setEditing('create-folder');}}><Folder size={16}/>Nouveau dossier</button>}
      {!readOnly&&activeFolder&&<button type="button" disabled={organizing||uploading} onClick={()=>{setFolderName(activeFolder.name);setEditing('rename-folder');}}>Renommer</button>}
    </div>
    {!readOnly&&editing&&<form className="machine-folder-toolbar" onSubmit={event=>{event.preventDefault();void organize({action:editing,id:folder,name:folderName});}}>
      <label>Nom du dossier<input required maxLength={80} value={folderName} onChange={event=>setFolderName(event.target.value)}/></label>
      <button disabled={organizing||uploading||!folderName.trim()}>Enregistrer</button>
      <button type="button" onClick={()=>setEditing(null)}>Annuler</button>
    </form>}
    {!readOnly && <form className="document-upload" onSubmit={upload}>
      <label htmlFor="machine-pdf">Choisir des PDF ou des photos <small>50 Mo maximum par fichier</small></label>
      <input id="machine-pdf" ref={input} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.gif" disabled={uploading}
        onChange={event=>selectFiles(event.target.files)}/>
      <button className="primary" disabled={!pending.length || uploading || organizing}><Upload size={17}/>{uploading?'Envoi en cours…':'Ajouter les fichiers ('+pending.length+')'}</button>
      {!!items.length&&<ul className="document-upload-list">{items.map(item=><li key={item.id}><span><strong>{item.file.name}</strong><small>{(item.file.size/1024/1024).toLocaleString('fr-FR',{maximumFractionDigits:2})} Mo · {item.status==='done'?'Ajouté':item.status==='uploading'?'En cours':item.status==='queued'?'Prêt à envoyer':item.status==='invalid'?'Non accepté':'Échec — réessayez'}</small>{item.error&&<small className="red">{item.error}</small>}</span>{!uploading&&item.status!=='done'&&<button type="button" aria-label={'Retirer '+item.file.name} onClick={()=>setItems(current=>current.filter(i=>i.id!==item.id))}>Retirer</button>}</li>)}</ul>}
      {progress&&<p role="status" aria-live="polite">{progress}</p>}
    </form>}
    {error && <p role="alert" className="error">{error}</p>}
    {notice && <p role="status" className="document-notice">{notice}</p>}
    {loading ? <p>Chargement des documents…</p> : visible.length === 0 ? <div className="empty">Aucun fichier dans cet emplacement.</div> :
      <div className="table-wrap"><table>
        <thead><tr><th>Document</th><th>Ajouté par</th><th>Date</th><th>Actions</th></tr></thead>
        <tbody>{visible.map(document => <tr key={document.id}>
          <td><div className="document-name">{document.content_type?.startsWith('image/')?<ImageIcon size={19}/>:<FileText size={19}/>}<strong>{document.name}</strong></div><small>{(document.size / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} Mo</small></td>
          <td>{document.actor}</td><td>{new Date(document.created).toLocaleDateString('fr-FR')}</td>
          <td><div className="actions"><a href={`/api/documents/${document.id}`} target="_blank" rel="noreferrer">Ouvrir</a>
            <a href={`/api/documents/${document.id}?download=1`}><Download size={15}/>Télécharger</a>
            {!readOnly&&folders.length>0&&<select aria-label={'Déplacer '+document.name} value={document.folder||''} disabled={organizing||uploading} onChange={event=>void organize({action:'move',id:document.id,folder:event.target.value||null})}>
              <option value="">Sans dossier</option>{folders.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
            </select>}</div></td>
        </tr>)}</tbody>
      </table></div>}
  </section>;
}
