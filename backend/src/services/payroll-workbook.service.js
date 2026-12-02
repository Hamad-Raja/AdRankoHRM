'use strict';
const payroll=require('./payroll.service'),schema=require('../validation/payroll-api.validation');
const {makeWorkbook}=require('../utils/reports-xlsx'),{readWorkbook}=require('../utils/payroll-workbook');
const ApiError=require('../utils/ApiError'),{randomUUID,createHash}=require('crypto');
const LEGACY_VERSION='ADRANKO_PAYROLL_ADJUSTMENTS_V1',VERSION='ADRANKO_PAYROLL_ADJUSTMENTS_V2';
// Keep the original HEADERS export for explicit V1 compatibility fixtures/callers.
const HEADERS={Payroll:['Employee ID','Employee name','Record ID','Month','Version','Salary version ID','Operation key','Payable days','Worked days','Audit note'],Adjustments:['Employee ID','Month','Operation key','Kind','Category','Title','Amount','Reason']};
const V2_HEADERS={Payroll:['Employee code','Employee name','Payable days','Worked days','Change reason','Employee choice','Employee ID','Record ID','Month','Version','Salary version ID','Operation key'],Adjustments:['Employee (code — name)','Kind','Category','Title','Amount','Reason','Adjustment identity']};
const fail=message=>{throw new ApiError(400,message,'TEMPLATE_INVALID');};
async function template(userId,input){
 const records=[];for(const id of input.recordIds){const record=await payroll.detail(userId,id);if(record.status!=='DRAFT'||record.month!==input.month)fail('Select editable drafts from the selected month only.');records.push(record);}
 const templateId=randomUUID(),manifest={templateId,version:VERSION,month:input.month,slots:records.length*50,employees:records.map(record=>({employeeId:record.employeeId,employeeCode:record.employeeCode,employeeName:record.employeeName,choice:record.employeeCode+' — '+record.employeeName,recordId:record.id,version:record.version,salaryVersionId:record.salaryVersionId,operationKey:randomUUID()}))};
 const instructions=[['Template version',VERSION],['Month',input.month],['1. Payroll','Employee code/name are reference fields. Fill only changed days and a change reason. Blank days stay unchanged; zero is explicit and validated.'],['2. Adjustments','Use the employee dropdown. Fill kind, category, title, positive amount and reason. Use one existing blank row per item; up to 50 items per employee.'],['Categories','EARNING: ALLOWANCE, BONUS, COMMISSION, OVERTIME, OTHER. DEDUCTION: TAX, ADVANCE_RECOVERY, LOAN_RECOVERY, OTHER.'],['3. Review','Upload, review each employee’s preview and confirm valid groups. Existing items stay intact; no salary, approval or payment changes.'],['Retry safely','Keep the same file when retrying. Do not reuse applied rows for new changes; download a fresh template after saving. Technical fields are system-managed; do not edit hidden fields.'],['Example only — NOT imported','EMP-001 — Example employee | EARNING | BONUS | Performance bonus | 500.00 | Exceeded target.'],['Safety','XLSX only, up to 2 MB. No formulas, macros, external links or extra sheets. Green cells are editable; grey cells are reference fields.'],['Template ID',templateId]];
 const bytes=await makeWorkbook([{name:'Instructions',headers:['Step','Instructions'],rows:instructions},{name:'Payroll',headers:V2_HEADERS.Payroll,rows:manifest.employees.map(e=>[e.employeeCode,e.employeeName,'','','',e.choice,e.employeeId,e.recordId,input.month,String(e.version),e.salaryVersionId,e.operationKey])},{name:'Adjustments',headers:V2_HEADERS.Adjustments,rows:Array.from({length:manifest.slots},(_,i)=>['','','','','','',slotKey(templateId,i+2)])}],new Date());
 const output=await styleTemplate(bytes,manifest);
 await require('../config/prisma').auditLog.create({data:{actorUserId:userId,action:'PAYROLL_ADJUSTMENT_TEMPLATE_EXPORTED',targetType:'PayrollTemplate',targetId:templateId,success:true,metadata:manifest}});
 return output;
}
function slotKey(templateId,row){const h=createHash('sha256').update(templateId+':adjustment:'+row).digest('hex');return h.slice(0,8)+'-'+h.slice(8,12)+'-5'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);}
async function styleTemplate(bytes,manifest){
 const zip=await require('jszip').loadAsync(bytes);
 let styles=await zip.file('xl/styles.xml').async('string');
 styles=styles.replace('<fills count="3">','<fills count="5">').replace('</fills>',['FFE7F5ED','FFF1F5F9'].map(c=>`<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`).join('')+'</fills>').replace('<cellXfs count="3">','<cellXfs count="5">').replace('</cellXfs>',[3,4].map(fill=>`<xf numFmtId="49" fontId="0" fillId="${fill}" borderId="0" xfId="0" applyFill="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>`).join('')+'</cellXfs>');zip.file('xl/styles.xml',styles);
 let book=await zip.file('xl/workbook.xml').async('string');book=book.replace('</sheets>','</sheets><definedNames><definedName name="PayrollEmployees">Payroll!$F$2:$F$'+(manifest.employees.length+1)+'</definedName></definedNames>');zip.file('xl/workbook.xml',book);
 for(const [number,name]of [[2,'Payroll'],[3,'Adjustments']]){
  let xml=await zip.file(`xl/worksheets/sheet${number}.xml`).async('string');
  xml=xml.replace(/<c r="([A-Z]+)(\d+)"(?: s="\d+")?/g,(whole,col,row)=>Number(row)===1?whole:`<c r="${col}${row}" s="${name==='Payroll'&&!['C','D','E'].includes(col)?4:3}"`);
  xml=xml.replace(/<cols>[\s\S]*?<\/cols>/,'<cols>'+(name==='Payroll'?[18,32,18,18,45,32,38,38,15,12,38,38]:[48,20,24,32,18,45,38]).map((width,i)=>`<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"${i>=(name==='Payroll'?5:6)?' hidden="1"':''}/>`).join('')+'</cols>');
  if(name==='Adjustments')xml=xml.replace('<pageMargins','<dataValidations count="3">'+[['A','PayrollEmployees'],['B','&quot;EARNING,DEDUCTION&quot;'],['C','&quot;ALLOWANCE,BONUS,COMMISSION,OVERTIME,OTHER,TAX,ADVANCE_RECOVERY,LOAN_RECOVERY&quot;']].map(([col,list])=>`<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorStyle="stop" errorTitle="Choose a listed value" error="Use the dropdown choices." sqref="${col}2:${col}${manifest.slots+1}"><formula1>${list}</formula1></dataValidation>`).join('')+'</dataValidations><pageMargins');
  zip.file(`xl/worksheets/sheet${number}.xml`,xml);
 }
 let instructions=await zip.file('xl/worksheets/sheet1.xml').async('string');instructions=instructions.replace('<cols>','<cols>').replace(/width="23"/g,'width="28"').replace(/<col min="2"[^>]*\/>/,'<col min="2" max="2" width="110" customWidth="1"/>').replace(/<row r="(\d+)"(?![^>]*customHeight)/g,'<row r="$1" ht="48" customHeight="1"').replace('<row r="11"','<row hidden="1" r="11"');zip.file('xl/worksheets/sheet1.xml',instructions);
 return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}
async function report(userId,filters){
 const data=await payroll.monthlyWorkspace(userId,{...filters,page:1,pageSize:10001});if(data.total>10000)throw new ApiError(413,'Narrow the filters to at most 10,000 employees.','EXPORT_TOO_LARGE');
 return makeWorkbook([{name:'Metadata',headers:['Setting','Value'],rows:[['Report','Payroll report — not an import template'],['Month',filters.month],['Scope','All matching employees, including missing payroll and salary states; not restricted to the current page.'],['Currency','PKR']]},{name:'Payroll report',headers:['Employee ID','Code','Name','Month','Status','Monthly basic','Net payable'],rows:data.rows.map(row=>[row.employee.id,row.employee.employeeCode,row.employee.fullName,data.month,row.status,row.monthlyBasic??'Not configured',row.netPay??'Not prepared'])}],new Date(),{report:true});
}
async function importLegacyPreview(userId,buffer){
 // Check existing management scope before spending time parsing private workbooks.
 await payroll.list(userId,{page:1,pageSize:1});
 const workbook=await readWorkbook(buffer),errors=[],groups=new Map();
 const error=(sheet,row,message)=>errors.push({sheet,row,message});
 for(const name of ['Payroll','Adjustments'])if(JSON.stringify(workbook[name]?.find(row=>row.row===1)?.cells)!==JSON.stringify(HEADERS[name]))fail(name+' headers do not match the supported template.');
 const instructions=workbook.Instructions;
 if(!instructions.some(row=>row.cells[0]==='Template version'&&row.cells[1]===LEGACY_VERSION))fail('Unsupported template version.');
 const month=instructions.find(row=>row.cells[0]==='Month')?.cells[1];if(!schema.month.safeParse(month).success)fail('Invalid template month.');
 const payrollRows=workbook.Payroll.filter(row=>row.row!==1&&row.cells.some(Boolean));if(payrollRows.length>25)fail('Import at most 25 employees at a time.');
 for(const row of payrollRows){const [employeeId,,recordId,rowMonth,version,salaryVersionId,operationKey,payable,worked,reason]=row.cells;const previous=groups.get(employeeId);if(previous){previous.invalid=true;error('Payroll',row.row,'Duplicate employee.');continue;}const group={employeeId,row:row.row,invalid:false,item:{recordId,operationKey,expectedVersion:Number(version),expectedSalaryVersionId:salaryVersionId,kind:'IMPORT',reason:reason||'',additions:[],...(payable!==undefined&&payable!==''?{totalPayableDays:payable}:{}),...(worked!==undefined&&worked!==''?{workedDays:worked}:{})}};groups.set(employeeId,group);if(rowMonth!==month){group.invalid=true;error('Payroll',row.row,'Month differs from template month.');}}
 const allKeys=new Map();
 for(const group of groups.values()){const key=group.item.operationKey;if(allKeys.has(key)){group.invalid=true;allKeys.get(key).invalid=true;error('Payroll',group.row,'Duplicate group operation key.');}allKeys.set(key,group);}
 for(const row of workbook.Adjustments.filter(row=>row.row!==1&&row.cells.some(Boolean))){const [employeeId,rowMonth,operationKey,kind,type,label,amount,reason]=row.cells,group=groups.get(employeeId);if(!group){error('Adjustments',row.row,'Employee has no matching Payroll row.');continue;}if(rowMonth!==month){group.invalid=true;error('Adjustments',row.row,'Month differs from template month.');}if(allKeys.has(operationKey)){group.invalid=true;allKeys.get(operationKey).invalid=true;error('Adjustments',row.row,'Duplicate operation key.');}allKeys.set(operationKey,group);const line={operationKey,kind,type,label,amount,reason};group.item.additions.push(line);const valid=schema.changes.safeParse({month,items:[{...group.item,reason:group.item.reason||'Validate line'}]});if(!valid.success){group.invalid=true;error('Adjustments',row.row,valid.error.issues[0]?.message||'Invalid adjustment.');}}
 const items=[];
 for(const group of groups.values()){
  if(group.invalid)continue;
  const item=group.item;if(!item.additions.length&&item.totalPayableDays===undefined&&item.workedDays===undefined)continue;
  const valid=schema.changes.safeParse({month,items:[item]});if(!valid.success){error('Payroll',group.row,valid.error.issues[0]?.message||'Invalid employee group.');continue;}
  try{const record=await payroll.detail(userId,item.recordId);if(record.employeeId!==group.employeeId||record.month!==month)throw new Error('Employee identity or month does not match this draft.');items.push(valid.data.items[0]);}catch(e){error('Payroll',group.row,e instanceof ApiError?e.message:'Employee identity or month does not match this draft.');}
 }
 const preview=items.length?await payroll.batchChanges(userId,{month,items},false):{month,results:[],totals:{before:'0.00',after:'0.00',impact:'0.00'},failed:0};
 for(const result of preview.results.filter(row=>row.outcome==='FAILED')){const group=[...groups.values()].find(group=>group.item.recordId===result.recordId);error('Payroll',group?.row||0,result.reason);}
 return {month,errors,preview,locations:Object.fromEntries([...groups.values()].map(group=>[group.item.recordId,group.row])),input:{month,items:items.filter(item=>preview.results.some(row=>row.recordId===item.recordId&&row.outcome==='READY')).map(item=>({...item,previewHash:preview.results.find(row=>row.recordId===item.recordId).previewHash}))},unchanged:groups.size-items.length};
}
async function importPreview(userId,buffer){
 await payroll.list(userId,{page:1,pageSize:1});
 const workbook=await readWorkbook(buffer),instructions=workbook.Instructions;
 const version=instructions.find(row=>row.cells[0]==='Template version')?.cells[1];
 if(version===LEGACY_VERSION)return importLegacyPreview(userId,buffer);
 if(version!==VERSION)fail('Unsupported template version. Download the current adjustment template.');
 for(const name of ['Payroll','Adjustments'])if(JSON.stringify(workbook[name]?.find(row=>row.row===1)?.cells)!==JSON.stringify(V2_HEADERS[name]))fail(name+' headers do not match the V2 template.');
 const templateId=instructions.find(row=>row.cells[0]==='Template ID')?.cells[1];
 if(!schema.id.safeParse(templateId).success)fail('The system-managed template identity is missing or invalid. Download a new template.');
 const prisma=require('../config/prisma'),saved=await prisma.auditLog.findFirst({where:{action:'PAYROLL_ADJUSTMENT_TEMPLATE_EXPORTED',targetType:'PayrollTemplate',targetId:templateId,success:true}}),manifest=saved?.metadata;
 if(!manifest||manifest.version!==VERSION||manifest.templateId!==templateId)fail('This template is not a recognized exported workbook. Download a new template.');
 if(instructions.find(row=>row.cells[0]==='Month')?.cells[1]!==manifest.month)fail('The template month was changed. Download a template for the intended month.');
 const payrollRows=workbook.Payroll.filter(row=>row.row!==1&&row.cells.some(Boolean));
 if(payrollRows.length!==manifest.employees.length)fail('Keep every exported Payroll reference row. Download a new template to change the selection.');
 const employees=new Map(manifest.employees.map(e=>[e.recordId,e])),choices=new Map(manifest.employees.map(e=>[e.choice,e])),seen=new Set(),convertedPayroll=[];
 for(const row of payrollRows){
  const [code,name,payable,worked,reason,choice,employeeId,recordId,month,version,salaryVersionId,operationKey]=row.cells,e=employees.get(recordId);
  if(!e||seen.has(recordId)||JSON.stringify([code,name,choice,employeeId,month,version,salaryVersionId,operationKey])!==JSON.stringify([e.employeeCode,e.employeeName,e.choice,e.employeeId,manifest.month,String(e.version),e.salaryVersionId,e.operationKey]))fail('Payroll row '+row.row+': reference or hidden identity fields changed. Restore the original template or download a new one.');
  seen.add(recordId);convertedPayroll.push([e.employeeId,e.employeeName,e.recordId,manifest.month,String(e.version),e.salaryVersionId,e.operationKey,payable??'',worked??'',reason??'']);
 }
 const allowed=new Set(Array.from({length:manifest.slots},(_,i)=>slotKey(templateId,i+2))),used=new Set(),assigned=new Map(),convertedAdjustments=Array.from({length:manifest.slots},()=>[]);
 for(const row of workbook.Adjustments.filter(row=>row.row!==1)){
  const [choice,kind,type,label,amount,reason,key]=row.cells;
  if(!row.cells.slice(0,6).some(v=>v!==undefined&&v!==''))continue;
  if(!allowed.has(key)||used.has(key))fail('Adjustments row '+row.row+': invalid or duplicated system-managed row identity. Use an unused existing blank row.');
  used.add(key);const employee=choices.get(choice);
  if(!employee)fail('Adjustments row '+row.row+': choose an employee from this template’s code/name dropdown.');
  assigned.set(key,{recordId:employee.recordId,row:row.row});
  if(row.row>manifest.slots+1)fail('Use the existing blank adjustment rows. Download a new template if more space is needed.');
  convertedAdjustments[row.row-2]=[employee.employeeId,manifest.month,key,kind??'',type??'',label??'',amount??'',reason??''];
 }
 if(used.size){
  const applied=await prisma.auditLog.findMany({where:{action:'PAYROLL_ADJUSTMENT_IDENTITY',targetType:'Payroll',OR:[...used].map(key=>({metadata:{path:['operationKey'],equals:key}}))},select:{targetId:true,metadata:true}});
  for(const previous of applied){const entry=assigned.get(previous.metadata.operationKey);if(entry&&previous.targetId!==entry.recordId)fail('Adjustments row '+entry.row+': this row was already applied to another employee. Download a new template for new changes.');}
 }
 // Reuse the existing group parser, validation, server preview and durable apply contract.
 const legacy=await makeWorkbook([{name:'Instructions',headers:['Setting','Value'],rows:[['Template version',LEGACY_VERSION],['Month',manifest.month]]},{name:'Payroll',headers:HEADERS.Payroll,rows:convertedPayroll},{name:'Adjustments',headers:HEADERS.Adjustments,rows:convertedAdjustments}],new Date());
 return {...await importLegacyPreview(userId,legacy),templateVersion:VERSION};
}
module.exports={template,report,importPreview,HEADERS,VERSION,LEGACY_VERSION,V2_HEADERS};
