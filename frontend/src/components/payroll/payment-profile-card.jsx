import {useRef,useState} from 'react';
import {useAuth} from '@/context/auth-context';
import {Button} from '@/components/ui/button';
import {payrollRequest} from '@/services/payroll.service';
import {usePayrollResource} from './use-payroll-resource';
import Dialog from './payroll-dialog';
import PaymentProfileFields from './payment-profile-fields';
import {BankDestinationSummary} from './paid-to';
import {emptyPaymentProfile,paymentProfileErrors,paymentProfilePayload} from './payment-profile-form';
function Editor({employeeId,resource,onClose}){
 const {getCsrfToken}=useAuth(),[value,setValue]=useState(null),[error,setError]=useState(null),[errors,setErrors]=useState({}),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[dirty,setDirty]=useState(false),version=useRef(null),lock=useRef(false);
 const detail=usePayrollResource('/payment-profiles/'+employeeId+'/reveal');
 const effective=value||{...emptyPaymentProfile,...Object.fromEntries(Object.entries(detail.data?.profile||{}).filter(([k])=>k in emptyPaymentProfile).map(([k,v])=>[k,v||'']))};
 async function save(e){e.preventDefault();if(lock.current||uncertain||detail.loading||detail.error)return;const invalid=paymentProfileErrors(effective);setErrors(invalid);if(Object.keys(invalid).length)return;lock.current=true;setBusy(true);setError(null);try{await payrollRequest('/payment-profiles/'+employeeId,{method:'PUT',csrfToken:getCsrfToken(),body:{expectedVersion:version.current??detail.data?.profile?.version??null,details:paymentProfilePayload(effective)}});await resource.reload();onClose();}catch(e){setError(e);setUncertain(!e.status||e.status>=500||e.status===409);}finally{lock.current=false;setBusy(false);}}
 async function reload(){setValue(null);setDirty(false);version.current=null;setError(null);try{await detail.reload();await resource.reload();setUncertain(false);}catch(e){setError(e);}}
 return <Dialog title="Salary payment details" description="Private HR/Admin account details. Format validation does not verify bank ownership." busy={busy} dirty={dirty} uncertain={uncertain} error={error} onReload={reload} onClose={onClose} confirmDiscard>{close=><form onSubmit={save} className="flex min-h-0 flex-col overflow-hidden"><div className="min-h-0 overflow-y-auto pb-5">{detail.loading?<p role="status">Loading payment details...</p>:detail.error?<div role="alert"><p>{detail.error.message}</p><Button type="button" variant="outline" onClick={()=>void reload()}>Retry payment details</Button></div>:<PaymentProfileFields value={effective} errors={errors} disabled={busy||uncertain} onChange={next=>{if(!dirty)version.current=detail.data?.profile?.version??null;setValue(next);setDirty(true);setErrors({});}}/>}</div><footer className="flex shrink-0 justify-end gap-3 border-t border-border pt-4"><Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button><Button type="submit" disabled={busy||uncertain||detail.loading||!!detail.error}>{busy?'Saving...':'Save payment details'}</Button></footer></form>}</Dialog>;
}
export default function PaymentProfileCard({employeeId}){
 const {user}=useAuth(),allowed=['ADMIN','HR'].includes(user.role),resource=usePayrollResource(allowed?'/payment-profiles/'+employeeId:null),[editing,setEditing]=useState(false),profile=resource.data?.profile;
 if(!allowed)return null;
 return <section aria-label="Salary payment details" className="space-y-4 border-t border-border p-5 sm:p-6"><h3 className="font-semibold">Salary payment details</h3>{resource.loading?<p role="status">Loading payment details...</p>:resource.error?<div role="alert" className="space-y-2"><p>{resource.error.message}</p><Button variant="outline" onClick={()=>void resource.reload().catch(()=>{})}>Retry payment details</Button></div>:<>{!profile?<p className="text-sm text-muted-foreground">Payment details not added.</p>:<><p className="text-sm">Preferred payment method: {profile.preferredMethod==='CASH'?'Cash':'Bank transfer'}</p>{profile.preferredMethod==='BANK_TRANSFER'&&<BankDestinationSummary details={profile}/>}</>}<Button variant="outline" onClick={()=>setEditing(true)}>{profile?'Edit payment details':'Add payment details'}</Button></>}{editing&&<Editor employeeId={employeeId} resource={resource} onClose={()=>setEditing(false)}/>}</section>;
}
