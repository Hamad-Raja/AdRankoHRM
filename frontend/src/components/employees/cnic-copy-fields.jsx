import {useId,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
const MAX_BYTES=5*1024*1024;
export default function CnicCopyFields({files,onChange,disabled=false}){
  const id=useId(),inputs=useRef({}),[errors,setErrors]=useState({});
  function select(side,file){
    if(!file)return;
    let error='';
    if(!file.size||file.size>MAX_BYTES)error='Choose a non-empty file up to 5 MiB.';
    else if(!['image/png','text/plain'].includes(file.type))error='Only validated PNG or UTF-8 TXT files are supported. JPG and PDF are not supported.';
    setErrors(old=>({...old,[side]:error}));if(!error)onChange(side,{file,uploadId:crypto.randomUUID(),status:'pending'});
  }
  return <fieldset disabled={disabled} className="min-w-0 space-y-3 rounded-xl border border-border p-4"><legend className="px-1 text-sm font-semibold">CNIC copy (Optional)</legend><p className="text-xs text-muted-foreground">Plain non-interlaced 8-bit RGB/RGBA PNG (up to 4 million pixels, no metadata/animation) or UTF-8 TXT. Maximum 5 MiB per file. Private to HR/Admin. JPG/PDF are not supported.</p><div className="grid min-w-0 gap-4 sm:grid-cols-2">{['front','back'].map(side=>{const entry=files[side],label=side==='front'?'Front':'Back',locked=disabled||entry?.status==='saved'||entry?.uncertain;return <div key={side} className="min-w-0 space-y-2"><label htmlFor={id+side} className="block text-sm font-medium">{label}</label><input ref={node=>{inputs.current[side]=node;}} id={id+side} aria-label={'CNIC '+label} aria-describedby={[id+side+'-status',(errors[side]||entry?.error)&&id+side+'-error'].filter(Boolean).join(' ')} aria-invalid={Boolean(errors[side]||entry?.error)} tabIndex={-1} type="file" accept="image/png,text/plain,.png,.txt" className="sr-only" disabled={locked} onChange={event=>{select(side,event.target.files?.[0]);event.target.value='';}}/><p id={id+side+'-status'} className="break-all text-sm text-muted-foreground">{entry?.file.name||'No file selected'}{entry?.status==='saved'?' - Saved':''}</p><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={locked} onClick={()=>inputs.current[side]?.click()}>{entry?'Replace':'Choose'} {label.toLowerCase()}</Button>{entry&&<Button type="button" variant="outline" size="sm" disabled={locked} onClick={()=>{setErrors(old=>({...old,[side]:''}));onChange(side,null);}}>Remove {label.toLowerCase()}</Button>}</div>{(errors[side]||entry?.error)&&<p id={id+side+'-error'} role="alert" className="text-sm text-destructive">{errors[side]||entry.error}</p>}{entry?.uncertain&&<p className="text-xs text-muted-foreground">The upload may already be saved. Retry this same upload to verify it before replacing or removing it.</p>}</div>;})}</div></fieldset>;
}
