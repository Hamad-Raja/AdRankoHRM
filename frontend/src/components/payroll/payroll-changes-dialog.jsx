import {FieldInput} from '@/components/ui/field-input';
import {ThemedSelect} from '@/components/ui/themed-select';
import {useEffect,useRef,useState} from 'react';
import {Calculator,LoaderCircle} from 'lucide-react';
import {useAuth} from '@/context/auth-context';
import {Button} from '@/components/ui/button';
import {payrollRequest} from '@/services/payroll.service';
import Dialog from './payroll-dialog';
import {PayrollField,PayrollFinancialComparison} from './payroll-fields';
import {deductionTypes,earningTypes,inputClass,pkr,readable,adjustmentTotal,preparationMonth} from './payroll-format';
import {Adjustments} from './payroll-draft-dialog';
import {PreparationHeader,AdjustmentSummary,PreparationPreview} from './payroll-preparation-parts';

function SelectedPayrollEditor({row,record,values,changed,busy,onEdit,error,onReload}){
 const {getCsrfToken}=useAuth(),section=useRef(null),pending=useRef(null),panels=useRef({});
 const [preview,setPreview]=useState(null),[previewBusy,setPreviewBusy]=useState(''),[previewError,setPreviewError]=useState(null);
 const input={employeeId:record.employeeId,month:record.month,...values};
 const signature=JSON.stringify({input,version:record.version,salaryVersionId:record.salaryVersionId});
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[signature]);
 const current=preview?.signature===signature?preview.data:null,issue=previewError?.signature===signature?previewError.error:null;
 useEffect(()=>{const panel=panels.current[issue?.details?.field?.split('.')[0]];if(panel)panel.open=true;},[issue]);
 function change(key,value){
  pending.current?.abort();pending.current=null;setPreview(null);setPreviewError(null);setPreviewBusy('');onEdit(key,value);
 }
 async function calculate(){
  if(pending.current)return;
  for(const field of section.current.querySelectorAll('input,select,textarea')){if(field.name!=='reason'&&field.reportValidity&&!field.reportValidity())return;}
  const controller=new AbortController();pending.current=controller;setPreviewBusy(signature);setPreviewError(null);
  try{const data=await payrollRequest('/preview',{method:'POST',body:input,csrfToken:getCsrfToken(),signal:controller.signal});if(!controller.signal.aborted)setPreview({signature,data});}
  catch(error){if(!controller.signal.aborted)setPreviewError({signature,error});}
  finally{if(pending.current===controller){pending.current=null;setPreviewBusy('');}}
 }
 return <section ref={section} aria-label={'Payroll editor - '+record.employeeCode} className="min-w-0 rounded-xl border p-4">
  <fieldset className="min-w-0 space-y-5"><legend className="sr-only">{record.employeeName} · {record.employeeCode}</legend>
  <PreparationHeader employee={{id:record.employeeId,fullName:record.employeeName,employeeCode:record.employeeCode}} monthlyBasic={record.monthlyBasic}/>
  <p className="text-xs text-muted-foreground">Monthly basic shown is the saved draft snapshot. {changed?'Unsaved changes.':'Unchanged.'}</p>
  <section aria-label="Payroll information" className="space-y-3"><h3 className="font-semibold">Pay Calculation Basis</h3><div className="grid min-w-0 gap-4 sm:grid-cols-2">{[['totalPayableDays','Total Payable Days'],['workedDays','Worked Days']].map(([key,label])=><PayrollField key={key} label={label}><FieldInput className={inputClass} name={key} required type="number" inputMode="decimal" step="0.01" min={key==='workedDays'?'0':'0.01'} max="31" value={row[key]} onChange={e=>change(key,e.target.value)}/></PayrollField>)}</div><p className="text-xs text-muted-foreground">Enter up to 31 payable days with at most two decimal places. Attendance does not replace your entered days.</p></section>
  {['earnings','deductions'].map(kind=><details key={kind} ref={node=>{panels.current[kind]=node;}} className="group min-w-0 rounded-xl border border-border"><AdjustmentSummary kind={kind} count={row[kind].length} total={adjustmentTotal(row[kind])}/><div className="border-t border-border p-3"><Adjustments compact kind={kind} items={row[kind]} disabled={busy} onChange={items=>change(kind,items)} error={issue?.details?.field?.startsWith(kind)?issue.message:null}/></div></details>)}
  {issue&&<p role="alert" className="text-sm text-destructive">{issue.message}</p>}
  <PreparationPreview preview={current} showMonth={false} label={'Payroll preview - '+record.employeeCode}><Button type="button" variant="outline" disabled={busy||previewBusy===signature} onClick={()=>void calculate()}>{previewBusy===signature?<LoaderCircle className="animate-spin" aria-hidden="true"/>:<Calculator aria-hidden="true"/>}{previewBusy===signature?'Calculating...':'Calculate preview'}</Button></PreparationPreview>
  <PayrollField label="Reason for Change" hint="Required for payroll audit history."><FieldInput className={inputClass} name="reason" required={changed} maxLength={1000} placeholder="e.g. Worked days corrected from 20 to 22." value={row.reason} onChange={e=>onEdit('reason',e.target.value)}/></PayrollField>
  {error&&<div className="space-y-2"><p role="alert" className="text-sm text-destructive">{error}</p><Button type="button" variant="outline" disabled={busy} onClick={onReload}>Reload saved draft; keep entered edits</Button></div>}
  </fieldset></section>;
}

export default function PayrollChangesDialog({selection,onClose,onSaved}){
 const {getCsrfToken}=useAuth(),guard=useRef(false);
 const editing=selection.mode==='edit';
 const [bases,setBases]=useState(()=>Object.fromEntries(selection.rows.map(row=>[row.record.id,row.record])));
 const [edits,setEdits]=useState(()=>selection.rows.map(row=>({recordId:row.record.id,totalPayableDays:row.record.totalPayableDays,workedDays:row.record.workedDays,earnings:row.record.earnings.map(item=>({...item,key:crypto.randomUUID()})),deductions:row.record.deductions.map(item=>({...item,key:crypto.randomUUID()})),reason:''})));
 const [settled,setSettled]=useState([]),[rowErrors,setRowErrors]=useState({});
 const fields=row=>({totalPayableDays:row.totalPayableDays,workedDays:row.workedDays,earnings:row.earnings.map(({key,...item})=>{void key;return item;}),deductions:row.deductions.map(({key,...item})=>{void key;return item;})});
 const changed=row=>JSON.stringify(fields(row))!==JSON.stringify(fields(bases[row.recordId]));
 async function reloadFailed(id){if(guard.current)return;guard.current=true;setBusy(true);try{const fresh=await payrollRequest('/'+id);if(fresh.status!=='DRAFT')throw new Error('This payroll is no longer an editable draft.');setBases(old=>({...old,[id]:fresh}));setKeys(old=>({...old,[id]:crypto.randomUUID()}));setRowErrors(old=>({...old,[id]:'Saved version reloaded. Your entered values are retained; review them against the latest record before saving.'}));}catch(e){setError(e);}finally{guard.current=false;setBusy(false);}}
 function edit(id,key,value){setEdits(old=>old.map(row=>row.recordId===id?{...row,[key]:value}:row));}
 const [kind,setKind]=useState('ADD_EARNING'),[type,setType]=useState('BONUS'),[title,setTitle]=useState(''),[amount,setAmount]=useState(''),[reason,setReason]=useState('');
 const [keys,setKeys]=useState(()=>Object.fromEntries(selection.rows.map(row=>[row.record.id,crypto.randomUUID()])));
 const [review,setReview]=useState(null),[result,setResult]=useState(null),[pending,setPending]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(null),[uncertain,setUncertain]=useState(false);
 async function request(apply){
  if(guard.current)return;guard.current=true;setBusy(true);setError(null);
  const body=apply?pending:{month:selection.month,items:selection.rows.filter(row=>!settled.includes(row.record.id)&&(!editing||changed(edits.find(item=>item.recordId===row.record.id)))).map(row=>({recordId:row.record.id,operationKey:keys[row.record.id],expectedVersion:bases[row.record.id].version,expectedSalaryVersionId:bases[row.record.id].salaryVersionId,...(editing?{kind:'EDIT',...fields(edits.find(item=>item.recordId===row.record.id)),reason:edits.find(item=>item.recordId===row.record.id).reason}:{kind,adjustment:{type,label:title,amount},reason})}))};
  try{if(!body?.items.length)throw new Error('No changed drafts to review.');const data=await payrollRequest('/changes/'+(apply?'apply':'preview'),{method:'POST',body,csrfToken:getCsrfToken()});
   if(apply){setUncertain(false);setResult(data);setRowErrors(Object.fromEntries(data.results.filter(row=>row.outcome==='FAILED').map(row=>[row.recordId,row.reason])));setSettled(old=>[...new Set([...old,...data.results.filter(row=>['CREATED','SKIPPED','UNCHANGED'].includes(row.outcome)).map(row=>row.recordId)])]);await onSaved();}else{setReview(data);setPending({...body,items:body.items.filter(item=>data.results.some(row=>row.recordId===item.recordId&&row.outcome==='READY')).map(item=>({...item,previewHash:data.results.find(row=>row.recordId===item.recordId).previewHash}))});}
  }catch(e){setError(e);if(apply&&(!e.status||e.status>=500))setUncertain(true);}finally{guard.current=false;setBusy(false);}
 }
 return <Dialog title={result?(editing?'Draft edit results':'Adjustment results'):review?(editing?'Review draft edits':'Review draft adjustments'):(editing?'Edit selected drafts':'Add earning/deduction to all')} description={(editing?preparationMonth(selection.month):selection.month)+' · '+selection.rows.length+' selected drafts'} wide busy={busy} error={error} uncertain={uncertain} onReload={()=>request(true)} recoveryLabel="Retry same operation safely" recoveryDescription="A save may already have completed. Retry this exact operation to recover its durable result without adding duplicate items." onClose={onClose} returnFocus={selection.opener} dirty={!result&&(editing?edits.some(changed):!!(title||amount||reason))}>
 {close=><form className="flex min-h-0 flex-col overflow-hidden" onInvalidCapture={editing?event=>{const details=event.target.closest('details');if(details)details.open=true;}:undefined} onSubmit={e=>{e.preventDefault();void request(!!review);}}><div className="min-h-0 space-y-4 overflow-y-auto pb-4">
 <p className="rounded-xl border bg-primary/5 p-3 text-sm">{editing?'Each employee has independent day values and named items. Unchanged rows are excluded.':'The same new item and amount will be added to every selected employee. Existing items remain unchanged.'} This does not approve payroll, record payment or revise permanent salary.</p>
 {!editing&&<section aria-label="Selected employees" className="space-y-2 rounded-xl border p-3 text-sm"><p className="font-medium">{selection.rows.length} selected employees</p><ul className="grid gap-2 sm:grid-cols-2">{selection.rows.map(row=><li key={row.record.id} className="break-words">{row.employee.fullName} · {row.employee.employeeCode}</li>)}</ul><p>Amount per employee: {pkr(amount)} · Total to {kind==='ADD_EARNING'?'add':'deduct'} across selection: {adjustmentTotal(selection.rows.map(()=>({amount})))}</p><p className="text-xs text-muted-foreground">Selection total before validation. The reviewed financial impact below excludes failed groups.</p></section>}
 {!review?(editing?<fieldset disabled={busy} className="space-y-4">{edits.filter(row=>!settled.includes(row.recordId)).map(row=><SelectedPayrollEditor key={row.recordId} row={row} record={bases[row.recordId]} values={fields(row)} changed={changed(row)} busy={busy} onEdit={(key,value)=>edit(row.recordId,key,value)} error={rowErrors[row.recordId]} onReload={()=>void reloadFailed(row.recordId)}/>)}</fieldset>:<fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2"><PayrollField label="Adjustment"><ThemedSelect className={inputClass} value={kind} onChange={e=>{setKind(e.target.value);setType(e.target.value==='ADD_EARNING'?'BONUS':'OTHER');}}><option value="ADD_EARNING">Add earning</option><option value="ADD_DEDUCTION">Add deduction</option></ThemedSelect></PayrollField><PayrollField label="Category"><ThemedSelect className={inputClass} value={type} onChange={e=>setType(e.target.value)}>{(kind==='ADD_EARNING'?earningTypes:deductionTypes).map(value=><option key={value} value={value}>{readable(value)}</option>)}</ThemedSelect></PayrollField><PayrollField label="Title"><FieldInput className={inputClass} required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></PayrollField><PayrollField label="Amount per employee (PKR)"><FieldInput className={inputClass} required inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></PayrollField><div className="sm:col-span-2"><PayrollField label="Audit reason"><FieldInput className={inputClass} required maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></PayrollField></div></fieldset>):<>
 {!editing&&<p className="text-sm">{readable(kind)}: {title} · {pkr(amount)} per employee. {reason}</p>}
 <div className="overflow-x-auto rounded-xl border"><table className="w-full min-w-[32rem] text-left text-sm"><thead className="border-b bg-muted/40"><tr>{['Employee','Before net','After net','Result'].map(label=><th className="p-3" key={label}>{label}</th>)}</tr></thead><tbody className="divide-y">{(result||review).results.map(row=><tr key={row.recordId}><th className="p-3 text-left font-medium">{selection.rows.find(item=>item.record.id===row.recordId)?.employee.fullName}<PayrollFinancialComparison before={row.before} after={row.after}/></th><td className="p-3">{row.before?pkr(row.before.netPay):'—'}</td><td className="p-3">{row.after?pkr(row.after.netPay):'—'}</td><td className="max-w-xs break-words p-3">{editing&&row.outcome==='CREATED'?'Saved':readable(row.outcome)}{row.reason&&': '+row.reason}</td></tr>)}</tbody></table></div>
 <p className="text-sm">Reviewed net total: {pkr(review.totals.before)} → {pkr(review.totals.after)}. Impact: {pkr(review.totals.impact)}.</p><p className="text-sm text-muted-foreground">Failed groups are excluded. Saving rechecks each draft independently. Retries use the same durable operation identity.</p>
 {result&&<p role="status" className="text-sm">{result.created} {editing?'Saved':'Created'} · {result.skipped} Skipped · {result.failed} Failed</p>}</>}
 </div><footer className="flex shrink-0 flex-wrap justify-end gap-3 border-t pt-4"><Button type="button" variant="outline" disabled={busy} onClick={close}>{result?'Close':'Cancel'}</Button>{review&&!result&&<Button type="button" variant="outline" disabled={busy||uncertain} onClick={()=>{setReview(null);setPending(null);}}>Change inputs</Button>}{!result&&<Button disabled={busy||(review&&!pending?.items.length)} type="submit">{busy?'Working...':review?'Confirm reviewed changes':'Review changes'}</Button>}{result?.failed>0&&editing&&<Button type="button" variant="outline" disabled={busy} onClick={()=>{setResult(null);setReview(null);setPending(null);}}>Correct failed edits</Button>}{result?.failed>0&&<Button disabled={busy} type="button" onClick={()=>void request(true)}>Retry same operation</Button>}</footer></form>}
 </Dialog>;
}
