import {useEffect,useRef,useState} from 'react';
import {Menu} from '@base-ui/react/menu';
import {ChevronDown,Download} from 'lucide-react';
import {Button} from './button';

export function ExportMenu({disabled,busy,busyLabel='Exporting…',onExport}){
 const trigger=useRef(null),selecting=useRef(false);
 const [container,setContainer]=useState(null),[open,setOpen]=useState(false);
 useEffect(()=>setContainer(trigger.current?.closest('dialog')||document.body),[]);
 useEffect(()=>{
  const dialog=trigger.current?.closest('dialog');if(!open||!dialog)return;
  const cancel=event=>{event.preventDefault();event.stopPropagation();setOpen(false);trigger.current?.focus();};
  dialog.addEventListener('cancel',cancel,true);return()=>dialog.removeEventListener('cancel',cancel,true);
 },[open]);
 async function select(format){
  if(disabled||busy||selecting.current)return;
  selecting.current=true;
  try{await onExport(format);}finally{selecting.current=false;}
 }
 return <Menu.Root modal={false} open={open} onOpenChange={(next,details)=>{setOpen(next);if(details.reason==='escape-key'){details.event.preventDefault();details.event.stopPropagation();}}}>
  <Menu.Trigger ref={trigger} disabled={disabled||busy} render={<Button variant="outline"/>}><Download aria-hidden="true"/>{busy?busyLabel:'Export'}<ChevronDown aria-hidden="true" className="size-4"/></Menu.Trigger>
  {container&&<Menu.Portal container={container}><Menu.Positioner positionMethod="fixed" align="end" sideOffset={6} collisionPadding={12} className="z-50 max-w-[calc(100vw-1.5rem)]"><Menu.Popup className="min-w-44 max-h-[var(--available-height)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-card p-2 text-foreground shadow-xl outline-none">
   {[['xlsx','Excel (.xlsx)'],['csv','CSV (.csv)']].map(([format,label])=><Menu.Item key={format} disabled={disabled||busy} onClick={()=>void select(format)} className="cursor-pointer rounded-lg px-3 py-2 text-sm outline-none data-highlighted:bg-primary/15 data-highlighted:text-foreground data-disabled:pointer-events-none data-disabled:opacity-50">{label}</Menu.Item>)}
  </Menu.Popup></Menu.Positioner></Menu.Portal>}
 </Menu.Root>;
}
