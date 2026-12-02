'use strict';
const payroll=require('./payroll.service'),schema=require('../validation/payroll-api.validation');
const {makeWorkbook}=require('../utils/reports-xlsx'),{readWorkbook}=require('../utils/payroll-workbook');
const ApiError=require('../utils/ApiError'),{randomUUID,createHash}=require('crypto');
const LEGACY_VERSION='ADRANKO_PAYROLL_ADJUSTMENTS_V1',V2_VERSION='ADRANKO_PAYROLL_ADJUSTMENTS_V2',VERSION='ADRANKO_PAYROLL_ADJUSTMENTS_V3';
// Keep the original HEADERS export for explicit V1 compatibility fixtures/callers.
const HEADERS={Payroll:['Employee ID','Employee name','Record ID','Month','Version','Salary version ID','Operation key','Payable days','Worked days','Audit note'],Adjustments:['Employee ID','Month','Operation key','Kind','Category','Title','Amount','Reason']};
const V2_HEADERS={Payroll:['Employee code','Employee name','Payable days','Worked days','Change reason','Employee choice','Employee ID','Record ID','Month','Version','Salary version ID','Operation key'],Adjustments:['Employee (code — name)','Kind','Category','Title','Amount','Reason','Adjustment identity']};
const V3_HEADERS=['Employee code','Employee name','Payable days','Worked days','Type','Category','Title','Amount','Reason','Employee ID','Record ID','Month','Version','Salary version ID','Operation key','Adjustment identity'];
const fail=message=>{throw new ApiError(400,message,'TEMPLATE_INVALID');};
async function template(userId,input){
 const records=[];for(const id of input.recordIds){const record=await payroll.detail(userId,id);if(record.status!=='DRAFT'||record.month!==input.month)fail('Select editable drafts from the selected month only.');records.push(record);}
 const templateId=randomUUID(),manifest={templateId,version:VERSION,month:input.month,slots:records.length*50,employees:records.map(record=>({employeeId:record.employeeId,employeeCode:record.employeeCode,employeeName:record.employeeName,recordId:record.id,version:record.version,salaryVersionId:record.salaryVersionId,operationKey:randomUUID()}))};
 const instructions=[['Template version',VERSION],['Month',input.month],['1. Employee row','Use Payroll changes only. Each employee has 50 reserved rows. The first row has green day cells: enter changed Payable days / Worked days there only, with a Reason. Blank days mean unchanged; zero is explicitly validated.'],['2. Additional items','Every item row ADDS a new earning or deduction; it never replaces existing items. Fill Type, Category, Title, positive Amount and Reason. Days on additional rows are not allowed. Employee identity and grey cells are reference-only.'],['Categories','EARNING: ALLOWANCE, BONUS, COMMISSION, OVERTIME, OTHER. DEDUCTION: TAX, ADVANCE_RECOVERY, LOAN_RECOVERY, OTHER.'],['3. Preview and apply','Upload, review each employee and confirm valid groups. Days-only, items-only and combined changes are supported. No salary, approval or payment changes.'],['Retry safely','Keep the same file for retries. Download a fresh template for new changes after applying. Do not edit hidden fields, copy/delete reserved rows or insert new rows.'],['Example only — NOT imported','Employee row: Worked days 19; Reason: Reviewed days. Item: EARNING | BONUS | Performance bonus | 500.00 | Exceeded target.'],['Safety','XLSX up to 2 MB. No formulas, macros, external links or extra sheets. Green cells are editable; grey cells are references. Up to 50 new items per employee.'],['Template ID',templateId]];
 const rows=manifest.employees.flatMap((e,index)=>Array.from({length:50},(_,slot)=>[e.employeeCode,e.employeeName,'','','','','','','',e.employeeId,e.recordId,manifest.month,String(e.version),e.salaryVersionId,e.operationKey,slotKey(templateId,index*50+slot+2)]));
 const bytes=await makeWorkbook([{name:'Instructions',headers:['Step','Instructions'],rows:instructions},{name:'Payroll changes',headers:V3_HEADERS,rows}],new Date());
 const output=await styleTemplate(bytes,manifest);
 await require('../config/prisma').auditLog.create({data:{actorUserId:userId,action:'PAYROLL_ADJUSTMENT_TEMPLATE_EXPORTED',targetType:'PayrollTemplate',targetId:templateId,success:true,metadata:manifest}});
 return output;
}
function slotKey(templateId,row){const h=createHash('sha256').update(templateId+':adjustment:'+row).digest('hex');return h.slice(0,8)+'-'+h.slice(8,12)+'-5'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);}
async function styleTemplate(bytes,manifest){
 const zip=await require('jszip').loadAsync(bytes);
 let styles=await zip.file('xl/styles.xml').async('string');
 styles=styles.replace('<fonts count="2">','<fonts count="3">').replace('</fonts>','<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>')
  .replace('<fills count="3">','<fills count="5">').replace('</fills>',['FFE7F5ED','FFF1F5F9'].map(c=>`<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`).join('')+'</fills>')
  .replace('<cellXfs count="3">','<cellXfs count="6">').replace('</cellXfs>',[[3,0],[4,0],[4,2]].map(([fill,font])=>`<xf numFmtId="49" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyFill="1" applyFont="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>`).join('')+'</cellXfs>');
 zip.file('xl/styles.xml',styles);
 let xml=await zip.file('xl/worksheets/sheet2.xml').async('string');
 xml=xml.replace(/<c r="([A-Z]+)(\d+)"(?: s="\d+")?/g,(whole,col,row)=>{
  if(Number(row)===1)return whole;const main=(Number(row)-2)%50===0;
  const reference=['A','B','J','K','L','M','N','O','P'].includes(col)||(!main&&['C','D'].includes(col));
  return `<c r="${col}${row}" s="${reference?(main&&['A','B'].includes(col)?5:4):3}"`;
 });
 xml=xml.replace(/<row r="(\d+)"(?![^>]*customHeight)/g,(_,row)=>`<row r="${row}" ht="${(Number(row)-2)%50===0?32:24}" customHeight="1"`);
 xml=xml.replace(/<cols>[\s\S]*?<\/cols>/,'<cols>'+[22,36,18,18,20,24,32,18,45,38,38,15,12,38,38,38].map((width,i)=>`<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"${i>=9?' hidden="1"':''}/>`).join('')+'</cols>');
 xml=xml.replace('<pageMargins','<dataValidations count="2">'+[['E','&quot;EARNING,DEDUCTION&quot;'],['F','&quot;ALLOWANCE,BONUS,COMMISSION,OVERTIME,OTHER,TAX,ADVANCE_RECOVERY,LOAN_RECOVERY&quot;']].map(([col,list])=>`<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorStyle="stop" errorTitle="Choose a listed value" error="Use the dropdown choices." sqref="${col}2:${col}${manifest.slots+1}"><formula1>${list}</formula1></dataValidation>`).join('')+'</dataValidations><pageMargins');
 zip.file('xl/worksheets/sheet2.xml',xml);
 let instructions=await zip.file('xl/worksheets/sheet1.xml').async('string');instructions=instructions.replace(/<col min="2"[^>]*\/>/,'<col min="2" max="2" width="110" customWidth="1"/>').replace(/<row r="(\d+)"(?![^>]*customHeight)/g,'<row r="$1" ht="60" customHeight="1"').replace('<row r="11"','<row hidden="1" r="11"');zip.file('xl/worksheets/sheet1.xml',instructions);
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
 if(version===VERSION)return importV3Preview(userId,workbook);
 if(version!==V2_VERSION)fail('Unsupported template version. Download the current adjustment template.');
 for(const name of ['Payroll','Adjustments'])if(JSON.stringify(workbook[name]?.find(row=>row.row===1)?.cells)!==JSON.stringify(V2_HEADERS[name]))fail(name+' headers do not match the V2 template.');
 const templateId=instructions.find(row=>row.cells[0]==='Template ID')?.cells[1];
 if(!schema.id.safeParse(templateId).success)fail('The system-managed template identity is missing or invalid. Download a new template.');
 const prisma=require('../config/prisma'),saved=await prisma.auditLog.findFirst({where:{action:'PAYROLL_ADJUSTMENT_TEMPLATE_EXPORTED',targetType:'PayrollTemplate',targetId:templateId,success:true}}),manifest=saved?.metadata;
 if(!manifest||manifest.version!==V2_VERSION||manifest.templateId!==templateId)fail('This template is not a recognized exported workbook. Download a new template.');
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
 return {...await importLegacyPreview(userId,legacy),templateVersion:V2_VERSION};
}
async function importV3Preview(userId,workbook){
 const instructions=workbook.Instructions;
 if(JSON.stringify(workbook['Payroll changes']?.find(row=>row.row===1)?.cells)!==JSON.stringify(V3_HEADERS))fail('Payroll changes headers do not match the V3 template.');
 const templateId=instructions.find(row=>row.cells[0]==='Template ID')?.cells[1];
 if(!schema.id.safeParse(templateId).success)fail('The system-managed template identity is missing or invalid. Download a new template.');
 const prisma=require('../config/prisma'),saved=await prisma.auditLog.findFirst({where:{action:'PAYROLL_ADJUSTMENT_TEMPLATE_EXPORTED',targetType:'PayrollTemplate',targetId:templateId,success:true}}),manifest=saved?.metadata;
 if(!manifest||manifest.version!==VERSION||manifest.templateId!==templateId)fail('This template is not a recognized V3 exported workbook.');
 if(instructions.find(row=>row.cells[0]==='Month')?.cells[1]!==manifest.month)fail('The template month was changed. Download a template for the intended month.');
 const rows=workbook['Payroll changes'].filter(row=>row.row!==1&&row.cells.some(Boolean));
 if(rows.length!==manifest.slots)fail('Keep the reserved rows for every exported employee. Do not insert or delete rows.');
 const slots=new Map();for(let i=0;i<manifest.slots;i++)slots.set(slotKey(templateId,i+2),{employee:manifest.employees[Math.floor(i/50)],primary:i%50===0});
 const groups=new Map(manifest.employees.map(e=>[e.recordId,{employee:e,items:[],sourceRow:0}])),used=new Set(),assigned=new Map();
 const present=value=>value!==undefined&&value!=='';
 for(const row of rows){
  const [code,name,payable,worked,kind,type,label,amount,reason,employeeId,recordId,month,version,salaryVersionId,operationKey,key]=row.cells,slot=slots.get(key),e=slot?.employee;
  if(!e||used.has(key)||JSON.stringify([code,name,employeeId,recordId,month,version,salaryVersionId,operationKey])!==JSON.stringify([e.employeeCode,e.employeeName,e.employeeId,e.recordId,manifest.month,String(e.version),e.salaryVersionId,e.operationKey]))fail('Payroll changes row '+row.row+': reference or system-managed identity fields changed or repeated. Use the original reserved rows.');
  used.add(key);const group=groups.get(e.recordId);
  if(slot.primary){group.payable=payable??'';group.worked=worked??'';group.reason=reason??'';group.sourceRow=row.row;}
  else if(present(payable)||present(worked))fail('Payroll changes row '+row.row+': repeated or conflicting day entries. Enter days only on the designated first employee row (green day cells).');
  const hasItem=[kind,type,label,amount].some(present)||(!slot.primary&&present(reason));
  if(hasItem){group.items.push({row:row.row,values:[e.employeeId,manifest.month,key,kind??'',type??'',label??'',amount??'',reason??'']});assigned.set(key,e.recordId);}
 }
 const previous=assigned.size?await prisma.auditLog.findMany({where:{action:'PAYROLL_ADJUSTMENT_IDENTITY',targetType:'Payroll',OR:[...assigned.keys()].map(key=>({metadata:{path:['operationKey'],equals:key}}))},select:{targetId:true,metadata:true}}):[];
 for(const entry of previous)if(assigned.get(entry.metadata.operationKey)!==entry.targetId)fail('An item identity was already used for another employee. Download a new template for new changes.');
 const payrollRows=[],items=Array.from({length:1300},()=>[]),locations={};
 for(const group of groups.values()){
  const e=group.employee,days=present(group.payable)||present(group.worked);
  payrollRows.push([e.employeeId,e.employeeName,e.recordId,manifest.month,String(e.version),e.salaryVersionId,e.operationKey,group.payable,group.worked,days?group.reason:group.reason||group.items[0]?.values[7]||'']);
  locations[e.recordId]=group.sourceRow;
  for(const item of group.items){if(item.row<2||item.row>1301)fail('Use the reserved item rows.');items[item.row-2]=item.values;}
 }
 const legacy=await makeWorkbook([{name:'Instructions',headers:['Setting','Value'],rows:[['Template version',LEGACY_VERSION],['Month',manifest.month]]},{name:'Payroll',headers:HEADERS.Payroll,rows:payrollRows},{name:'Adjustments',headers:HEADERS.Adjustments,rows:items}],new Date());
 const review=await importLegacyPreview(userId,legacy);
 review.errors=review.errors.map(error=>({...error,sheet:'Payroll changes',row:error.sheet==='Payroll'?locations[manifest.employees[error.row-2]?.recordId]||error.row:error.row}));
 return {...review,locations,templateVersion:VERSION};
}
module.exports={template,report,importPreview,HEADERS,VERSION,LEGACY_VERSION,V2_VERSION,V2_HEADERS,V3_HEADERS};
