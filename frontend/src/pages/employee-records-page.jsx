import {ExportMenu} from '@/components/ui/export-menu';
import {FieldInput} from '@/components/ui/field-input';
import {useEffect,useRef,useState} from 'react';
import {Link,useLocation,useNavigationType,useSearchParams} from 'react-router';
import {ArrowLeft,ArrowRight,RefreshCw,Search,UsersRound,UserRound,Clock3,LogOut,List,Plus,ChevronLeft,ChevronRight} from 'lucide-react';
import {useAuth} from '@/context/auth-context';
import {useApiResource} from '@/lib/use-api-resource';
import {searchEmployeeRecords,exportEmployeeRecords,employeeRecordPath,rememberRecordSearch,recallRecordSearch} from '@/services/employee-record.service';
import {Badge} from '@/components/ui/badge';
import {Button,buttonVariants} from '@/components/ui/button';
import {inputClass,readable,calendarDate} from '@/components/payroll/payroll-format';
import {EmploymentBadge,InitialsAvatar} from '@/components/employees/directory-parts';
import {EmploymentSelect} from '@/components/employees/employment-dialog';
import {RecordSummary,RecordHistory,RecordFinances,RecordDocuments,RecordResource,RecordValue,RecordIdentity} from '@/components/employees/employee-record-panels';
const recorded=value=><RecordValue value={value}/>;
const tabs=[['summary','Summary'],['history','Employment History'],['payments','Salary & Payments'],['documents','Documents']];
const statuses=['ACTIVE','PROBATION','NOTICE_PERIOD','SUSPENDED','EXITED','FUTURE_START','NO_EMPLOYMENT','UNKNOWN'];
const validId=value=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value||'');
function RecordBadge({status}){return ['ACTIVE','PROBATION','NOTICE_PERIOD','SUSPENDED','EXITED'].includes(status)?<EmploymentBadge status={status}/>:<Badge variant="outline">{readable(status)}</Badge>;}
export default function EmployeeRecordsPage(){
 const {user,getCsrfToken}=useAuth(),[params,setParams]=useSearchParams(),location=useLocation(),navigationType=useNavigationType();
 const employeeId=validId(params.get('employeeId'))?params.get('employeeId'):null;
 const tab=tabs.some(([key])=>key===params.get('tab'))?params.get('tab'):'summary';
 const page=Math.min(100000,Math.max(1,Number(params.get('page'))||1));
 const pageSize=[5,10,20,50,100].includes(Number(params.get('pageSize')))?Number(params.get('pageSize')):20;
 const status=statuses.includes(params.get('status'))?params.get('status'):'';
 const departmentId=validId(params.get('departmentId'))?params.get('departmentId'):'',teamId=validId(params.get('teamId'))?params.get('teamId'):'';
 const searchKey=location.state?.employeeRecordSearchKey||null,applied=recallRecordSearch(user.id,searchKey);
 const [draft,setDraft]=useState(applied),[draftLocation,setDraftLocation]=useState(location.key),[draftStatus,setDraftStatus]=useState(status),[revision,setRevision]=useState(0),[result,setResult]=useState(null);
 // Restore Back/Forward snapshots without overwriting edits made while a
 // live search's replacement navigation is still rendering.
 if(draftLocation!==location.key){setDraftLocation(location.key);if(navigationType==='POP'){setDraft(applied);setDraftStatus(status);}}
 const tabList=useRef(null),detailHeading=useRef(null),focusEmployee=useRef(null),exportAbort=useRef(null);
 const key=JSON.stringify([searchKey,applied,status,departmentId,teamId,page,pageSize,revision]),filterKey=JSON.stringify([applied,status,departmentId,teamId]);
 const [exportState,setExportState]=useState(null);
 const metadata=useApiResource(employeeId?null:'/employee-records/directory-meta');
 const summary=useApiResource(employeeId?employeeRecordPath(employeeId):null);
 useEffect(()=>{if(employeeId)return;const controller=new AbortController();Promise.resolve().then(()=>{if(!controller.signal.aborted)return searchEmployeeRecords({query:applied,status,departmentId,teamId,page,pageSize},getCsrfToken(),controller.signal);}).then(data=>{if(!controller.signal.aborted)setResult({key,data});}).catch(error=>{if(!controller.signal.aborted)setResult({key,error});});return()=>controller.abort();},[key,applied,status,departmentId,teamId,page,pageSize,employeeId,getCsrfToken]);
 useEffect(()=>()=>exportAbort.current?.abort(),[filterKey,employeeId]);
 useEffect(()=>{if(summary.data?.employee.id===focusEmployee.current){detailHeading.current?.focus();focusEmployee.current=null;}},[summary.data]);
 const current=result?.key===key?result:null,loading=!current;
 function update(changes,replace=false,nextSearchKey=searchKey){const next=new URLSearchParams(window.location.search);for(const [name,value]of Object.entries(changes))if(value===null||value==='')next.delete(name);else next.set(name,String(value));setParams(next,{replace,state:{employeeRecordSearchKey:nextSearchKey}});}
 function search(query,nextStatus){const normalized=query.trim(),live=new URLSearchParams(window.location.search),liveQuery=recallRecordSearch(user.id,window.history.state?.usr?.employeeRecordSearchKey);if(normalized===liveQuery&&nextStatus===(live.get('status')||'')&&Number(live.get('page')||1)===1)return;update({status:nextStatus,page:null,employeeId:null},true,normalized?rememberRecordSearch(user.id,normalized):null);}
 function reset(){setDraft('');setDraftStatus('');setRevision(v=>v+1);update({status:null,departmentId:null,teamId:null,page:null,pageSize:null,employeeId:null},false,null);}
 function department(value){update({departmentId:value,teamId:null,page:null},true);}
 function team(value){const unit=metadata.data?.teams.find(t=>t.id===value);update({teamId:value,departmentId:unit?.departmentId||departmentId,page:null},true);}
 async function exportRows(format='csv'){if(exportState?.key===filterKey&&exportState.busy)return;const controller=new AbortController();exportAbort.current?.abort();exportAbort.current=controller;setExportState({key:filterKey,busy:true});try{await exportEmployeeRecords({query:applied,status,departmentId,teamId},getCsrfToken(),controller.signal,format);if(!controller.signal.aborted)setExportState({key:filterKey});}catch(error){if(!controller.signal.aborted)setExportState({key:filterKey,error:error.message});}}
 const visiblePages=current?.data?[...new Set([1,current.data.page-1,current.data.page,current.data.page+1,current.data.totalPages])].filter(n=>n>0&&n<=current.data.totalPages).sort((a,b)=>a-b):[];
 function select(id){focusEmployee.current=id;update({employeeId:id,periodId:null,historyPage:null,rehirePage:null,paymentPage:null,salaryPage:null,documentPage:null});requestAnimationFrame(()=>detailHeading.current?.focus());}
 function switchTab(value){update({tab:value});}
 function tabKeys(event,index){let next=index;if(event.key==='ArrowRight')next=(index+1)%tabs.length;else if(event.key==='ArrowLeft')next=(index+tabs.length-1)%tabs.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=tabs.length-1;else return;event.preventDefault();switchTab(tabs[next][0]);tabList.current?.querySelectorAll('[role="tab"]')[next]?.focus();}
 return <section className="min-w-0 space-y-5">
  <header className={employeeId?'flex flex-wrap items-start justify-between gap-3':'relative isolate flex flex-wrap items-start justify-between gap-4 overflow-hidden rounded-2xl py-1'}>
   {!employeeId&&<div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-24 -z-10 h-56 w-96 -rotate-25 bg-primary/5"><div className="absolute inset-x-0 bottom-10 h-8 bg-primary/5"/></div>}
   <div className="flex min-w-0 items-start gap-4">{!employeeId&&<span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><UsersRound aria-hidden="true" className="size-6"/></span>}<div className="min-w-0"><h1 className={'text-2xl font-semibold tracking-tight'+(!employeeId?' sm:text-3xl':'')}>Employee Records</h1><p className="mt-2 text-sm text-muted-foreground">{employeeId?'Employment history, recorded payments and documents.':'Search employees and view their complete employment, salary, payment and document records.'}</p></div></div>
   <Button variant="outline" disabled={employeeId?summary.loading:loading} onClick={()=>{setRevision(v=>v+1);if(employeeId)void summary.reload().catch(()=>{});else void metadata.reload().catch(()=>{});}}><RefreshCw aria-hidden="true"/>Refresh records</Button>
  </header>
  {!employeeId&&<>
   <section aria-label="Overall employee totals" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[['Total Employees','total',UsersRound],['Active','active',UserRound],['On Notice','onNotice',Clock3],['Exited','exited',LogOut]].map(([title,field,Icon])=><div key={field} className="flex items-center gap-4 rounded-xl border border-border bg-card p-4 text-card-foreground"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon aria-hidden="true" className="size-5"/></span><div><p className="text-sm text-muted-foreground">{title}</p><p className="mt-1 text-2xl font-semibold" aria-live="polite">{metadata.data?.overall[field]??'—'}</p></div></div>)}</section>
   {metadata.error&&<div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive"><p>Directory totals and organization filters unavailable.</p><Button variant="outline" onClick={()=>void metadata.reload().catch(()=>{})}>Retry directory totals</Button></div>}
   <form onSubmit={event=>event.preventDefault()} className="grid min-w-0 items-end gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5 md:grid-cols-2 xl:grid-cols-[minmax(16rem,2.3fr)_minmax(9rem,1fr)_minmax(9rem,1fr)_minmax(9rem,1fr)_auto]">
    <label className="min-w-0 space-y-1.5 text-sm font-medium">Search employee<div className="relative"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground"/><FieldInput className={inputClass+' pl-10'} autoComplete="off" type="search" maxLength={120} aria-label="Search by name, employee code or CNIC" placeholder="Search by name, employee code or CNIC…" value={draft} onChange={e=>{setDraft(e.target.value);search(e.target.value,draftStatus);}}/></div></label>
    <label className="min-w-0 space-y-1.5 text-sm font-medium">Employment status<EmploymentSelect aria-label="Employment status filter" placeholder="All statuses" value={draftStatus} options={statuses.map(s=>[s,readable(s)])} onChange={e=>{setDraftStatus(e.target.value);search(draft,e.target.value);}}/></label>
    <label className="min-w-0 space-y-1.5 text-sm font-medium">Department<EmploymentSelect aria-label="Department filter" placeholder="All departments" value={departmentId} disabled={metadata.loading||!!metadata.error} options={(metadata.data?.departments||[]).map(d=>[d.id,d.name+(d.archived?' (archived)':'')])} onChange={e=>department(e.target.value)}/></label>
    <label className="min-w-0 space-y-1.5 text-sm font-medium">Team<EmploymentSelect aria-label="Team filter" placeholder="All teams" value={teamId} disabled={metadata.loading||!!metadata.error} options={(metadata.data?.teams||[]).filter(t=>!departmentId||t.departmentId===departmentId).map(t=>[t.id,t.name+(t.archived?' (archived)':'')])} onChange={e=>team(e.target.value)}/></label>
    <Button variant="outline" className="min-h-11" onClick={reset}><RefreshCw aria-hidden="true"/>Reset</Button>
   </form>
  </>}
  <div className="min-w-0">
   {!employeeId&&<section aria-label="Employee results" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card text-card-foreground">
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border p-4 sm:p-5"><div className="flex flex-wrap items-center gap-3"><List aria-hidden="true" className="size-5 text-muted-foreground"/><h2 className="text-lg font-semibold">Employee Directory</h2>{current?.data&&<span className="text-sm text-muted-foreground">{current.data.total} employees found</span>}</div><div className="flex flex-wrap gap-2"><ExportMenu disabled={loading} busy={exportState?.key===filterKey&&exportState.busy} onExport={exportRows}/><Link to="/employees/new" state={{employeeCreateFromDirectory:true}} className={buttonVariants()}><Plus aria-hidden="true"/>Add Employee</Link></div></header>{exportState?.key===filterKey&&exportState.error&&<p role="alert" className="px-4 py-3 text-sm text-destructive">{exportState.error}</p>}
    {loading?<p role="status" className="p-5 text-sm text-muted-foreground">Loading employee records...</p>:current.error?<div role="alert" className="space-y-3 p-4 text-sm"><p className="break-words text-destructive">{current.error.message}</p><Button variant="outline" onClick={()=>setRevision(v=>v+1)}>Retry employee search</Button></div>:<>
     <div role="region" aria-label="Employee directory table" tabIndex={0} className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-ring"><table className="w-full min-w-[64rem] text-left text-sm"><caption className="sr-only">Employee directory. Joined refers to the latest applicable employment period. Last Working Day is the recorded final working-shift date, not the official employment-end date.</caption><thead className="border-b border-border bg-muted text-muted-foreground font-semibold"><tr>{['#','Employee','Department / Team','Designation','Joined','Employment Status','Last Working Day','Action'].map(title=><th scope="col" key={title} className="px-4 py-3 font-semibold">{title}</th>)}</tr></thead><tbody className="divide-y divide-border">{current.data.employees.map((person,index)=><tr key={person.id} className="hover:bg-primary/5 focus-within:bg-primary/5"><td className="px-4 py-3 text-muted-foreground">{(current.data.page-1)*current.data.pageSize+index+1}</td><td className="max-w-64 px-4 py-3"><div className="flex items-center gap-3"><InitialsAvatar small name={person.fullName}/><div className="min-w-0"><span className="line-clamp-2 break-words font-semibold" title={person.fullName}>{person.fullName}</span><p className="mt-1 break-words text-xs text-muted-foreground">{person.employeeCode}</p></div></div></td><td className="max-w-56 break-words px-4 py-3">{recorded(person.department)}{person.team&&<p className="mt-1 text-muted-foreground">{person.team}</p>}</td><td className="max-w-48 break-words px-4 py-3">{recorded(person.designation)}</td><td className="whitespace-nowrap px-4 py-3">{calendarDate(person.joined)||'—'}</td><td className="px-4 py-3"><RecordBadge status={person.status}/></td><td className="whitespace-nowrap px-4 py-3">{calendarDate(person.lastWorkingDay)||'—'}</td><td className="px-4 py-3"><Button variant="outline" size="sm" onClick={()=>select(person.id)} aria-label={'View record for '+person.fullName}>View Record<ArrowRight aria-hidden="true"/></Button></td></tr>)}</tbody></table></div>
     {!current.data.employees.length&&<p className="p-6 text-center text-sm text-muted-foreground">No matching employees.</p>}
     <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-border p-4 text-sm sm:p-5"><p className="text-muted-foreground">Showing {current.data.employees.length?(current.data.page-1)*current.data.pageSize+1:0}–{current.data.employees.length?(current.data.page-1)*current.data.pageSize+current.data.employees.length:0} of {current.data.total} employees</p><div className="flex flex-wrap items-center gap-3"><label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-muted-foreground font-medium">Rows per page<EmploymentSelect aria-label="Rows per page" placeholder={null} className="!w-24 shrink-0" value={String(pageSize)} options={[5,10,20,50,100].map(size=>[String(size),String(size)])} onChange={e=>update({pageSize:e.target.value,page:null})}/></label><nav aria-label="Directory pagination" className="flex flex-wrap items-center gap-2"><Button variant="outline" size="sm" disabled={current.data.page<=1} onClick={()=>update({page:current.data.page-1})}><ChevronLeft aria-hidden="true"/>Previous</Button>{visiblePages.map((number,index)=><span key={number} className="inline-flex items-center gap-2">{index>0&&number-visiblePages[index-1]>1&&<span aria-hidden="true" className="text-muted-foreground">…</span>}<Button variant={number===current.data.page?'default':'outline'} size="sm" aria-label={'Page '+number} aria-current={number===current.data.page?'page':undefined} onClick={()=>{if(number!==current.data.page)update({page:number});}}>{number}</Button></span>)}<Button variant="outline" size="sm" disabled={current.data.page>=current.data.totalPages} onClick={()=>update({page:current.data.page+1})}>Next<ChevronRight aria-hidden="true"/></Button></nav></div></footer>
    </>}
   </section>}
   {employeeId&&<section className="min-w-0 space-y-5">
    <Button variant="outline" size="sm" onClick={()=>{update({employeeId:null});requestAnimationFrame(()=>document.querySelector('[aria-label="Search by name, employee code or CNIC"]')?.focus());}}><ArrowLeft aria-hidden="true"/>Back to records</Button>
    <RecordResource resource={summary}>{data=><>
     <RecordIdentity data={data} headingRef={detailHeading}/>
     <div ref={tabList} role="tablist" aria-label="Employee record sections" className="app-tabs">{tabs.map(([value,title],index)=><button type="button" key={value} role="tab" id={'record-tab-'+value} aria-controls="record-panel" aria-selected={tab===value} tabIndex={tab===value?0:-1} onKeyDown={e=>tabKeys(e,index)} onClick={()=>switchTab(value)}>{title}</button>)}</div>
     <div role="tabpanel" id="record-panel" aria-labelledby={'record-tab-'+tab} tabIndex={0} className="min-w-0 outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
      {tab==='summary'&&<RecordSummary data={data}/>}{tab==='history'&&<RecordHistory key={employeeId+':'+revision} employeeId={employeeId} params={params} update={update}/>}{tab==='payments'&&<RecordFinances key={employeeId+':'+revision} employeeId={employeeId} params={params} update={update}/>}{tab==='documents'&&<RecordDocuments key={employeeId+':'+revision} employeeId={employeeId} params={params} update={update}/>}
     </div>
    </>}</RecordResource>
   </section>}
  </div>
 </section>;
}
