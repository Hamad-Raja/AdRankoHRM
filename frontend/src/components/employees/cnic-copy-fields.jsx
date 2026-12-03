import {cn} from '@/lib/utils';
import {fieldAppearance} from '@/components/ui/field-styles';
import {useEffect,useId,useRef,useState} from 'react';
import {Paperclip,Upload,X} from 'lucide-react';
import {inputClass} from '@/components/payroll/payroll-format';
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
  return <fieldset disabled={disabled} className="min-w-0 space-y-2">
    <legend className="sr-only">CNIC copy (Optional)</legend>
    <div className="grid min-w-0 gap-4 sm:grid-cols-2">{['front','back'].map(side=>{
      const entry=files[side],label=side==='front'?'Front':'Back',locked=disabled||entry?.status==='saved'||entry?.uncertain;
      return <div key={side} className="min-w-0 space-y-2">
        <label htmlFor={id+side} className="block text-sm font-medium">CNIC {side} <span className="font-normal text-muted-foreground">(Optional)</span></label>
        <input ref={node=>{inputs.current[side]=node;}} id={id+side} aria-label={'CNIC '+label} aria-describedby={[id+'-formats',id+side+'-status',(errors[side]||entry?.error)&&id+side+'-error'].filter(Boolean).join(' ')} aria-invalid={Boolean(errors[side]||entry?.error)} tabIndex={-1} type="file" accept="image/png,image/jpeg,application/pdf,.png,.jpg,.jpeg,.pdf" className="sr-only" disabled={locked} onChange={event=>{select(side,event.target.files?.[0]);event.target.value='';}}/>
        <div className={cn(inputClass,fieldAppearance,'flex items-center gap-2 has-focus-visible:border-ring has-focus-visible:ring-2 has-focus-visible:ring-ring/30',locked&&'opacity-60')}>
          <button type="button" disabled={locked} aria-label={(entry?'Replace ':'Choose ')+side} title={entry?'Replace '+label:undefined} aria-describedby={[id+'-formats',id+side+'-status',(errors[side]||entry?.error)&&id+side+'-error'].filter(Boolean).join(' ')} className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed" onClick={()=>inputs.current[side]?.click()}>
            <Paperclip aria-hidden="true" className="size-4 shrink-0 text-muted-foreground"/>
            <span id={id+side+'-status'} title={entry?.file.name} className={`min-w-0 flex-1 truncate ${entry?'':'text-muted-foreground'}`}>{entry?.file.name||'Choose file'}</span>
            <Upload aria-hidden="true" className="size-4 shrink-0 text-muted-foreground"/>
          </button>
          {entry&&<Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={'Remove '+side} title={'Remove '+label} disabled={locked} onClick={()=>{setErrors(old=>({...old,[side]:''}));onChange(side,null);}}><X aria-hidden="true" className="size-4"/></Button>}
        </div>
        {entry&&<><p className="text-xs text-muted-foreground">{entry.file.type==='application/pdf'?'PDF':entry.file.type==='image/jpeg'?'JPEG':'PNG'}{entry.status==='saved'?' - Saved':''}</p><ImagePreview key={entry.uploadId} file={entry.file}/></>}
        {(errors[side]||entry?.error)&&<p id={id+side+'-error'} role="alert" className="text-sm text-destructive">{errors[side]||entry.error}</p>}
        {entry?.uncertain&&<p className="text-xs text-muted-foreground">The upload may already be saved. Retry this same upload to verify it before replacing or removing it.</p>}
      </div>;
    })}</div>
    <p id={id+'-formats'} className="text-xs text-muted-foreground">PNG, JPG/JPEG or PDF &middot; Up to 5 MiB each &middot; HR/Admin only</p>
  </fieldset>;
}
