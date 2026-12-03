"use strict";
const {actor,audit,transaction,fail}=require('./organization.service');
const schemas=require('../validation/payment-profile.validation');
const keys=['preferredMethod','bankName','accountTitle','accountNumber','iban','belongsTo','relationshipDescription','note'];
const onlyDetails=p=>Object.fromEntries(keys.map(k=>[k,p[k]??null]));
const mask=v=>v?'****'+v.slice(-4):null;
function summary(p){if(!p)return null;return {...onlyDetails(p),accountNumber:mask(p.accountNumber),iban:mask(p.iban),note:undefined,version:p.version,updatedAt:p.updatedAt};}
function parse(schema,input){const p=schema.safeParse(input);if(!p.success)fail(400,'Check the payment details fields.','PAYMENT_PROFILE_INVALID');return p.data;}
async function checkEmployee(tx,id){if(!await tx.employee.findUnique({where:{id},select:{id:true}}))fail(404,'Employee not found.','NOT_FOUND');}
async function read(userId,employeeId,full=false){return transaction(async tx=>{await actor(tx,userId);await checkEmployee(tx,employeeId);const p=await tx.employeePaymentProfile.findUnique({where:{employeeId}});if(full&&p)await audit(tx,userId,'EMPLOYEE_PAYMENT_PROFILE_REVEALED',employeeId,{version:p.version});return {profile:p?(full?{...onlyDetails(p),version:p.version,updatedAt:p.updatedAt}:summary(p)):null};});}
async function saveInTransaction(tx,userId,employeeId,input){
 const data=parse(schemas.save,input);await actor(tx,userId);await checkEmployee(tx,employeeId);
 await tx.$queryRaw`SELECT id FROM employees WHERE id=${employeeId}::uuid FOR UPDATE`;
 const previous=await tx.employeePaymentProfile.findUnique({where:{employeeId}});
 if((previous?.version||null)!==data.expectedVersion)fail(409,'Payment details changed. Reload before saving.','PAYMENT_PROFILE_CONFLICT');
 if(previous?.version>=2147483647)fail(409,'Payment details revision limit reached.','PAYMENT_PROFILE_CONFLICT');
 // Parameterized writes keep identifiers out of Prisma's rendered model-error context.
 const d=data.details;
 if(previous){const changed=await tx.$executeRaw`UPDATE employee_payment_profiles SET "preferredMethod"=${d.preferredMethod},"bankName"=${d.bankName},"accountTitle"=${d.accountTitle},"accountNumber"=${d.accountNumber},iban=${d.iban},"belongsTo"=${d.belongsTo||null},"relationshipDescription"=${d.relationshipDescription},note=${d.note},version=version+1,"changedByUserId"=${userId}::uuid,"updatedAt"=CURRENT_TIMESTAMP WHERE "employeeId"=${employeeId}::uuid AND version=${previous.version}`;if(changed!==1)fail(409,'Payment details changed. Reload before saving.','PAYMENT_PROFILE_CONFLICT');}
 else await tx.$executeRaw`INSERT INTO employee_payment_profiles ("employeeId","preferredMethod","bankName","accountTitle","accountNumber",iban,"belongsTo","relationshipDescription",note,"changedByUserId") VALUES (${employeeId}::uuid,${d.preferredMethod},${d.bankName},${d.accountTitle},${d.accountNumber},${d.iban},${d.belongsTo||null},${d.relationshipDescription},${d.note},${userId}::uuid)`;
 const saved=await tx.employeePaymentProfile.findUnique({where:{employeeId}});
 await audit(tx,userId,'EMPLOYEE_PAYMENT_PROFILE_SAVED',employeeId,{version:saved.version,method:saved.preferredMethod});return {profile:summary(saved)};
}
async function save(userId,id,input){try{return await transaction(tx=>saveInTransaction(tx,userId,id,input));}catch(error){if(['23505','40001','40P01'].some(code=>JSON.stringify(error.meta||{}).includes(code)))fail(409,'Payment details changed. Reload before saving.','PAYMENT_PROFILE_CONFLICT');throw error;}}
async function resolveDestination(tx,employeeId,input){
 const d=parse(schemas.destination,input);
 await tx.$queryRaw`SELECT "employeeId" FROM employee_payment_profiles WHERE "employeeId"=${employeeId}::uuid FOR UPDATE`;
 const profile=await tx.employeePaymentProfile.findUnique({where:{employeeId}});
 if((profile?.version||null)!==d.profileVersion)fail(409,'Payment account changed. Reload and review the destination again.','PAYMENT_PROFILE_CONFLICT');
 if(d.mode==='NOT_RECORDED')return null;
 const details=d.mode==='PROFILE'?profile: d.details;
 if(!details||details.preferredMethod!=='BANK_TRANSFER')fail(400,'Select bank account details to confirm.','PAYMENT_PROFILE_INVALID');
 const parsed=parse(schemas.profile,onlyDetails(details));
 const {note,...snapshot}=parsed;void note;return {...snapshot,source:d.mode,profileVersion:d.profileVersion};
}
const maskedDestination=p=>p?{bankName:p.bankName,accountTitle:p.accountTitle,accountNumber:mask(p.accountNumber),iban:mask(p.iban),belongsTo:p.belongsTo,relationshipDescription:p.relationshipDescription}:null;
module.exports={read,save,saveInTransaction,resolveDestination,maskedDestination};
