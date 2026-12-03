import {useEffect,useState} from 'react';
import {ChevronDown,Copy,Landmark} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {usePayrollResource} from './use-payroll-resource';
import PaymentProfileFields from './payment-profile-fields';
import {emptyPaymentProfile,paymentProfileErrors,paymentProfilePayload,paymentRelationships} from './payment-profile-form';

function Identifier({label,value,disabled}){
 const [feedback,setFeedback]=useState('');
 if(!value)return null;
 async function copy(){setFeedback('');try{await navigator.clipboard.writeText(value);setFeedback('Copied');}catch{setFeedback('Unable to copy. Select the text and copy it manually.');}}
 return <div className="min-w-0 space-y-1"><div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-border bg-background/60 px-3 py-2"><span className="text-xs text-muted-foreground">{label}</span><span className="min-w-0 flex-1 select-text text-sm [overflow-wrap:anywhere]">{value}</span><Button type="button" size="sm" variant="outline" aria-label={'Copy '+label} disabled={disabled} onClick={()=>void copy()}><Copy aria-hidden="true" className="size-3.5"/>Copy</Button></div><p role="status" aria-live="polite" className="text-xs text-muted-foreground">{feedback}</p></div>;
}
export default function BankPaymentDestination(props){return <Destination key={props.employeeId} {...props}/>;}
function Destination({employeeId,onChange,disabled}){
 const resource=usePayrollResource('/payment-profiles/'+employeeId+'/reveal'),profile=resource.data?.profile,version=profile?.version||null;
 const [choice,setChoice]=useState(''),[details,setDetails]=useState({...emptyPaymentProfile,preferredMethod:'BANK_TRANSFER'}),[review,setReview]=useState(null),[errors,setErrors]=useState({}),[error,setError]=useState(null),[refreshing,setRefreshing]=useState(false);
 const hasBank=profile?.preferredMethod==='BANK_TRANSFER',mode=choice||(hasBank?'PROFILE':''),ready=!resource.loading&&!resource.error&&!!resource.data&&!refreshing;
 const confirmed=Boolean(ready&&review&&review.mode===mode&&review.version===version);
 useEffect(()=>{onChange(null);return ()=>onChange(null);},[employeeId,version,onChange]);
 function changeMode(next){setChoice(next);setReview(null);setErrors({});onChange(null);}
 async function reload(){setRefreshing(true);setReview(null);onChange(null);setError(null);try{await resource.reload();setChoice('');}catch(e){setError(e);}finally{setRefreshing(false);}}
 function confirm(checked){setReview(null);onChange(null);if(!checked||!ready||!mode)return;const invalid=mode==='ONE_TIME'?paymentProfileErrors(details):{};setErrors(invalid);if(Object.keys(invalid).length)return;if(mode==='PROFILE'&&!hasBank)return;setReview({mode,version});onChange({mode,profileVersion:version,confirmed:true,...(mode==='ONE_TIME'?{details:paymentProfilePayload(details)}:{})});}
 return <section aria-label="Bank payment destination" className="min-w-0 space-y-3 sm:col-span-2">
 <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-sm font-semibold"><Landmark aria-hidden="true" className="size-4 text-primary"/>Saved bank account</h3><Button type="button" size="sm" variant="outline" disabled={disabled||refreshing||resource.loading} onClick={()=>void reload()}>Reload account details</Button></div>
 {resource.loading||refreshing?<p role="status">Loading payment account...</p>:resource.error?<div role="alert"><p>{resource.error.message}</p><Button type="button" variant="outline" onClick={()=>void reload()}>Retry account details</Button></div>:<>
 {hasBank&&mode==='PROFILE'?<div className="min-w-0 space-y-3 rounded-xl border border-primary/40 bg-primary/5 p-3"><p className="text-xs font-medium text-primary">Using saved bank account</p><dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-3">{[['Bank',profile.bankName],['Account title',profile.accountTitle],['Relationship',paymentRelationships.find(([key])=>key===profile.belongsTo)?.[1]+(profile.relationshipDescription?' - '+profile.relationshipDescription:'')]].map(([label,value])=><div className="min-w-0" key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 font-medium [overflow-wrap:anywhere]">{value}</dd></div>)}</dl><Identifier key={profile.accountNumber} label="Account number" value={profile.accountNumber} disabled={disabled}/><Identifier key={profile.iban} label="IBAN" value={profile.iban?.replace(/\s/g,'')} disabled={disabled}/></div>:!hasBank&&<p className="text-sm text-muted-foreground">No saved bank account</p>}
 <Button type="button" size="sm" variant="ghost" aria-expanded={mode==='ONE_TIME'} disabled={disabled||!ready} onClick={()=>changeMode(mode==='ONE_TIME'?(hasBank?'PROFILE':''):'ONE_TIME')}>{hasBank?'Paid to a different account?':'Enter one-time bank account'}<ChevronDown aria-hidden="true" className={mode==='ONE_TIME'?'size-4 rotate-180':'size-4'}/></Button>
 {mode==='ONE_TIME'&&<div className="min-w-0 space-y-3 rounded-xl border border-border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-medium">Using one-time bank account</h4>{hasBank&&<Button type="button" size="sm" variant="outline" disabled={disabled} onClick={()=>changeMode('PROFILE')}>Use saved account</Button>}</div><p className="text-xs text-muted-foreground">For this payment only. The employee payment profile will not change.</p><PaymentProfileFields bankOnly value={details} errors={errors} disabled={disabled||!ready} onChange={next=>{setDetails(next);setReview(null);setErrors({});onChange(null);}}/></div>}
 {mode==='NOT_RECORDED'?<div className="space-y-2 rounded-lg border border-border p-3"><p className="text-sm">Account details not recorded for this payment.</p>{hasBank&&<Button type="button" size="sm" variant="outline" disabled={disabled} onClick={()=>changeMode('PROFILE')}>Use saved account</Button>}</div>:<Button type="button" size="sm" variant="ghost" disabled={disabled||!ready} onClick={()=>changeMode('NOT_RECORDED')}>Account details not recorded</Button>}
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={confirmed} disabled={disabled||!ready||!mode} onChange={e=>confirm(e.target.checked)}/><span>{mode==='NOT_RECORDED'?'I confirm that account details are not recorded for this external payment.':'I confirm payment was made to this account.'}</span></label>
 <p className="text-xs text-muted-foreground">Account formats are not proof of ownership or bank verification.</p>
 </>}{error&&<p role="alert" className="text-sm text-destructive">{error.message}</p>}
 </section>;
}
