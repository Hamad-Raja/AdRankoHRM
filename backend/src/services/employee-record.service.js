'use strict';
const prisma=require('../config/prisma');
const {Prisma}=require('../generated/prisma/client.ts');
const {actor,fail}=require('./organization.service');
const {localParts}=require('../utils/office-schedule');
const {statusOn}=require('../utils/employment-status');
const {normalizedCnic}=require('../validation/employee-record.validation');
const {moneyToMinor,moneyFromMinor}=require('../utils/payroll-values');
const date=value=>new Date(value+'T00:00:00Z');
const day=value=>value?.toISOString().slice(0,10)||null;
const instant=value=>value?.toISOString()||null;
function maskCnic(value){return /^\d{5}-\d{7}-\d$/.test(value||'')?value.slice(0,5)+'-*******-'+value.slice(-1):null;}
function pageInfo(page,pageSize,total){return {page,pageSize,total,totalPages:Math.max(1,Math.ceil(total/pageSize))};}
// Domain queries are enforced READ ONLY. Sensitive-read audit evidence is the
// sole write, separately committed after the consistent snapshot succeeds.
async function read(userId,action,employeeId,work){
 const result=await prisma.$transaction(async tx=>{
  await tx.$executeRaw`SET TRANSACTION READ ONLY`;
  const user=await actor(tx,userId,false);if(user.role!=='ADMIN')fail(403,'Employee Records is restricted to Admin.','FORBIDDEN');
  return work(tx,date(localParts(new Date(),'Asia/Karachi').date));
 },{isolationLevel:'RepeatableRead',maxWait:5000,timeout:20000});
 await prisma.auditLog.create({data:{actorUserId:userId,action,success:true,targetType:'EmployeeRecords',targetId:employeeId||null}});
 return result;
}
async function employee(tx,id){const value=await tx.employee.findUnique({where:{id},select:{id:true,fullName:true,employeeCode:true,cnic:true,personalEmail:true,phone:true,location:true,address:true,emergencyContactName:true,emergencyContactPhone:true,emergencyContactRelationship:true,user:{select:{status:true,email:true}},createdAt:true}});if(!value)fail(404,'Employee record not found.','NOT_FOUND');return value;}
const episodeSelect={id:true,startDate:true,endDate:true,status:true,statusEffectiveDate:true,employmentType:true};
function episodeView(row){return {id:row.id,startDate:day(row.startDate),endDate:day(row.endDate),recordedStatus:row.status,statusEffectiveDate:day(row.statusEffectiveDate),employmentType:row.employmentType};}
const placementSelect={id:true,effectiveFrom:true,effectiveTo:true,reason:true,designation:{select:{name:true}},department:{select:{name:true}},campaign:{select:{name:true}},team:{select:{name:true}},reportingManager:{select:{displayName:true}}};
function placementView(row){return row?{id:row.id,from:day(row.effectiveFrom),to:day(row.effectiveTo),designation:row.designation?.name||null,department:row.department?.name||null,campaign:row.campaign?.name||null,team:row.team?.name||null,reportingManager:row.reportingManager?.displayName||null,reason:row.reason}:null;}
const exitSelect={id:true,kind:true,source:true,reason:true,preparationReason:true,noticeDays:true,receivedDate:true,proposedLastDate:true,confirmedLastDate:true,employmentEndDate:true,finalShiftStart:true,accessCutoff:true,completedAt:true,approvedAt:true,terminationCategory:true,noticeHandling:true,managerReviewedAt:true,reviewer:{select:{displayName:true}},preparer:{select:{displayName:true}},approver:{select:{displayName:true}}};
function exitView(row){return row?{id:row.id,kind:row.kind,source:row.source,reason:row.preparationReason||row.reason,originalReason:row.reason,noticeDays:row.noticeDays,receivedDate:day(row.receivedDate),proposedLastDate:day(row.proposedLastDate),lastWorkingShiftDate:day(row.confirmedLastDate),employmentEndDate:day(row.employmentEndDate),finalShiftStart:instant(row.finalShiftStart),accessCutoff:instant(row.accessCutoff),completedAt:instant(row.completedAt),approvedAt:instant(row.approvedAt),approvedBy:row.approver?.displayName||null,preparedBy:row.preparer?.displayName||null,reviewedBy:row.reviewer?.displayName||null,reviewedAt:instant(row.managerReviewedAt),terminationCategory:row.terminationCategory,noticeHandling:row.noticeHandling}:null;}
async function completedExit(tx,employeeId,episodeId){return episodeId?tx.employmentCase.findFirst({where:{employeeId,episodeId,kind:{in:['RESIGNATION','TERMINATION']},state:'COMPLETED'},select:exitSelect,orderBy:[{completedAt:'desc'},{id:'desc'}]}):null;}
// One dated interpretation is shared by directory rows, totals and CSV export.
function directoryCte(asOf){return Prisma.sql`WITH classified AS (
 SELECT e.id,e."fullName",e."employeeCode",e.cnic,ep.id AS "episodeId",ep."startDate" AS joined,ep."endDate" AS "periodEnd",
 CASE WHEN ep.id IS NULL THEN 'NO_EMPLOYMENT' WHEN ep."startDate">${asOf}::date THEN 'FUTURE_START'
 WHEN ep."endDate"<${asOf}::date THEN 'EXITED'
 ELSE coalesce((SELECT ev."toStatus"::text FROM employment_status_events ev WHERE ev."employmentEpisodeId"=ep.id AND ev."effectiveDate"<=${asOf}::date ORDER BY ev."effectiveDate" DESC,ev."createdAt" DESC,ev.id DESC LIMIT 1),
 (SELECT ev."fromStatus"::text FROM employment_status_events ev WHERE ev."employmentEpisodeId"=ep.id AND ev."effectiveDate">${asOf}::date ORDER BY ev."effectiveDate",ev."createdAt",ev.id LIMIT 1),CASE WHEN ep."statusEffectiveDate"<=${asOf}::date THEN ep.status::text END,'UNKNOWN') END AS status
 FROM employees e LEFT JOIN LATERAL (SELECT ep.id,ep."startDate",ep."endDate",ep.status,ep."statusEffectiveDate" FROM employment_episodes ep WHERE ep."employeeId"=e.id ORDER BY (ep."startDate"<=${asOf}::date) DESC,CASE WHEN ep."startDate"<=${asOf}::date THEN ep."startDate" END DESC,ep."startDate",ep.id DESC LIMIT 1) ep ON true
), placed AS (
 SELECT c.*,a."departmentId",a."teamId",a.department,a.team,a.designation,x."employmentEndDate" AS "exitDate",
 CASE WHEN c.status='EXITED' THEN coalesce(x."confirmedLastDate",c."periodEnd") END AS "lastWorkingDay"
 FROM classified c LEFT JOIN LATERAL (
 SELECT a."departmentId",a."teamId",d.name AS department,t.name AS team,g.name AS designation FROM organization_assignments a
 LEFT JOIN organization_units d ON d.id=a."departmentId" LEFT JOIN organization_units t ON t.id=a."teamId" LEFT JOIN organization_units g ON g.id=a."designationId"
 WHERE a."employeeId"=c.id AND a."effectiveFrom"<=least(coalesce(c."periodEnd",${asOf}::date),${asOf}::date)
 AND (c."episodeId" IS NULL OR a."effectiveTo" IS NULL OR a."effectiveTo">=c.joined)
 ORDER BY a."effectiveFrom" DESC,a.id DESC LIMIT 1
 ) a ON true LEFT JOIN LATERAL (
 SELECT x."employmentEndDate",x."confirmedLastDate" FROM employment_cases x WHERE x."employeeId"=c.id AND x."episodeId"=c."episodeId" AND x.state='COMPLETED' AND x.kind IN ('RESIGNATION','TERMINATION') ORDER BY x."completedAt" DESC,x.id DESC LIMIT 1
 ) x ON true
)`;}
function directoryWhere(input){const cnic=normalizedCnic(input.query);return Prisma.sql`
 (${input.query}='' OR position(lower(${input.query}) in lower(p."fullName"))>0 OR position(lower(${input.query}) in lower(p."employeeCode"))>0 OR (${cnic}::text IS NOT NULL AND p.cnic=${cnic}))
 AND (${input.status}='' OR p.status=${input.status}) AND (${input.departmentId}='' OR p."departmentId"=nullif(${input.departmentId},'')::uuid) AND (${input.teamId}='' OR p."teamId"=nullif(${input.teamId},'')::uuid)`;}
const directoryFields=Prisma.sql`id,"fullName","employeeCode",CASE WHEN cnic ~ '^[0-9]{5}-[0-9]{7}-[0-9]$' THEN left(cnic,5)||'-*******-'||right(cnic,1) END AS "maskedCnic",status,joined,department,team,designation,"lastWorkingDay","exitDate"`;
async function search(userId,input){return read(userId,'EMPLOYEE_RECORDS_SEARCHED',null,async(tx,asOf)=>{
 const [result]=await tx.$queryRaw(Prisma.sql`${directoryCte(asOf)},matching AS (SELECT ${directoryFields} FROM placed p WHERE ${directoryWhere(input)}),
 bounds AS (SELECT count(*)::int AS total,least(${input.page},greatest(1,ceil(count(*)::numeric/${input.pageSize})::int))::int AS page FROM matching),
 paged AS (SELECT * FROM matching ORDER BY "fullName",id LIMIT ${input.pageSize} OFFSET (SELECT (page-1)*${input.pageSize} FROM bounds))
 SELECT bounds.total,bounds.page,coalesce((SELECT jsonb_agg(to_jsonb(paged) ORDER BY "fullName",id) FROM paged),'[]'::jsonb) AS employees FROM bounds`);
 return {...pageInfo(result.page,input.pageSize,result.total),employees:result.employees};
 });}
async function directoryMeta(userId){return read(userId,'EMPLOYEE_RECORD_DIRECTORY_READ',null,async(tx,asOf)=>{
 const [overall]=await tx.$queryRaw(Prisma.sql`${directoryCte(asOf)} SELECT count(*)::int AS total,count(*) FILTER(WHERE status='ACTIVE')::int AS active,count(*) FILTER(WHERE status='NOTICE_PERIOD')::int AS "onNotice",count(*) FILTER(WHERE status='EXITED')::int AS exited FROM classified`);
 const units=await tx.organizationUnit.findMany({where:{kind:{in:['DEPARTMENT','TEAM']}},select:{id:true,kind:true,name:true,departmentId:true,archivedAt:true},orderBy:[{name:'asc'},{id:'asc'}]});
 return {asOf:day(asOf),overall,departments:units.filter(u=>u.kind==='DEPARTMENT').map(u=>({id:u.id,name:u.name,archived:Boolean(u.archivedAt)})),teams:units.filter(u=>u.kind==='TEAM').map(u=>({id:u.id,name:u.name,departmentId:u.departmentId,archived:Boolean(u.archivedAt)}))};
 });}
async function exportDirectory(userId,input,format='csv'){return read(userId,'EMPLOYEE_RECORD_DIRECTORY_EXPORTED',null,async(tx,asOf)=>{
 const rows=await tx.$queryRaw(Prisma.sql`${directoryCte(asOf)} SELECT p."fullName",p."employeeCode",p.department,p.team,p.designation,to_char(p.joined,'YYYY-MM-DD') AS joined,p.status,to_char(p."lastWorkingDay",'YYYY-MM-DD') AS "lastWorkingDay" FROM placed p WHERE ${directoryWhere(input)} ORDER BY p."fullName",p.id LIMIT 10001`);
 if(rows.length>10000)fail(413,'Export is limited to 10,000 employees. Narrow the directory filters.','EXPORT_TOO_LARGE');
 if(format==='xlsx')return require('../utils/reports-xlsx').makeWorkbook([{name:'Employee Records',headers:['#','Employee','Code','Department','Team','Designation','Joined','Employment Status','Last Working Day'],rows:rows.map((row,index)=>[index+1,row.fullName,row.employeeCode,row.department,row.team,row.designation,row.joined,row.status,row.lastWorkingDay])}],asOf,{report:true});
 const {csvCell}=require('../utils/reports-export');const lines=[['#','Employee','Code','Department','Team','Designation','Joined','Employment Status','Last Working Day'].map(v=>csvCell(v)).join(',')];let bytes=Buffer.byteLength(lines[0],'utf8')+3;
 for(const [index,row]of rows.entries()){const line=[csvCell(index+1),csvCell(row.fullName),csvCell(row.employeeCode,'identifier'),csvCell(row.department),csvCell(row.team),csvCell(row.designation),csvCell(row.joined),csvCell(row.status),csvCell(row.lastWorkingDay)].join(',');bytes+=Buffer.byteLength(line,'utf8')+2;if(bytes>32*1024*1024)fail(413,'Export is too large. Narrow the directory filters.','EXPORT_TOO_LARGE');lines.push(line);}
 return '\ufeff'+lines.join('\r\n')+'\r\n';
 });}
async function financialTotals(tx,id,month,asOf){
 const where={currency:'PKR',paidOn:{lte:asOf},payrollRecord:{employeeId:id,status:'PAID',...(month?{payrollMonth:date(month+'-01')}:{})}};
 const aggregate=await tx.payrollPayment.aggregate({where,_sum:{amount:true},_count:{_all:true}});
 // One payment per payroll is constrained by payroll_payment_record_key.
 return {totalRecordedPayments:aggregate._sum.amount?.toFixed(2)||'0.00',paidPayrollCount:aggregate._count._all,currency:'PKR'};
}
async function applicableSalary(tx,id,asOf){
 const context=day(asOf),month=context.slice(0,7);
 // Same rehire exclusions/month boundary as employment.salaryBoundaries(),
 // bounded to the latest boundary applicable to this period's actual date.
 const [boundary]=await tx.$queryRaw`SELECT "rehirePlan" FROM employment_cases WHERE "employeeId"=${id}::uuid AND kind='REHIRE' AND state IN ('APPROVED','COMPLETED') AND "rehirePlan"->>'joiningDate'<=${context} ORDER BY "accessCutoff" DESC,id DESC LIMIT 1`;
 const plan=boundary?.rehirePlan;
 const row=await tx.employeeSalaryVersion.findFirst({where:{employeeId:id,effectiveMonth:{lte:date(month+'-01'),...(plan?{gte:date(plan.joiningDate.slice(0,7)+'-01')}:{})},...(plan?{id:{notIn:plan.priorSalaryVersionIds||[]}}:{})},orderBy:[{effectiveMonth:'desc'},{revision:'desc'},{id:'desc'}],select:{id:true,effectiveMonth:true,revision:true,monthlyBasic:true,currency:true}});
 return row?{id:row.id,effectiveMonth:day(row.effectiveMonth).slice(0,7),revision:row.revision,monthlyBasic:row.monthlyBasic.toFixed(2),currency:row.currency}:null;
}
async function contextPeriod(tx,id,asOf){
 let episode=await tx.employmentEpisode.findFirst({where:{employeeId:id,startDate:{lte:asOf}},select:episodeSelect,orderBy:[{startDate:'desc'},{id:'desc'}]});
 if(!episode)episode=await tx.employmentEpisode.findFirst({where:{employeeId:id},select:episodeSelect,orderBy:[{startDate:'asc'},{id:'asc'}]});
 return episode;
}
async function effectiveStatus(tx,episode,asOf){
 if(!episode)return 'NO_EMPLOYMENT';if(episode.startDate>asOf)return 'FUTURE_START';if(episode.endDate&&episode.endDate<asOf)return 'EXITED';
 const prior=await tx.employmentStatusEvent.findFirst({where:{employmentEpisodeId:episode.id,effectiveDate:{lte:asOf}},orderBy:[{effectiveDate:'desc'},{createdAt:'desc'},{id:'desc'}]});const next=prior?null:await tx.employmentStatusEvent.findFirst({where:{employmentEpisodeId:episode.id,effectiveDate:{gt:asOf}},orderBy:[{effectiveDate:'asc'},{createdAt:'asc'},{id:'asc'}]});return statusOn({...episode,statusEvents:[prior||next].filter(Boolean)},day(asOf))||'UNKNOWN';
}
async function financialOverview(tx,id,episode,asOf){
 const salaryContext=!episode?'NO_EMPLOYMENT':episode.startDate>asOf?'FUTURE_START':episode.endDate&&episode.endDate<=asOf?'FORMER':'CURRENT',salaryDate=episode?.endDate&&episode.endDate<asOf?episode.endDate:asOf;
 // Admin-finalized payroll only, once per employee/month; salary revisions and
 // payments are deliberately not joined into this distinct obligation total.
 const approved=await tx.payrollRecord.aggregate({where:{employeeId:id,currency:'PKR',status:{in:['APPROVED','PAID']},payrollMonth:{lte:date(day(asOf).slice(0,7)+'-01')}},_sum:{netPay:true},_count:{_all:true}});
 return {asOf:day(asOf),salaryContext,period:episode?episodeView(episode):null,latestApplicableSalary:episode&&salaryContext!=='FUTURE_START'?await applicableSalary(tx,id,salaryDate):null,approvedPayroll:{totalNetAmount:approved._sum.netPay?.toFixed(2)||'0.00',payrollCount:approved._count._all,currency:'PKR'},lifetime:await financialTotals(tx,id,undefined,asOf)};
}
async function serviceDuration(tx,id,episodeId,asOf){
 // Calendar service uses inclusive date-only periods. range_agg merges overlaps;
 // future periods and closed periods without a known end cannot invent service.
 const [value]=await tx.$queryRaw`WITH dated AS (
  SELECT e.id,e."startDate",CASE WHEN e."endDate" IS NOT NULL THEN least(e."endDate",${asOf}::date)
   WHEN coalesce((SELECT s."toStatus"::text FROM employment_status_events s WHERE s."employmentEpisodeId"=e.id AND s."effectiveDate"<=${asOf}::date ORDER BY s."effectiveDate" DESC,s."createdAt" DESC,s.id DESC LIMIT 1),
    (SELECT s."fromStatus"::text FROM employment_status_events s WHERE s."employmentEpisodeId"=e.id AND s."effectiveDate">${asOf}::date ORDER BY s."effectiveDate",s."createdAt",s.id LIMIT 1),CASE WHEN e."statusEffectiveDate"<=${asOf}::date THEN e.status::text END,'UNKNOWN') NOT IN ('EXITED','UNKNOWN') THEN ${asOf}::date END AS finish
  FROM employment_episodes e WHERE e."employeeId"=${id}::uuid AND e."startDate"<=${asOf}::date
 ), merged AS (SELECT range_agg(daterange("startDate",finish+1,'[)')) FILTER(WHERE finish IS NOT NULL AND finish>="startDate") AS spans FROM dated)
 SELECT coalesce((SELECT sum(upper(s)-lower(s))::int FROM merged,unnest(spans) s),0)::int AS "overallDays",
 (SELECT (finish-"startDate"+1)::int FROM dated WHERE id=${episodeId}::uuid AND finish>="startDate") AS "periodDays",
 (SELECT count(*)::int FROM dated WHERE finish IS NULL) AS "incompletePeriods"`;
 return {...value,asOf:day(asOf),basis:'INCLUSIVE_CALENDAR_DATES'};
}
async function recentActivity(tx,id,asOf){
 const now=new Date(),rows=[];
 const payments=await tx.payrollPayment.findMany({where:{paidOn:{lte:asOf},recordedAt:{lte:now},payrollRecord:{employeeId:id,status:'PAID'}},take:2,orderBy:[{recordedAt:'desc'},{id:'desc'}],select:{id:true,amount:true,recordedAt:true,payrollRecord:{select:{payrollMonth:true}}}});for(const p of payments)rows.push({id:'payment-'+p.id,type:'PAYMENT',title:'Salary payment recorded',detail:'PKR '+p.amount.toFixed(2)+' · '+day(p.payrollRecord.payrollMonth).slice(0,7),recordedAt:instant(p.recordedAt)});
 const docs=await tx.employeeDocument.findMany({where:{employeeId:id,createdAt:{lte:now}},take:2,orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true,title:true,createdAt:true}});for(const d of docs)rows.push({id:'document-'+d.id,type:'DOCUMENT',title:'Document uploaded',detail:d.title,recordedAt:instant(d.createdAt)});
 const events=await tx.employmentStatusEvent.findMany({where:{employmentEpisode:{employeeId:id},effectiveDate:{lte:asOf},createdAt:{lte:now}},take:2,orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true,toStatus:true,effectiveDate:true,createdAt:true}});for(const e of events)rows.push({id:'status-'+e.id,type:'STATUS',title:'Employment status recorded',detail:e.toStatus+' · effective '+day(e.effectiveDate),recordedAt:instant(e.createdAt)});
 const audits=await tx.auditLog.findMany({where:{action:'EMPLOYEE_PROFILE_UPDATED',targetType:'Employee',targetId:id,success:true,createdAt:{lte:now}},take:1,orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true,createdAt:true}});for(const a of audits)rows.push({id:'profile-'+a.id,type:'PROFILE',title:'Profile details updated',detail:null,recordedAt:instant(a.createdAt)});
 return rows.sort((a,b)=>b.recordedAt.localeCompare(a.recordedAt)||b.id.localeCompare(a.id)).slice(0,5);
}
async function summary(userId,id){return read(userId,'EMPLOYEE_RECORD_SUMMARY_READ',id,async(tx,asOf)=>{
 const person=await employee(tx,id);
 const episode=await contextPeriod(tx,id,asOf);
 const end=episode?.endDate&&episode.endDate<asOf?episode.endDate:asOf;
 const placement=await tx.organizationAssignment.findFirst({where:{employeeId:id,effectiveFrom:{lte:end},...(episode?{OR:[{effectiveTo:null},{effectiveTo:{gte:episode.startDate}}]}:{})},select:placementSelect,orderBy:[{effectiveFrom:'desc'},{id:'desc'}]});
 const exit=await completedExit(tx,id,episode?.id);
 const legacyExit=episode?.endDate&&!exit?await tx.employmentStatusEvent.findFirst({where:{employmentEpisodeId:episode.id,toStatus:'EXITED'},orderBy:[{effectiveDate:'desc'},{createdAt:'desc'},{id:'desc'}],select:{reason:true}}):null;
 const status=await effectiveStatus(tx,episode,asOf),financial=await financialOverview(tx,id,episode,asOf);
 const recentEvents=episode?await tx.employmentStatusEvent.findMany({where:{employmentEpisodeId:episode.id},orderBy:[{effectiveDate:'desc'},{createdAt:'desc'},{id:'desc'}],take:5,select:{id:true,toStatus:true,effectiveDate:true,reason:true}}):[];
 return {asOf:day(asOf),employee:{id:person.id,fullName:person.fullName,employeeCode:person.employeeCode,maskedCnic:maskCnic(person.cnic),status,accountStatus:person.user?.status||null,phone:person.phone,personalEmail:person.personalEmail,loginEmail:person.user?.email||null},profile:{personalEmail:person.personalEmail,phone:person.phone,location:person.location,address:person.address,emergencyContactName:person.emergencyContactName,emergencyContactRelationship:person.emergencyContactRelationship,emergencyContactPhone:person.emergencyContactPhone},financial,service:await serviceDuration(tx,id,episode?.id||null,asOf),activity:await recentActivity(tx,id,asOf),period:episode?episodeView(episode):null,placement:placementView(placement),exit:exitView(exit),recordedExitReason:exit?.preparationReason||exit?.reason||legacyExit?.reason||null,latestApplicableSalary:financial.latestApplicableSalary,lifetime:financial.lifetime,recentEvents:recentEvents.map(e=>({id:e.id,status:e.toStatus,effectiveDate:day(e.effectiveDate),reason:e.reason}))};
 });}
async function rehireHistory(tx,id,input){
 const where={employeeId:id,kind:'REHIRE',state:'COMPLETED',resultEpisodeId:{not:null}},total=await tx.employmentCase.count({where});
 const rows=await tx.$queryRaw`SELECT c.id,n.id AS "resultEpisodeId",n."startDate" AS "joiningDate",n."endDate" AS "resultEnd",n.status AS "resultStatus",n."statusEffectiveDate" AS "resultStatusEffectiveDate",o.id AS "priorEpisodeId",o."startDate" AS "priorStart",o."endDate" AS "priorEnd",x.id AS "priorExitId",x.kind AS "priorExitKind",u."displayName" AS "approvedBy",c."approvedAt"
 FROM employment_cases c JOIN employment_episodes n ON n.id=c."resultEpisodeId" AND n."employeeId"=c."employeeId" LEFT JOIN users u ON u.id=c."approvedById"
 LEFT JOIN LATERAL (SELECT e.id,e."startDate",e."endDate" FROM employment_episodes e WHERE e."employeeId"=c."employeeId" AND e."endDate"<n."startDate" AND (c."episodeId" IS NULL OR c."episodeId"=e.id) ORDER BY e."endDate" DESC,e."startDate" DESC,e.id DESC LIMIT 1) o ON true
 LEFT JOIN LATERAL (SELECT z.id,z.kind FROM employment_cases z WHERE z."employeeId"=c."employeeId" AND z."episodeId"=o.id AND z.state='COMPLETED' AND z.kind IN ('RESIGNATION','TERMINATION') ORDER BY z."completedAt" DESC,z.id DESC LIMIT 1) x ON true
 WHERE c."employeeId"=${id}::uuid AND c.kind='REHIRE' AND c.state='COMPLETED' ORDER BY n."startDate" DESC,c.id DESC LIMIT ${input.pageSize} OFFSET ${(input.rehirePage-1)*input.pageSize}`;
 return {...pageInfo(input.rehirePage,input.pageSize,total),rows:rows.map(r=>({...r,joiningDate:day(r.joiningDate),resultEnd:day(r.resultEnd),resultStatusEffectiveDate:day(r.resultStatusEffectiveDate),priorStart:day(r.priorStart),priorEnd:day(r.priorEnd),approvedAt:instant(r.approvedAt)}))};
}
async function history(userId,id,input){return read(userId,'EMPLOYEE_RECORD_HISTORY_READ',id,async(tx,asOf)=>{
 await employee(tx,id);const where={employeeId:id};const total=await tx.employmentEpisode.count({where});const rows=await tx.employmentEpisode.findMany({where,select:episodeSelect,orderBy:[{startDate:'desc'},{id:'desc'}],skip:(input.page-1)*input.pageSize,take:input.pageSize});return {asOf:day(asOf),...pageInfo(input.page,input.pageSize,total),periods:rows.map(episodeView),rehire:await rehireHistory(tx,id,input)};
 });}
async function period(userId,id,episodeId,input){return read(userId,'EMPLOYEE_RECORD_PERIOD_READ',id,async(tx,asOf)=>{
 const episode=await tx.employmentEpisode.findFirst({where:{id:episodeId,employeeId:id},select:episodeSelect});if(!episode)fail(404,'Employment period not found.','NOT_FOUND');
 const eventsWhere={employmentEpisodeId:episodeId},placementWhere={employeeId:id,...(episode.endDate?{effectiveFrom:{lte:episode.endDate}}:{}),OR:[{effectiveTo:null},{effectiveTo:{gte:episode.startDate}}]};
 const eventsTotal=await tx.employmentStatusEvent.count({where:eventsWhere}),assignmentsTotal=await tx.organizationAssignment.count({where:placementWhere});
 const events=await tx.employmentStatusEvent.findMany({where:eventsWhere,select:{id:true,fromStatus:true,toStatus:true,effectiveDate:true,reason:true,createdAt:true,actor:{select:{displayName:true}},approvedBy:{select:{displayName:true}},approvedAt:true},orderBy:[{effectiveDate:'asc'},{createdAt:'asc'},{id:'asc'}],skip:(input.eventsPage-1)*input.pageSize,take:input.pageSize});
 const assignments=await tx.organizationAssignment.findMany({where:placementWhere,select:placementSelect,orderBy:[{effectiveFrom:'desc'},{id:'desc'}],skip:(input.assignmentsPage-1)*input.pageSize,take:input.pageSize});
 const reference=episode.endDate&&episode.endDate<asOf?episode.endDate:asOf;const latestPlacement=await tx.organizationAssignment.findFirst({where:{...placementWhere,effectiveFrom:{lte:reference}},select:placementSelect,orderBy:[{effectiveFrom:'desc'},{id:'desc'}]});return {asOf:day(asOf),status:await effectiveStatus(tx,episode,asOf),service:await serviceDuration(tx,id,episodeId,asOf),placement:placementView(latestPlacement),period:episodeView(episode),exit:exitView(await completedExit(tx,id,episodeId)),events:{...pageInfo(input.eventsPage,input.pageSize,eventsTotal),rows:events.map(e=>({id:e.id,from:e.fromStatus,to:e.toStatus,effectiveDate:day(e.effectiveDate),reason:e.reason,actor:e.actor.displayName,approvedBy:e.approvedBy?.displayName||null,approvedAt:instant(e.approvedAt),recordedAt:instant(e.createdAt)}))},assignments:{...pageInfo(input.assignmentsPage,input.pageSize,assignmentsTotal),rows:assignments.map(placementView)}};
 });}
async function finances(userId,id,input){return read(userId,'EMPLOYEE_RECORD_FINANCES_READ',id,async(tx,asOf)=>{
 await employee(tx,id);const episode=await contextPeriod(tx,id,asOf),overview=await financialOverview(tx,id,episode,asOf);
 const where={currency:'PKR',paidOn:{lte:asOf},payrollRecord:{employeeId:id,status:'PAID',...(input.month?{payrollMonth:date(input.month+'-01')}:{})}};
 const total=await tx.payrollPayment.count({where}),salaryTotal=await tx.employeeSalaryVersion.count({where:{employeeId:id}});
 const rows=await tx.payrollPayment.findMany({where,select:{id:true,amount:true,currency:true,paidOn:true,recordedAt:true,payrollRecord:{select:{id:true,payrollMonth:true,status:true,monthlyBasic:true,netPay:true}}},orderBy:[{paidOn:'desc'},{recordedAt:'desc'},{id:'desc'}],skip:(input.page-1)*input.pageSize,take:input.pageSize});
 const payrollWhere={employeeId:id,...(input.month?{payrollMonth:date(input.month+'-01')}:{})},payrollTotal=await tx.payrollRecord.count({where:payrollWhere});
 const payrollRows=await tx.payrollRecord.findMany({where:payrollWhere,select:{id:true,payrollMonth:true,status:true,currency:true,monthlyBasic:true,earnedBasic:true,additionalEarnings:true,totalDeductions:true,netPay:true,payment:{select:{amount:true,paidOn:true}}},orderBy:[{payrollMonth:'desc'},{id:'desc'}],skip:(input.page-1)*input.pageSize,take:input.pageSize});
 const salaries=await tx.employeeSalaryVersion.findMany({where:{employeeId:id},select:{id:true,effectiveMonth:true,monthlyBasic:true,currency:true,revision:true,reason:true,createdAt:true,previous:{select:{employeeId:true,effectiveMonth:true,monthlyBasic:true}}},orderBy:[{effectiveMonth:'desc'},{revision:'desc'},{id:'desc'}],skip:(input.salaryPage-1)*input.pageSize,take:input.pageSize});
 return {...overview,filtered:await financialTotals(tx,id,input.month,asOf),month:input.month||null,payrolls:{...pageInfo(input.page,input.pageSize,payrollTotal),rows:payrollRows.map(r=>({id:r.id,payrollId:r.id,month:day(r.payrollMonth).slice(0,7),monthlyBasic:r.monthlyBasic.toFixed(2),earnedBasic:r.earnedBasic.toFixed(2),additionalEarnings:r.additionalEarnings.toFixed(2),totalDeductions:r.totalDeductions.toFixed(2),netPay:r.netPay.toFixed(2),paidAmount:r.status==='PAID'&&r.payment&&r.payment.paidOn<=asOf?r.payment.amount.toFixed(2):null,paidOn:day(r.payment?.paidOn),futurePayment:Boolean(r.payment&&r.payment.paidOn>asOf),status:r.status,currency:r.currency}))},payments:{...pageInfo(input.page,input.pageSize,total),rows:rows.map(r=>({id:r.id,payrollId:r.payrollRecord.id,month:day(r.payrollRecord.payrollMonth).slice(0,7),paidAmount:r.amount.toFixed(2),monthlyBasic:r.payrollRecord.monthlyBasic.toFixed(2),netPay:r.payrollRecord.netPay.toFixed(2),currency:r.currency,paidOn:day(r.paidOn),recordedAt:instant(r.recordedAt),status:r.payrollRecord.status}))},salaries:{...pageInfo(input.salaryPage,input.pageSize,salaryTotal),rows:salaries.map(s=>{const previous=s.previous&&s.previous.employeeId===id&&day(s.previous.effectiveMonth)===day(s.effectiveMonth)?s.previous:null,change=previous?moneyToMinor(s.monthlyBasic.toFixed(2))-moneyToMinor(previous.monthlyBasic.toFixed(2)):null;return {id:s.id,effectiveMonth:day(s.effectiveMonth).slice(0,7),monthlyBasic:s.monthlyBasic.toFixed(2),revision:s.revision,currency:s.currency,reason:s.reason,changeAmount:change===null?null:(change<0n?'-':'+')+moneyFromMinor(change<0n?-change:change),recordedAt:instant(s.createdAt)};})}};
 });}
async function documents(userId,id,input){return read(userId,'EMPLOYEE_RECORD_DOCUMENTS_READ',id,async tx=>{
 await employee(tx,id);const where={employeeId:id},select={id:true,title:true,mediaType:true,byteLength:true,createdAt:true,ownerVisible:true,replacesId:true,actor:{select:{displayName:true}},replaces:{select:{id:true,title:true}},replacement:{select:{id:true,title:true}}};
 const total=await tx.employeeDocument.count({where}),employeeVisible=await tx.employeeDocument.count({where:{...where,ownerVisible:true}});
 const rows=await tx.employeeDocument.findMany({where,select,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(input.page-1)*input.pageSize,take:input.pageSize});
 const latest=await tx.employeeDocument.findMany({where,select:{id:true,title:true,createdAt:true,actor:{select:{displayName:true}}},take:3,orderBy:[{createdAt:'desc'},{id:'desc'}]});
 return {...pageInfo(input.page,input.pageSize,total),counts:{total,employeeVisible,managementOnly:total-employeeVisible},latest:latest.map(d=>({id:d.id,title:d.title,createdAt:instant(d.createdAt),uploadedBy:d.actor.displayName})),documents:rows.map(r=>({id:r.id,title:r.title,mediaType:r.mediaType,byteLength:r.byteLength,createdAt:instant(r.createdAt),ownerVisible:r.ownerVisible,replacesId:r.replacesId,uploadedBy:r.actor.displayName,replaces:r.replaces,replacement:r.replacement}))};
 });}
module.exports={search,directoryMeta,exportDirectory,summary,history,period,finances,documents,maskCnic};
