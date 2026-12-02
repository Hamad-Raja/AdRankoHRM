'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),JSZip=require('jszip');
const {makeWorkbook}=require('../src/utils/reports-xlsx'),{readWorkbook}=require('../src/utils/payroll-workbook');
const schema=require('../src/validation/payroll-api.validation'),{randomUUID}=require('node:crypto');
const workbook=()=>makeWorkbook([{name:'Instructions',headers:['Setting','Value'],rows:[['Template version','ADRANKO_PAYROLL_ADJUSTMENTS_V1']]},{name:'Payroll',headers:['Employee ID','Days'],rows:[['synthetic',0]]},{name:'Adjustments',headers:['Title','Amount'],rows:[['Bonus','100.25']]}],new Date('2026-11-25T00:00Z'));
async function modify(work){const zip=await JSZip.loadAsync(await workbook());await work(zip);return zip.generateAsync({type:'nodebuffer'});}
test('payroll template reader preserves inline text, shared text and explicit zero',async()=>{
 const parsed=await readWorkbook(await workbook());assert.equal(parsed.Payroll[1].cells[1],'0');
 const bytes=await modify(async zip=>{const sheet=await zip.file('xl/worksheets/sheet2.xml').async('string');zip.file('xl/worksheets/sheet2.xml',sheet.replace(/<c r="A2"[^>]*>[\s\S]*?<\/c>/,'<c r="A2" t="s"><v>0</v></c>'));zip.file('xl/sharedStrings.xml','<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Shared employee</t></si></sst>');});assert.equal((await readWorkbook(bytes)).Payroll[1].cells[0],'Shared employee');
});
test('payroll reader rejects formulas, macros, external links and entity declarations',async()=>{
 for(const mutate of [async zip=>{const sheet=await zip.file('xl/worksheets/sheet2.xml').async('string');zip.file('xl/worksheets/sheet2.xml',sheet.replace('<v>0</v>','<f>1+1</f><v>0</v>'));},zip=>zip.file('xl/vbaProject.bin',Buffer.from('not executable')),async zip=>{const rel=await zip.file('xl/_rels/workbook.xml.rels').async('string');zip.file('xl/_rels/workbook.xml.rels',rel.replace('<Relationship Id=', '<Relationship TargetMode="External" Id='));},async zip=>{const sheet=await zip.file('xl/worksheets/sheet2.xml').async('string');zip.file('xl/worksheets/sheet2.xml','<!DOCTYPE worksheet [<!ENTITY x "unsafe">]>'+sheet);}])await assert.rejects(()=>modify(mutate).then(readWorkbook));
});
test('payroll reader bounds file bytes, expanded XML, rows, cells and malformed structure',async()=>{
 await assert.rejects(()=>readWorkbook(Buffer.alloc(2*1024*1024+1)));
 await assert.rejects(()=>modify(zip=>zip.file('xl/worksheets/sheet2.xml',' '.repeat(2*1024*1024+1))).then(readWorkbook));
 for(const edit of [text=>text.replace('<row r="2"','<row r="1302"'),text=>text.replace('r="B2"','r="A2"'),text=>text.replace('</sheetData>','</broken>')])await assert.rejects(()=>modify(async zip=>zip.file('xl/worksheets/sheet2.xml',edit(await zip.file('xl/worksheets/sheet2.xml').async('string')))).then(readWorkbook));
});
test('new batch contract rejects invalid identities/months, duplicates and excessive groups',()=>{
 const item={recordId:randomUUID(),operationKey:randomUUID(),expectedVersion:1,expectedSalaryVersionId:randomUUID(),reason:'Synthetic change',kind:'EDIT',workedDays:'0'};
 assert(schema.changes.safeParse({month:'2026-11',items:[item]}).success);
 for(const input of [{month:'2026-13',items:[item]},{month:'2026-11',items:[{...item,recordId:'not-an-id'}]},{month:'2026-11',items:[item,item]},{month:'2026-11',items:Array.from({length:26},()=>({...item,recordId:randomUUID()}))},{month:'2026-11',items:[{...item,expectedVersion:0}]}])assert.equal(schema.changes.safeParse(input).success,false);
});

test('shared writer emits W3CDTF timestamps for Date and string callers',async()=>{
 for(const input of [new Date('2026-12-02T00:00:00Z'),'2026-12-02T00:00:00Z']){const z=await JSZip.loadAsync(await makeWorkbook([{name:'Metadata',headers:['Setting','Value'],rows:[]}],input));const core=await z.file('docProps/core.xml').async('string');assert(core.includes('>2026-12-02T00:00:00.000Z</dcterms:created>'));const rels=await z.file('_rels/.rels').async('string');assert(rels.includes('http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties'));}
 });

test('report styling preserves every typed value and leaves import-template styling unchanged',async()=>{
 const sheets=[{name:'Report',headers:['Employee','Employment Status','Amount','Date','Note','Flag'],rows:[['Active','ACTIVE','00100.20','2026-12-01','=literal & <text>',true],['Long employee name '.repeat(5),'NOTICE_PERIOD',0,null,'line one\nline two',false],['Other','REJECTED',125.75,'2026-11-30','',null],['Exited','EXITED',null,null,null,null]]}];
 const plain=await makeWorkbook(sheets,new Date('2026-12-02T00:00Z'));
 const styled=await makeWorkbook(sheets,new Date('2026-12-02T00:00Z'),{report:true});
 const cells=async bytes=>{const zip=await JSZip.loadAsync(bytes),xml=await zip.file('xl/worksheets/sheet1.xml').async('string');return [...xml.matchAll(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)].map(match=>match[0].replace(/ s="\d+"/g,''));};
 assert.deepEqual(await cells(styled),await cells(plain));
 const z=await JSZip.loadAsync(styled),xml=await z.file('xl/worksheets/sheet1.xml').async('string'),style=await z.file('xl/styles.xml').async('string');
 assert.match(xml,/<pane ySplit="1"[^>]*state="frozen"/);
 assert.match(xml,/<autoFilter ref="A1:F5"/);
 assert.match(xml,/<row r="1" ht="36" customHeight="1"/);
 assert.match(xml,/<col min="1" max="1" width="54"/);
 for(const [cell,index]of [['B2',5],['B3',7],['B4',8],['B5',6],['A2',0],['A3',3],['C3',4]])assert.match(xml,new RegExp('<c r="'+cell+'" s="'+index+'"'));
 assert.match(style,/<color rgb="FFFFFFFF"/);assert.match(style,/FF065F46/);
 const template=await JSZip.loadAsync(plain);assert.match(await template.file('xl/styles.xml').async('string'),/<cellXfs count="3">/);
 assert.doesNotMatch(await template.file('xl/worksheets/sheet1.xml').async('string'),/s="[3-8]"/);
 const v=require('../src/validation/employee-record.validation');assert.deepEqual(v.exportFormat.parse({}),{format:'csv'});assert(v.exportFormat.safeParse({format:'xlsx'}).success);assert(!v.exportFormat.safeParse({format:'pdf'}).success);
});

test('one-sheet template manages identities, designated day rows and explicit V1/V2 imports',async()=>{
 const payrollPath=require.resolve('../src/services/payroll.service'),prismaPath=require.resolve('../src/config/prisma'),servicePath=require.resolve('../src/services/payroll-workbook.service');
 const originals=[payrollPath,prismaPath,servicePath].map(key=>[key,require.cache[key]]),records=Array.from({length:25},(_,i)=>({id:randomUUID(),employeeId:randomUUID(),employeeCode:'SYN-'+i,employeeName:'Synthetic '+i,month:'2026-11',version:1,salaryVersionId:randomUUID(),status:'DRAFT'}));let manifest;
 const payroll={list:async()=>({}),detail:async(_,id)=>records.find(r=>r.id===id),batchChanges:async(_,input)=>({results:input.items.map(i=>({recordId:i.recordId,outcome:'READY',previewHash:'a'.repeat(64)})),totals:{before:'0.00',after:'0.00',impact:'0.00'},failed:0})};
 require.cache[payrollPath]={exports:payroll};require.cache[prismaPath]={exports:{auditLog:{create:async({data})=>{manifest=data.metadata;},findFirst:async()=>({metadata:manifest}),findMany:async()=>[]}}};delete require.cache[servicePath];
 try{
  const service=require(servicePath),bytes=await service.template('synthetic',{month:'2026-11',recordIds:records.map(r=>r.id)}),parsed=await readWorkbook(bytes),zip=await JSZip.loadAsync(bytes);
  assert.equal(parsed['Payroll changes'].length,1251);assert.deepEqual(Object.keys(parsed),['Instructions','Payroll changes']);assert.equal(manifest.slots,1250);
  assert.match(await zip.file('xl/worksheets/sheet2.xml').async('string'),/<dataValidations count="2">/);
  assert.match(await zip.file('xl/worksheets/sheet2.xml').async('string'),/hidden="1"/);
  const sheet=await zip.file('xl/worksheets/sheet2.xml').async('string');zip.file('xl/worksheets/sheet2.xml',sheet.replace(/<c r="D2"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/,'<c r="D2" t="n"><v>0</v></c>').replace(/<c r="I2"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/,'<c r="I2" t="inlineStr"><is><t>Synthetic explicit zero</t></is></c>'));
  const filled=await zip.generateAsync({type:'nodebuffer'}),a=await service.importPreview('synthetic',filled),b=await service.importPreview('synthetic',filled);assert.deepEqual(a.input,b.input);assert.equal(a.input.items[0].workedDays,'0');assert.equal(a.input.items[0].operationKey,manifest.employees[0].operationKey);
  const repeated=await JSZip.loadAsync(filled);repeated.file('xl/worksheets/sheet2.xml',(await repeated.file('xl/worksheets/sheet2.xml').async('string')).replace(/<c r="D3"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/,'<c r="D3" t="n"><v>0</v></c>'));await assert.rejects(()=>repeated.generateAsync({type:'nodebuffer'}).then(buffer=>service.importPreview('synthetic',buffer)),/repeated or conflicting day entries/);
  manifest.version=service.V2_VERSION;for(const e of manifest.employees)e.choice=e.employeeCode+' — '+e.employeeName;
  const v2=await makeWorkbook([{name:'Instructions',headers:['Setting','Value'],rows:[['Template version',service.V2_VERSION],['Month',manifest.month],['Template ID',manifest.templateId]]},{name:'Payroll',headers:service.V2_HEADERS.Payroll,rows:manifest.employees.map((e,i)=>[e.employeeCode,e.employeeName,'',i===0?'0':'',i===0?'Synthetic V2':'',e.choice,e.employeeId,e.recordId,manifest.month,String(e.version),e.salaryVersionId,e.operationKey])},{name:'Adjustments',headers:service.V2_HEADERS.Adjustments,rows:[]}],new Date());assert.equal((await service.importPreview('synthetic',v2)).input.items[0].workedDays,'0');
  const r=records[0],legacy=await makeWorkbook([{name:'Instructions',headers:['Setting','Value'],rows:[['Template version',service.LEGACY_VERSION],['Month','2026-11']]},{name:'Payroll',headers:service.HEADERS.Payroll,rows:[[r.employeeId,r.employeeName,r.id,r.month,'1',r.salaryVersionId,randomUUID(),'','0','Synthetic V1 compatibility']]},{name:'Adjustments',headers:service.HEADERS.Adjustments,rows:[]}],new Date());
  assert.equal((await service.importPreview('synthetic',legacy)).input.items[0].workedDays,'0');
  const unknown=await JSZip.loadAsync(legacy);unknown.file('xl/worksheets/sheet1.xml',(await unknown.file('xl/worksheets/sheet1.xml').async('string')).replace(service.LEGACY_VERSION,'UNSUPPORTED_VERSION'));await assert.rejects(()=>unknown.generateAsync({type:'nodebuffer'}).then(buffer=>service.importPreview('synthetic',buffer)),/Unsupported template version/);
 }finally{for(const[key,value]of originals){if(value)require.cache[key]=value;else delete require.cache[key];}}
});
