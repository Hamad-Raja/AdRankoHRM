import {useEffect,useId,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
function ImagePreview({file}){
  const image=useRef(null),supported=Boolean(file&&['image/png','image/jpeg'].includes(file.type));
  useEffect(()=>{const element=image.current;if(!supported||!element)return;const url=URL.createObjectURL(file);element.src=url;return()=>{element.removeAttribute('src');URL.revokeObjectURL(url);};},[file,supported]);
  return supported?<img ref={image} alt="Selected CNIC copy preview" className="max-h-36 max-w-full rounded-lg border border-border object-contain"/>:null;
}
const MAX_BYTES=5*1024*1024;
export default function CnicCopyFields({files,onChange,disabled=false}){
  const id=useId(),inputs=useRef({}),[errors,setErrors]=useState({});
  function select(side,file){
    if(!file)return;
    let error='';
    if(!file.size||file.size>MAX_BYTES)error='Choose a non-empty file up to 5 MiB.';
    else if(!['image/png','image/jpeg','application/pdf'].includes(file.type))error='Choose PNG, JPG/JPEG or PDF. TXT is not supported for CNIC copies.';
    setErrors(old=>({...old,[side]:error}));if(!error)onChange(side,{file,uploadId:crypto.randomUUID(),status:'pending'});
  }
  return <fieldset disabled={disabled} className="min-w-0 space-y-3 rounded-xl border border-border p-4"><legend className="px-1 text-sm font-semibold">CNIC copy (Optional)</legend><p className="text-xs text-muted-foreground">PNG or JPG/JPEG images (up to 4 million pixels), or static unencrypted PDFs (up to 20 pages; no forms, scripts or attachments). Maximum 5 MiB per file. Private to HR/Admin.</p><div className="grid min-w-0 gap-4 sm:grid-cols-2">{['front','back'].map(side=>{const entry=files[side],label=side==='front'?'Front':'Back',locked=disabled||entry?.status==='saved'||entry?.uncertain;return <div key={side} className="min-w-0 space-y-2"><label htmlFor={id+side} className="block text-sm font-medium">{label}</label><input ref={node=>{inputs.current[side]=node;}} id={id+side} aria-label={'CNIC '+label} aria-describedby={[id+side+'-status',(errors[side]||entry?.error)&&id+side+'-error'].filter(Boolean).join(' ')} aria-invalid={Boolean(errors[side]||entry?.error)} tabIndex={-1} type="file" accept="image/png,image/jpeg,application/pdf,.png,.jpg,.jpeg,.pdf" className="sr-only" disabled={locked} onChange={event=>{select(side,event.target.files?.[0]);event.target.value='';}}/><p id={id+side+'-status'} className="break-all text-sm text-muted-foreground">{entry?.file.name||'No file selected'}{entry?.status==='saved'?' - Saved':''}</p>{entry&&<><p className="text-xs text-muted-foreground">{entry.file.type==='application/pdf'?'PDF':entry.file.type==='image/jpeg'?'JPEG':'PNG'}</p><ImagePreview key={entry.uploadId} file={entry.file}/></>}<div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={locked} onClick={()=>inputs.current[side]?.click()}>{entry?'Replace':'Choose'} {label.toLowerCase()}</Button>{entry&&<Button type="button" variant="outline" size="sm" disabled={locked} onClick={()=>{setErrors(old=>({...old,[side]:''}));onChange(side,null);}}>Remove {label.toLowerCase()}</Button>}</div>{(errors[side]||entry?.error)&&<p id={id+side+'-error'} role="alert" className="text-sm text-destructive">{errors[side]||entry.error}</p>}{entry?.uncertain&&<p className="text-xs text-muted-foreground">The upload may already be saved. Retry this same upload to verify it before replacing or removing it.</p>}</div>;})}</div></fieldset>;
}
