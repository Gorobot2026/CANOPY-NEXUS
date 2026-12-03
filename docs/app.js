const el=id=>document.getElementById(id);
const types=['SAW','BANG','FIRE','ANIMAL','PLANT'];
const names=['เสียงเลื่อยไม้','เสียงคล้ายปืน','เสียงไฟไหม้','เสียงสัตว์หายาก','พืชใบลายจุด'];
const states={ALERT:'แจ้งเตือน',SURVEY:'กำลังสำรวจ',REQUEST:'รอภาพจากโดรน',REVIEW:'รอยืนยันภาพ',DONE:'ยืนยันแล้ว'};
let api=localStorage.getItem('canopy-url')||window.CANOPY_API,key=sessionStorage.getItem('canopy-key')||'';
let online=false,rows=[],demoRows=[],selected='',images=new Map(),audio,lastNewest='',version=0,busy=false,reading=false,photoLoad='';
function button(label,fn){const b=document.createElement('button');b.textContent=label;b.onclick=fn;return b}
function notice(s){el('msg').textContent=s}
async function rpc(action,args={},url=api,code=key){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
 try{const response=await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({key:code,action,...args}),signal:controller.signal,credentials:'omit'});
 const data=await response.json();if(!data.ok)throw Error(data.error||'บันทึกไม่สำเร็จ');return data}finally{clearTimeout(timer)}
}
function pick(id){selected=id;notice('');render()}
function play(i){if(audio)audio.pause();audio=new Audio('audio/'+String(i+1).padStart(4,'0')+'.mp3');audio.play().catch(()=>{})}
async function refresh(){
 if(!online||reading||busy)return;reading=true;const v=version;
 try{const data=await rpc('list');if(v!==version||busy)return;applyRows(data.rows);if(el('msg').textContent.startsWith('ติดต่อชีต'))notice('')}
 catch(e){if(v===version)notice('ติดต่อชีตไม่ได้ · '+e.message)}finally{reading=false}
}
function applyRows(list){if(online)boothSound.accept(list);const first=list[0]?.id||'';rows=list;
 if(first!==lastNewest||!rows.some(x=>x.id===selected)){selected=first;if(first&&first!==lastNewest)notice('แจ้งเตือน · Zone '+list[0].zone+' · '+names[types.indexOf(list[0].type)])}
 lastNewest=first;render()}
async function mutate(action,args){
 if(busy)return;busy=true;version++;render();
 try{await rpc(action,args);const data=await rpc('list');applyRows(data.rows)}
 catch(e){notice('ดำเนินการไม่สำเร็จ · '+e.message)}finally{busy=false;render()}
}
function create(i,z){
 if(busy)return;if(i<4)play(i);
 const item={id:'web-'+crypto.randomUUID(),zone:z,type:types[i],source:'WEB'};
 if(online)return mutate('create',item).then(()=>{if(rows.some(r=>r.id===item.id))field.notify({...item,created:new Date()})});
 field.notify({...item,created:new Date()});
 demoRows.unshift({...item,status:'ALERT',created:new Date().toISOString()});demoRows=demoRows.slice(0,40);applyRows(demoRows);
}
function demoImage(r){
 if(field.get(r.zone).image)return field.get(r.zone).image;
 const c=document.createElement('canvas');c.width=640;c.height=360;const x=c.getContext('2d');
 x.fillStyle='#244d3c';x.fillRect(0,0,640,360);x.fillStyle='#98be78';x.beginPath();x.ellipse(320,160,116,49,-.45,0,Math.PI*2);x.fill();
 if(r.type==='PLANT'){x.fillStyle='#f0dc85';for(const [a,b] of [[260,166],[300,143],[324,172],[353,138],[376,149]]){x.beginPath();x.arc(a,b,8,0,7);x.fill()}}
 x.fillStyle='white';x.font='24px sans-serif';x.fillText('ภาพจำลอง • Zone '+r.zone+' • '+names[types.indexOf(r.type)],20,322);return c.toDataURL('image/jpeg')
}
function step(r,action,next){if(busy)return;if(online)return mutate(action,{id:r.id});r.status=next;
 if(action==='capture'){images.set(r.id,demoImage(r));r.hasPhoto=true}render()}
async function fetchImage(r){
 if(photoLoad===r.id)return;photoLoad=r.id;const v=version;
 try{const d=await rpc('photo',{id:r.id});if(online&&v===version){images.set(r.id,d.image);render()}}
 catch(e){notice(e.message)}finally{if(photoLoad===r.id)photoLoad=''}
}
function render(){
 const r=rows.find(x=>x.id===selected);el('mode').textContent=online?'Google Sheets · เชื่อมแล้ว':'โหมดสาธิต';
 document.querySelectorAll('.pin').forEach(b=>{b.classList.toggle('active',r?.zone===b.dataset.z&&r.status!=='DONE');b.classList.toggle('done',r?.zone===b.dataset.z&&r.status==='DONE')});
 for(const id of ['photo','actions','records'])el(id).replaceChildren();
 el('title').textContent=r?(r.status==='DONE'&&r.type==='PLANT'?'พบพืชเป้าหมาย':names[types.indexOf(r.type)])+' · Zone '+r.zone:'รอสัญญาณจากสถานี';
 el('detail').textContent=r?states[r.status]+' · '+(r.source==='MODEL'?'ปุ่มที่โมเดล':'ปุ่มบนเว็บไซต์'):'กดปุ่มเหตุการณ์ หรือเลือกโซนสำหรับสำรวจพืช';
 const add=(s,f)=>{const b=button(s,f);b.disabled=busy;el('actions').append(b)};
 if(r){
 if(r.type!=='PLANT' && r.status!=='DONE')el('title').textContent=field.heading(r.zone)+' · Zone '+r.zone;
 if(r.status==='ALERT')add('ส่งโดรนสำรวจ',()=>step(r,'dispatch','SURVEY'));
 if(r.status==='SURVEY'){el('detail').textContent+=' · เลื่อนโดรนไปยังเป้าหมายแล้วกดถ่ายภาพ';add(online?'ขอภาพ ESP32-CAM':'ถ่ายภาพจำลอง',()=>step(r,'capture','REVIEW'))}
 if(r.status==='REQUEST')el('detail').textContent+=' · รอ ESP32-CAM ส่งภาพผ่าน Wi-Fi';
 if(r.hasPhoto){if(images.has(r.id)){const im=new Image();im.alt=online?'ภาพจาก ESP32-CAM':'ภาพจำลองการสำรวจ';im.src=images.get(r.id);el('photo').append(im)}else if(online)fetchImage(r)}
 if(r.status==='REVIEW'&&images.has(r.id))add(r.type==='PLANT'?'ยืนยันว่าพบพืช':'ยืนยันภาพเหตุการณ์',()=>step(r,'confirm','DONE'));
 }
 const cfg=r?field.get(r.zone):{};el('fieldnote').textContent=cfg.note||'';el('samplefigure').hidden=!cfg.image;if(cfg.image)el('sample').src=cfg.image;
 if(!rows.length)el('records').textContent='ยังไม่มีภารกิจ';
 rows.forEach(q=>{const b=button(new Date(q.created).toLocaleTimeString('th-TH')+'   ·   Zone '+q.zone+'   ·   '+names[types.indexOf(q.type)]+'   ·   '+states[q.status],()=>pick(q.id));b.className='row';b.setAttribute('aria-current',String(q.id===selected));el('records').append(b)});
 document.querySelectorAll('.pin,.sounds button,#plant,#settings').forEach(b=>b.disabled=busy);
}
for(let i=0;i<4;i++){const z='ABCD'[i];el('soundbuttons').append(button(z+' · '+names[i],()=>create(i,z)))}
document.querySelectorAll('.pin').forEach(b=>b.onclick=()=>create('ABCD'.indexOf(b.dataset.z),b.dataset.z));
el('plant').onclick=()=>create(4,el('zone').value);
el('settings').onclick=()=>{el('url').value=api;el('key').value=key;el('err').textContent='';el('dlg').showModal()};
el('close').onclick=()=>el('dlg').close();
el('demo').onclick=()=>{version++;online=false;key='';sessionStorage.removeItem('canopy-key');lastNewest='';applyRows(demoRows);el('dlg').close()};
el('form').onsubmit=async e=>{e.preventDefault();const u=el('url').value.trim(),k=el('key').value.trim();
 if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u)){el('err').textContent='ใส่ URL Web App ที่ลงท้าย /exec';return}
 const submit=e.submitter;submit.disabled=true;
 try{const d=await rpc('list',{},u,k);version++;api=u;key=k;boothSound.reset();online=true;images.clear();lastNewest='';localStorage.setItem('canopy-url',u);sessionStorage.setItem('canopy-key',k);applyRows(d.rows);el('dlg').close()}
 catch(err){el('err').textContent='เชื่อมต่อไม่สำเร็จ · '+err.message}finally{submit.disabled=false}};
if(key&&api){online=true;refresh()}render();setInterval(()=>{if(!document.hidden)refresh()},4000);
