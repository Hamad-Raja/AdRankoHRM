import './employee-create-dialog.css';
import CnicCopyFields from '@/components/employees/cnic-copy-fields';
import {uploadDocument} from '@/services/organization.service';
import {ApiError} from '@/lib/api';
import {Button} from '@/components/ui/button';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {useLocation,useNavigate,useOutletContext} from 'react-router';
import AppDialog from '@/components/payroll/payroll-dialog';
import EmployeeCreationForm from '@/components/employees/employee-creation-form';
import {useAuth} from '@/context/auth-context';
import {createEmployee} from '@/services/employee.service';
import {registerNavigationGuard} from '@/lib/navigation-guard';

export default function EmployeeCreatePage(){
  const {getCsrfToken,refreshSession}=useAuth(),navigate=useNavigate(),location=useLocation(),{refreshDirectory}=useOutletContext();
  const [busy,setBusy]=useState(false),[error,setError]=useState(null),[dirty,setDirty]=useState(false);
  const [created,setCreated]=useState(null),[copies,setCopies]=useState({front:null,back:null}),copyState=useRef({front:null,back:null}),createdRef=useRef(null);
  const lock=useRef(false),request=useRef(null),allowLeave=useRef(false),submitted=useRef(null),alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;request.current?.abort();};},[]);
  // BrowserRouter has no data-router blocker. Guard only this modal's known
  // history entry; restore a cancelled POP without notifying the router.
  useLayoutEffect(()=>{
    const entry=window.history.state?.idx;let restoring=false;
    function beforeUnload(event){if(!allowLeave.current&&(dirty||busy||error?.uncertain)){event.preventDefault();event.returnValue='';}}
    function pop(event){
      if(allowLeave.current)return;
      const current=event.state?.idx;
      if(!Number.isInteger(entry)||!Number.isInteger(current)||entry===current){if(restoring){event.stopImmediatePropagation();restoring=false;}return;}
      if(restoring){event.stopImmediatePropagation();window.history.go(entry-current);return;}
      if(busy||((dirty||error?.uncertain)&&!window.confirm(error?.uncertain?'A save may have completed. Leave this form and review the employee directory?':'Discard unsaved employee information?'))){event.stopImmediatePropagation();restoring=true;window.history.go(entry-current);}
    }
    window.addEventListener('beforeunload',beforeUnload);const unregister=registerNavigationGuard(pop);
    return()=>{window.removeEventListener('beforeunload',beforeUnload);unregister();};
  },[dirty,busy,error?.uncertain]);
  function close(){allowLeave.current=true;if(createdRef.current){navigate(`/employees/${createdRef.current.id}`,{replace:true,state:{created:true}});return;}if(location.state?.employeeCreateFromDirectory)navigate(-1);else navigate('/employees'+location.search,{replace:true});}
  function reviewDirectory(){allowLeave.current=true;refreshDirectory();const params=new URLSearchParams({q:submitted.current?.fullName||'',page:'1'});navigate('/employees?'+params.toString(),{replace:true,state:{creationUnconfirmed:true}});}
  function changeCopy(side,entry){const next={...copyState.current,[side]:entry};copyState.current=next;setCopies(next);setError(null);}
  function completed(employee){allowLeave.current=true;navigate(`/employees/${employee.id}`,{replace:true,state:{created:true}});}
  async function attachCopies(employee,signal){
    let failed=false;
    for(const side of ['front','back']){
      const entry=copyState.current[side];if(!entry||entry.status==='saved')continue;
      try{
        const saved=await uploadDocument(employee.id,{title:side==='front'?'CNIC \u2014 Front':'CNIC \u2014 Back',ownerVisible:'false',cnicSide:side,uploadId:entry.uploadId},entry.file,{csrfToken:getCsrfToken(),signal});
        if(saved?.id!==entry.uploadId||saved?.employeeId!==employee.id)throw new ApiError('The document save could not be confirmed.',{code:'INVALID_RESPONSE'});
        if(!alive.current||signal.aborted)return;
        const next={...copyState.current,[side]:{...entry,status:'saved',error:null,uncertain:false}};copyState.current=next;setCopies(next);
      }catch(failure){
        if(!alive.current||signal.aborted)return;
        failed=true;const uncertain=!failure.status||failure.status>=500||failure.status===409||failure.code==='INVALID_RESPONSE';
        const next={...copyState.current,[side]:{...entry,status:'failed',error:failure.message,uncertain}};copyState.current=next;setCopies(next);
        if(failure.status===401||failure.code==='PASSWORD_CHANGE_REQUIRED')void refreshSession();
      }
    }
    if(failed){setError({message:'Employee created; CNIC upload failed. Retry the remaining uploads for this employee. Saved copies will not be uploaded again.'});setDirty(true);}
    else completed(employee);
  }
  async function retryCopies(){
    if(lock.current||!createdRef.current)return;lock.current=true;setBusy(true);setError(null);
    const controller=new AbortController();request.current=controller;
    try{await attachCopies(createdRef.current,controller.signal);}finally{lock.current=false;if(alive.current&&!controller.signal.aborted)setBusy(false);}
  }
  async function save(data,files){
    if(lock.current||error?.uncertain||createdRef.current)return null;
    lock.current=true;setBusy(true);setError(null);submitted.current=data;
    const controller=new AbortController();request.current=controller;let started=false;
    try{
      const csrfToken=getCsrfToken();started=true;
      const employee=await createEmployee(data,{csrfToken,signal:controller.signal});
      if(!alive.current||controller.signal.aborted)return null;
      if(Object.values(files||{}).some(Boolean)){createdRef.current=employee;copyState.current=files;setCreated(employee);setCopies(files);await attachCopies(employee,controller.signal);}else completed(employee);return employee;
    }catch(failure){
      if(!alive.current||controller.signal.aborted)return null;
      const issue={message:failure.message||'Unable to create employee.',issues:Array.isArray(failure.details)?failure.details:[],uncertain:started&&(!failure.status||failure.status>=500||['NETWORK_ERROR','REQUEST_TIMEOUT','INVALID_RESPONSE'].includes(failure.code))};
      setError(issue);if(failure.status===401||failure.code==='PASSWORD_CHANGE_REQUIRED')void refreshSession();return issue;
    }finally{lock.current=false;if(alive.current&&!controller.signal.aborted)setBusy(false);}
  }
  return <AppDialog className="employee-create-dialog" title="Add New Employee" description="Create an employee and login, then optionally set their starting salary." busy={busy} dirty={dirty} uncertain={error?.uncertain} error={error} onReload={reviewDirectory} recoveryLabel="Check employee directory" recoveryDescription="Check whether this employee was created before starting another request. No automatic retry was sent." onClose={close}>
    {safeClose=>created?<><div className="min-h-0 space-y-4 overflow-y-auto pb-5"><p role="status" className="text-sm">Employee created: <strong>{created.fullName}</strong> &middot; {created.employeeCode}. CNIC copies are uploaded separately to this employee's private Documents.</p><CnicCopyFields files={copies} disabled={busy} onChange={changeCopy}/></div><footer className="flex shrink-0 flex-wrap justify-end gap-3 border-t border-border pt-4"><Button intent="view" variant="outline" disabled={busy} onClick={safeClose}>View employee</Button><Button intent="refresh" disabled={busy} onClick={()=>void retryCopies()}>{busy?'Uploading CNIC copies...':'Retry CNIC uploads'}</Button></footer></>:<EmployeeCreationForm busy={busy} blocked={error?.uncertain===true} onSave={save} onClose={safeClose} onDirtyChange={setDirty}/>}
  </AppDialog>;
}
