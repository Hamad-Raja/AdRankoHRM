import {useEffect,useState} from 'react';
import {Button} from '@/components/ui/button';
import {ThemedSelect} from '@/components/ui/themed-select';
import {payrollRequest} from '@/services/payroll.service';
import {usePayrollResource} from './use-payroll-resource';
import {PayrollField} from './payroll-fields';
import {inputClass} from './payroll-format';
import {BankDestinationSummary} from './paid-to';
import PaymentProfileFields from './payment-profile-fields';
import {emptyPaymentProfile,paymentProfileErrors,paymentProfilePayload} from './payment-profile-form';
export default function BankPaymentDestination({employeeId,onChange,disabled}){
 const resource=usePayrollResource('/payment-profiles/'+employeeId),profile=resource.data?.profile,version=profile?.version||null;
 const [mode,setMode]=useState(''),[details,setDetails]=useState({...emptyPaymentProfile,preferredMethod:'BANK_TRANSFER'}),[review,setReview]=useState(null),[errors,setErrors]=useState({}),[full,setFull]=useState(null),[error,setError]=useState(null),[loadingFull,setLoadingFull]=useState(false),[refreshing,setRefreshing]=useState(false);
 useEffect(()=>{onChange(null);},[version,onChange]);
 const ready=!resource.loading&&!resource.error&&!!resource.data&&!refreshing,confirmed=Boolean(review&&review.mode===mode&&review.version===version);
 function changeMode(next){setMode(next);setReview(null);setFull(null);setError(null);onChange(null);}
 async function reload(){setMode('');setErrors({});setRefreshing(true);setReview(null);onChange(null);setFull(null);setError(null);try{await resource.reload();}catch(e){setError(e);}finally{setRefreshing(false);}}
 async function reveal(){setLoadingFull(true);setError(null);try{const result=await payrollRequest('/payment-profiles/'+employeeId+'/reveal');if(result.profile?.version!==version){await reload();return;}setFull(result.profile);}catch(e){setError(e);}finally{setLoadingFull(false);}}
 function confirm(checked){setReview(null);onChange(null);if(!checked||!ready||!mode)return;const invalid=mode==='ONE_TIME'?paymentProfileErrors(details):{};setErrors(invalid);if(Object.keys(invalid).length)return;if(mode==='PROFILE'&&profile?.preferredMethod!=='BANK_TRANSFER')return;setReview({mode,version});onChange({mode,profileVersion:version,confirmed:true,...(mode==='ONE_TIME'?{details:paymentProfilePayload(details)}:{})});}
 return <section aria-label="Bank payment destination" className="min-w-0 space-y-4 rounded-xl border border-border p-4 sm:col-span-2">
 <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Account actually paid</h3><Button type="button" size="sm" variant="outline" disabled={disabled||refreshing} onClick={()=>void reload()}>Reload account details</Button></div>
 {resource.loading||refreshing?<p role="status">Loading payment account...</p>:resource.error?<div role="alert"><p>{resource.error.message}</p><Button type="button" variant="outline" onClick={()=>void reload()}>Retry account details</Button></div>:<>
 <PayrollField label="Payment destination"><ThemedSelect className={inputClass} required disabled={disabled||!ready} value={mode} onChange={e=>changeMode(e.target.value)}><option value="">Select the destination actually paid</option>{profile?.preferredMethod==='BANK_TRANSFER'&&<option value="PROFILE">Saved bank account</option>}<option value="ONE_TIME">One-time bank account</option><option value="NOT_RECORDED">Account details not recorded</option></ThemedSelect></PayrollField>
 {mode==='PROFILE'&&profile?.preferredMethod==='BANK_TRANSFER'&&<><BankDestinationSummary details={full?.version===version?full:profile}/><Button type="button" variant="outline" size="sm" disabled={disabled||loadingFull} onClick={()=>void reveal()}>{loadingFull?'Loading identifiers...':'Review full account identifiers'}</Button>{profile.note&&<p className="text-sm">{profile.note}</p>}</>}
 {mode==='ONE_TIME'&&<><p className="text-xs text-muted-foreground">This destination is for this payment only; the employee payment profile will not change.</p><PaymentProfileFields bankOnly value={details} errors={errors} disabled={disabled||!ready} onChange={next=>{setDetails(next);setReview(null);setErrors({});onChange(null);}}/></>}
 {mode==='NOT_RECORDED'&&<p className="text-sm text-muted-foreground">Bank details not recorded.</p>}
 {review&&review.version!==version&&<p role="alert" className="text-sm text-destructive">Saved payment details changed. Review and confirm the current destination again.</p>}
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={confirmed} disabled={disabled||!ready||!mode} onChange={e=>confirm(e.target.checked)}/><span>{mode==='NOT_RECORDED'?'I confirm that account details are not recorded for this external payment.':'I confirm this is the account actually paid.'}</span></label>
 <p className="text-xs text-muted-foreground">Account formats are not proof of ownership or bank verification.</p>
 </>}{error&&<p role="alert" className="text-sm text-destructive">{error.message}</p>}
 </section>;
}
