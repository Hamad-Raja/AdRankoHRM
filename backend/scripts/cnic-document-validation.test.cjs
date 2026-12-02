"use strict";
const {test}=require('node:test');
const assert=require('node:assert/strict');
const sharp=require('sharp');
const {validateCnic,isCnic}=require('../src/utils/cnic-document-validation');
// Complete synthetic PDFs with real xref offsets, not header-only stand-ins.
function pdf(pages=1,active=false){
  const objects=[`<< /Type /Catalog /Pages 2 0 R ${active?'/OpenAction << /S /JavaScript /JS (synthetic) >>':''} >>`,`<< /Type /Pages /Count ${pages} /Kids [${Array.from({length:pages},(_,i)=>`${3+i*2} 0 R`).join(' ')}] >>`];
  for(let i=0;i<pages;i++){objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << >> /Contents ${4+i*2} 0 R >>`);const content='q 0.2 0.6 0.4 rg 10 10 100 60 re f Q';objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);}
  let result='%PDF-1.7\n';const offsets=[];
  objects.forEach((object,i)=>{offsets.push(Buffer.byteLength(result));result+=`${i+1} 0 obj\n${object}\nendobj\n`;});
  const start=Buffer.byteLength(result);result+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(result);
}
const image={create:{width:12,height:8,channels:3,background:'#00aa77'}};
test('CNIC scope includes explicit side and existing labels, not general TXT titles',()=>{assert(isCnic({cnicSide:'front'}));assert(isCnic({title:'CNIC \u2014 Back'}));assert(isCnic({title:'CNIC - Front'}));assert(!isCnic({title:'General note'}));});
test('fully decode genuine PNG and JPEG',async()=>{assert.equal(await validateCnic(await sharp(image).png().toBuffer(),'image/png'),'png');assert.equal(await validateCnic(await sharp(image).jpeg().toBuffer(),'image/jpeg'),'jpg');});
test('parse genuine single-page and multi-page PDFs',async()=>{assert.equal(await validateCnic(pdf(),'application/pdf'),'pdf');assert.equal(await validateCnic(pdf(3),'application/pdf'),'pdf');});
test('reject spoofed types and truncated image content',async()=>{const jpeg=await sharp(image).jpeg().toBuffer(),png=await sharp(image).png().toBuffer();for(const [b,type]of[[jpeg,'image/png'],[png,'image/jpeg'],[jpeg.subarray(0,-5),'image/jpeg'],[png.subarray(0,-5),'image/png'],[Buffer.from('renamed text'),'image/jpeg']])await assert.rejects(validateCnic(b,type),e=>e.code==='INVALID_CNIC_FILE');});
test('reject malformed/recovered, active, truncated or excessive-page PDFs',async()=>{for(const bytes of [Buffer.from('%PDF-1.7\ninvalid\n%%EOF\n'),pdf().subarray(0,-30),pdf(1,true),pdf(21),Buffer.from(pdf().toString().replace(/startxref\n\d+/,'startxref\n1'))])await assert.rejects(validateCnic(bytes,'application/pdf'),e=>e.code==='INVALID_CNIC_FILE');});
test('reject CNIC TXT/unsupported MIME, empty/oversize files and image pixel excess',async()=>{await assert.rejects(validateCnic(Buffer.from('text'),'text/plain'),e=>e.statusCode===415);await assert.rejects(validateCnic(Buffer.alloc(0),'image/png'),e=>e.statusCode===400);await assert.rejects(validateCnic(Buffer.alloc(5*1024*1024+1),'image/jpeg'),e=>e.statusCode===400);const huge=await sharp({create:{width:4001,height:1000,channels:3,background:'#000000'}}).png().toBuffer();await assert.rejects(validateCnic(huge,'image/png'),e=>e.code==='INVALID_CNIC_FILE');});
