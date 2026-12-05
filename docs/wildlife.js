const noAnimal = 'ไม่พบสัตว์';
const demoScenes = [
  ['tiger','เสือ'], ['macaque','ลิง'], ['elephant','ช้าง'],
  ['logging','เหตุคนตัดไม้'], ['wildfire','เหตุไฟป่า'], ['junglefowl','ไก่ป่า']
];
const incidentLabels = new Set(['เหตุคนตัดไม้','เหตุไฟป่า']);
let cameraScope='', stationEvents=[];
const stationCaptures=new Map();
function mergeStationCaptures(events){
  const merged=new Map(events.map(r=>[r.id,r]));
  for(const r of stationCaptures.values())if(r.scope===cameraScope)merged.set(r.id,r);
  return [...merged.values()].sort((a,b)=>new Date(b.created)-new Date(a.created));
}

async function captureScene(key) {
  if(busy)return;
  const scope=online?cameraScope:'', ticket=session;
  const active=rows.find(row=>row.id===selected);
  const existing=active && ['ALERT','SURVEY','REQUEST'].includes(active.status) ? active : null;
  const now=Date.now();
  const base=existing || {id:'demo-'+crypto.randomUUID(),zone:stationZone,type:'MOTION',source:'WEB',created:now};
  const row={...base,scope,scene:key,status:'REVIEW',capturedAt:now,hasPhoto:true};
  const photo='scenes/'+key+'.jpg';
  busy=true;render();
  try{
    const image=new Image();image.src=photo;await image.decode();
    await saveDemoPhoto({...row,photo});
    demoPhotos.set(row.id,photo);
    if(scope)stationCaptures.set(row.id,row);
    else if(existing)Object.assign(existing,row);else demoRows.unshift(row);
    if(ticket===session){applyRows(online?stationEvents:demoRows);pick(row.id);el('camera').scrollIntoView({block:'start'});}
  }catch{notice('บันทึกภาพสาธิตไม่ได้ กรุณาตรวจไฟล์ภาพและพื้นที่เก็บข้อมูล');}
  finally{busy=false;render();}
}
let currentViewSource = '';
let viewRevision = 0;

// All three views use the brightness of the same pixels from the selected capture.
function makePhotoViews(image) {
  const scale=Math.min(1,960/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
  canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  const light=new Uint8ClampedArray(canvas.width*canvas.height);
  for(let i=0;i<light.length;i++){
    const p=i*4;
    light[i]=.2126*pixels.data[p]+.7152*pixels.data[p+1]+.0722*pixels.data[p+2];
  }
  const palette=[[18,15,55],[79,43,129],[188,61,94],[247,139,62],[255,242,167]];
  return ['กลางคืนขาวดำ','ไล่สีตามความสว่าง','เส้นขอบ'].map((name,mode)=>{
    for(let i=0;i<light.length;i++){
      const p=i*4, v=light[i];
      if(mode===1){
        const t=v/255*(palette.length-1), k=Math.min(palette.length-2,Math.floor(t));
        for(let c=0;c<3;c++) pixels.data[p+c]=palette[k][c]+(palette[k+1][c]-palette[k][c])*(t-k);
      }else{
        let ink=255*Math.pow(v/255,.73);
        if(mode===2){
          const x=i%canvas.width;
          const right=x+1<canvas.width?light[i+1]:v;
          const below=i+canvas.width<light.length?light[i+canvas.width]:v;
          ink=251-Math.min(235,4*Math.hypot(v-right,v-below));
        }
        pixels.data[p]=pixels.data[p+1]=pixels.data[p+2]=ink;
      }
    }
    ctx.putImageData(pixels,0,0);
    return {name,src:canvas.toDataURL('image/jpeg',.87)};
  });
}

async function updatePhotoViews(source,demo) {
  if(source===currentViewSource)return;
  currentViewSource=source;
  const revision=++viewRevision;
  const section=el('photo-views'), list=el('views-list'), dialog=el('view-dialog');
  if(dialog.open)dialog.close();
  el('view-large').removeAttribute('src');
  list.replaceChildren();section.hidden=!source;
  if(!source)return;
  el('views-title').textContent=demo?'ลองดูภาพสาธิต 3 แนว':'ภาพจำลองจากภาพถ่าย';
  list.textContent='กำลังสร้างภาพจำลอง…';
  try{
    const image=new Image();image.src=source;await image.decode();
    if(revision!==viewRevision)return;
    const views=makePhotoViews(image);
    list.replaceChildren();
    for(const view of views){
      const thumb=new Image();thumb.src=view.src;thumb.alt='';
      const b=button(view.name,()=>{
        el('view-title').textContent='ภาพจำลอง · '+view.name;
        el('view-large').src=view.src;el('view-large').alt=view.name;
        dialog.showModal();
      });
      b.prepend(thumb);list.append(b);
    }
  }catch{if(revision===viewRevision)list.textContent='สร้างภาพจำลองจากภาพนี้ไม่ได้';}
}
const wildDrafts = new Map();
const demoPhotos = new Map();
let classifier, demoStore;
const bangkokDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit'
});

function loadScript(url) {
  return new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = url;
    tag.onload = resolve;
    tag.onerror = () => { tag.remove(); reject(Error('โหลดโมเดลไม่ได้')); };
    document.head.append(tag);
  });
}

async function loadClassifier() {
  if (!window.tf) await loadScript('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js');
  if (!window.mobilenet) await loadScript('https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js');
  return mobilenet.load({version: 2, alpha: 1});
}

async function suggestSpecies(r, draft, src) {
  draft.state = 'กำลังอ่านภาพ…';
  try {
    const im = new Image();
    im.src = src;
    await im.decode();
    classifier ??= loadClassifier().catch(error => { classifier = null; throw error; });
    const predictions = await (await classifier).classify(im, 3);
    draft.choices = predictions.map(p => p.className.split(',')[0]);
    draft.state = 'ชื่อที่โมเดลเสนอ · แตะเพื่อเลือก หรือพิมพ์ชื่อเอง';
  } catch {
    draft.state = 'อ่านภาพด้วย AI ไม่สำเร็จ · ระบุชื่อจากภาพได้';
    draft.failed = true;
  }
  if (selected === r.id && wildDrafts.get(r.id) === draft) render();
}

function openDemoStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('canopy-wildlife', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('captures', {keyPath:'id'});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveDemoPhoto(record) {
  const store = await demoStore;
  await new Promise((resolve,reject) => {
    const tx = store.transaction('captures','readwrite');
    tx.objectStore('captures').put(record);
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
}

async function initWildBook() {
  const scenes=document.createElement('section');
  scenes.id='scene-picker';
  const title=document.createElement('h2');title.textContent='ถ่ายภาพจำลอง';
  const label=document.createElement('label');label.textContent='ฉากสำหรับกรรมการ ';
  const select=document.createElement('select');
  select.id='camera-scene';
  select.onchange=()=>{render();};
  for(const [key,name] of demoScenes)select.add(new Option(name,key));
  const shoot=button('ถ่ายภาพจำลอง',()=>captureScene(select.value));
  shoot.id='scene-shutter';label.append(select);scenes.append(title,label,shoot);
  el('actions').before(scenes);
  el('wild-day').value = bangkokDay.format(new Date());
  el('wild-day').onchange = renderWildBook;
  for (const z of 'ABCD') el('wild-demo').append(button('จำลองมือผ่าน · '+z, () => create(5,z)));
  try {
    demoStore = openDemoStore();
    const store = await demoStore;
    const request = store.transaction('captures').objectStore('captures').getAll();
    request.onsuccess = () => {
      for (const {photo,...record} of request.result) {
        demoPhotos.set(record.id,photo);
        if(record.scope){stationCaptures.set(record.id,record);continue;}
        if (!demoRows.some(r => r.id === record.id)) demoRows.push(record);
      }
      demoRows.sort((a,b) => new Date(b.created)-new Date(a.created));
      applyRows(online?stationEvents:demoRows);
    };
  } catch { notice('เบราว์เซอร์นี้เปิดพื้นที่เก็บภาพสาธิตไม่ได้'); }
}

async function demoCapture(r, file) {
  if (!file || online || busy) return;
  const url = URL.createObjectURL(file);
  busy = true;
  try {
    const im = new Image();
    im.src = url;
    await im.decode();
    const canvas = document.createElement('canvas'), scale = Math.min(1,800/im.width,800/im.height);
    canvas.width = Math.max(1,Math.round(im.width*scale));
    canvas.height = Math.max(1,Math.round(im.height*scale));
    canvas.getContext('2d').drawImage(im,0,0,canvas.width,canvas.height);
    const photo = canvas.toDataURL('image/jpeg',.8);
    const record = {...r,status:'REVIEW',capturedAt:Date.now(),hasPhoto:true};
    await saveDemoPhoto({...record,photo});
    demoPhotos.set(r.id,photo);
    Object.assign(r,record);
  } catch { notice('เปิดหรือเก็บภาพไม่ได้ กรุณาตรวจไฟล์และพื้นที่เก็บข้อมูล'); }
  finally { URL.revokeObjectURL(url); busy=false; render(); }
}

async function confirmWildlife(r, value) {
  const species = value.trim().replace(/\s+/g,' ');
  if (!species || busy) return;
  busy=true; render();
  try {
    if (online && !r.scene) await sdk.update(sdk.ref(db,'canopy/events/'+r.id), {species,status:'DONE'});
    else {
      await saveDemoPhoto({...r,species,status:'DONE',photo:demoPhotos.get(r.id)});
      Object.assign(r,{species,status:'DONE'});
    }
    wildDrafts.delete(r.id);
    if(incidentLabels.has(species)){
      field.notify({...r,type:species==='เหตุไฟป่า'?'FIRE':'SAW',confirmedLabel:species,created:Date.now()});
    }
  } catch { notice('บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อและสถานะภาพ'); }
  finally { busy=false; render(); }
}

function wildlifeMission(r, add) {
  el('detail').textContent = states[r.status]+' · '+(r.source==='MODEL'?'เซนเซอร์ประจำโซน':'จำลองมือผ่าน');
  if(r.scene)el('detail').textContent=states[r.status]+' · ภาพจำลองสำหรับกรรมการ';
  if (r.status==='ALERT') {
    if (!online) {
      const input=document.createElement('input');
      input.type='file'; input.accept='image/*'; input.hidden=true;
      input.onchange=()=>demoCapture(r,input.files[0]);
      el('actions').append(input);
      add('ไปสำรวจ · เลือกภาพสาธิต',()=>input.click());
    }
    return;
  }
  const src = r.scene ? 'scenes/'+r.scene+'.jpg' : online ? images.get(r.id) : demoPhotos.get(r.id);
  if (!src) return;
  if (!online || r.scene) images.set(r.id,src);
  if (r.status==='DONE') { el('detail').textContent+=' · '+r.species; return; }
  if (r.status!=='REVIEW') return;
  const example=demoScenes.find(([key])=>key===r.scene);
  const draft = wildDrafts.get(r.id)||{value:example?.[1]||'', choices:[]};
  wildDrafts.set(r.id,draft);
  if (!draft.state) suggestSpecies(r,draft,src);
  const panel=document.createElement('div'), hint=document.createElement('p');
  panel.className='species-review'; hint.textContent=draft.state; panel.append(hint);
  const label=document.createElement('label'), input=document.createElement('input');
  label.textContent=r.scene?'ชนิดสัตว์หรือเหตุการณ์ที่ตรวจยืนยัน':'ชนิดสัตว์ที่เห็นในภาพ'; input.maxLength=90; input.value=draft.value;
  const confirm=button('ยืนยันและบันทึก',()=>confirmWildlife(r,input.value));
  function edit(value) { draft.value=value; input.value=value; confirm.disabled=busy||!value.trim(); }
  input.oninput=()=>edit(input.value); edit(draft.value);
  for (const name of draft.choices) panel.append(button(name,()=>edit(name)));
  if(draft.failed) panel.append(button('ลองวิเคราะห์อีกครั้ง',()=>{draft.failed=false;suggestSpecies(r,draft,src);render();}));
  label.append(input); panel.append(label,confirm,button('ยืนยันว่าไม่พบสัตว์',()=>confirmWildlife(r,noAnimal)));
  el('actions').append(panel);
}

function renderWildBook() {
  el('scene-shutter').disabled=busy;
  el('scene-shutter').textContent='ถ่ายภาพจำลอง · โซน '+stationZone;
  const day = el('wild-day').value, target=el('wild-stats');
  el('wild-demo').hidden=online;
  target.replaceChildren();
  const records = rows.filter(r=>(r.scene || r.type==='MOTION') && r.capturedAt && bangkokDay.format(new Date(r.capturedAt))===day);
  for (const zone of 'ABCD') {
    const list=records.filter(r=>r.zone===zone);
    const confirmed=list.filter(r=>r.status==='DONE' && r.species);
    const card=document.createElement('article'), title=document.createElement('h3'), count=document.createElement('p');
    title.textContent='โซน '+zone;
    count.textContent=list.length?'ยืนยันแล้ว '+confirmed.length+' · รอยืนยัน '+list.filter(r=>r.status==='REVIEW').length:'ยังไม่มีภาพ';
    card.append(title,count);
    const totals=new Map();
    for (const r of confirmed) {
      const key=r.species.trim().toLocaleLowerCase();
      totals.set(key,(totals.get(key)||0)+1);
    }
    for (const [species,n] of totals) {
      const line=document.createElement('p');
      line.textContent=incidentLabels.has(species)?species+' · ยืนยัน '+n+' เหตุการณ์':species+' · '+n+'/'+confirmed.length+' ภาพ ('+(100*n/confirmed.length).toLocaleString('th-TH',{maximumFractionDigits:1})+'%)';
      card.append(line);
    }
    for(const r of list){
      const time=new Date(r.capturedAt).toLocaleTimeString('th-TH',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'});
      card.append(button(time+' · '+(r.species||'รอยืนยัน')+' ↗',()=>{pick(r.id);el('title').scrollIntoView({block:'center'});}));
    }
    target.append(card);
  }
}
