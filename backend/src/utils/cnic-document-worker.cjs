"use strict";
const {parentPort,workerData}=require('node:worker_threads');
let stage='start';
const hasEntries=value=>value instanceof Map?value.size>0:Boolean(value&&Object.keys(value).length);
(async()=>{
  const bytes=Buffer.from(workerData.bytes),type=workerData.mediaType;
  if(type==='image/png'||type==='image/jpeg'){
    const sharp=require('sharp'),image=sharp(bytes,{failOn:'warning',limitInputPixels:4000000});
    const metadata=await image.metadata();
    if(metadata.format!==(type==='image/png'?'png':'jpeg')||metadata.pages>1)throw Error('Use a single PNG or JPEG image.');
    if(type==='image/png'&&!bytes.subarray(-8).equals(Buffer.from('49454e44ae426082','hex')))throw Error('Invalid or truncated PNG.');
    if(type==='image/jpeg'&&(bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217))throw Error('Invalid or truncated JPEG.');
    // metadata() alone does not decode compressed pixels.
    await image.raw().toBuffer();
  }else{
    if(!bytes.subarray(0,8).toString('ascii').match(/^%PDF-[12]\.[0-9]/)||!bytes.subarray(-1024).toString('latin1').match(/%%EOF\s*$/))throw Error('Use a complete PDF document.');
    const path=require('node:path'),base=path.dirname(require.resolve('pdfjs-dist/package.json')).replaceAll(path.sep,'/');
    stage='pdf-import';
    const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
    // Never log parser diagnostics which can contain document content.
    let warned=false;console.log=console.warn=()=>{warned=true;};
    globalThis.fetch=()=>Promise.reject(Error('External resources are not supported.'));
    const loading=getDocument({data:new Uint8Array(bytes),isEvalSupported:false,stopAtErrors:true,enableXfa:false,useWorkerFetch:false,useSystemFonts:false,disableFontFace:true,maxImageSize:4000000,verbosity:1,standardFontDataUrl:base+'/standard_fonts/',wasmUrl:base+'/wasm/',iccUrl:base+'/iccs/'});
    loading.onPassword=()=>{void loading.destroy();};
    try{
      stage='pdf-load';const doc=await loading.promise;stage='pdf-metadata';
      if(!doc.numPages||doc.numPages>20||doc.isPureXfa)throw Error('Use a static PDF with 1 to 20 pages.');
      const metadata=await doc.getMetadata();
      if(metadata.info?.EncryptFilterName||metadata.info?.IsAcroFormPresent||metadata.info?.IsXFAPresent||metadata.info?.IsCollectionPresent||hasEntries(await doc.getAttachments())||hasEntries(await doc.getJSActions())||hasEntries(await doc.getFieldObjects())||hasEntries(await doc.getOpenAction()))throw Error('Encrypted or interactive PDFs are not supported.');
      stage='pdf-pages';for(let n=1;n<=doc.numPages;n++){
        const page=await doc.getPage(n),view=page.getViewport({scale:1});
        if(!Number.isFinite(view.width*view.height)||view.width<=0||view.height<=0||view.width*view.height>4000000||hasEntries(await page.getJSActions()))throw Error('Unsupported PDF page.');
        const annotations=await page.getAnnotations({intent:'any'});
        if(annotations.some(a=>a.actions||a.file||a.attachment||a.url||a.unsafeUrl||a.fieldType||a.action||a.subtype==='RichMedia'||a.subtype==='Screen'))throw Error('Use a flattened PDF without active content.');
        await page.getOperatorList({intent:'any'});page.cleanup();
      }
      stage='pdf-warnings';if(warned)throw Error('Malformed or unsupported PDF content.');
    }finally{await loading.destroy();}
  }
  parentPort.postMessage({ok:true});
})().catch(error=>parentPort.postMessage({ok:false,stage,errorName:error.name}));

