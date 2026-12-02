"use strict";
const {Worker}=require('node:worker_threads');
const ApiError=require('./ApiError');
const CNIC_TITLE=/^CNIC\s*(?:\u2014|-)\s*(Front|Back)$/i;
const extensions={'image/png':'png','image/jpeg':'jpg','application/pdf':'pdf'};
const isCnic=metadata=>Boolean(metadata.cnicSide||CNIC_TITLE.test(metadata.title||''));
let running=0;
async function validateCnic(bytes,mediaType){
  if(!extensions[mediaType])throw new ApiError(415,'CNIC copies support PNG, JPG/JPEG and PDF only. TXT is not supported.','INVALID_CNIC_FORMAT');
  if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>5*1024*1024)throw new ApiError(400,'Upload a non-empty CNIC copy up to 5 MiB.','INVALID_CNIC_FILE');
  if(running>=2)throw new ApiError(503,'Document validation is busy. Retry this upload shortly.','DOCUMENT_VALIDATION_BUSY');
  running++;
  try{await new Promise((resolve,reject)=>{
    // This pure-JS worker does not need the API's tsx loader (which adds substantial heap overhead).
    const worker=new Worker(require.resolve('./cnic-document-worker.cjs'),{execArgv:[],workerData:{bytes,mediaType},resourceLimits:{maxOldGenerationSizeMb:128,maxYoungGenerationSizeMb:16},stdout:true,stderr:true});
    worker.stdout.resume();worker.stderr.resume();
    let finished=false;
    const finish=ok=>{if(finished)return;finished=true;clearTimeout(timer);void worker.terminate().finally(()=>{ok?resolve():reject(new ApiError(400,'Invalid or unsupported CNIC file. Use a complete PNG/JPEG image (up to 4 million pixels), or an unencrypted static PDF with 1 to 20 pages and no forms, scripts or attachments.','INVALID_CNIC_FILE'));});};
    const timer=setTimeout(()=>finish(false),8000);
    worker.once('message',message=>finish(message.ok===true));worker.once('error',()=>finish(false));worker.once('exit',()=>finish(false));
  });return extensions[mediaType];}finally{running--;}
}
module.exports={isCnic,validateCnic};
