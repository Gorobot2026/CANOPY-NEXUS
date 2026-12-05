const noAnimal = 'ไม่พบสัตว์';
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
        if (!demoRows.some(r => r.id === record.id)) demoRows.push(record);
      }
      demoRows.sort((a,b) => new Date(b.created)-new Date(a.created));
      if (!online) applyRows(demoRows);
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
    if (online) await sdk.update(sdk.ref(db,'canopy/events/'+r.id), {species,status:'DONE'});
    else {
      await saveDemoPhoto({...r,species,status:'DONE',photo:demoPhotos.get(r.id)});
      Object.assign(r,{species,status:'DONE'});
    }
    wildDrafts.delete(r.id);
  } catch { notice('บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อและสถานะภาพ'); }
  finally { busy=false; render(); }
}

function wildlifeMission(r, add) {
  el('detail').textContent = states[r.status]+' · '+(r.source==='MODEL'?'เซนเซอร์ประจำโซน':'จำลองมือผ่าน');
  if (r.status==='ALERT') {
    if (online) add('ไปสำรวจและถ่ายภาพ',()=>mutate('capture',{id:r.id}));
    else {
      const input=document.createElement('input');
      input.type='file'; input.accept='image/*'; input.hidden=true;
      input.onchange=()=>demoCapture(r,input.files[0]);
      el('actions').append(input);
      add('ไปสำรวจ · เลือกภาพสาธิต',()=>input.click());
    }
    return;
  }
  const src = online ? images.get(r.id) : demoPhotos.get(r.id);
  if (!src) return;
  if (!online) images.set(r.id,src);
  if (r.status==='DONE') { el('detail').textContent+=' · '+r.species; return; }
  if (r.status!=='REVIEW') return;
  const draft = wildDrafts.get(r.id)||{value:'', choices:[]};
  wildDrafts.set(r.id,draft);
  if (!draft.state) suggestSpecies(r,draft,src);
  const panel=document.createElement('div'), hint=document.createElement('p');
  panel.className='species-review'; hint.textContent=draft.state; panel.append(hint);
  const label=document.createElement('label'), input=document.createElement('input');
  label.textContent='ชนิดสัตว์ที่เห็นในภาพ'; input.maxLength=90; input.value=draft.value;
  const confirm=button('ยืนยันและบันทึก',()=>confirmWildlife(r,input.value));
  function edit(value) { draft.value=value; input.value=value; confirm.disabled=busy||!value.trim(); }
  input.oninput=()=>edit(input.value); edit(draft.value);
  for (const name of draft.choices) panel.append(button(name,()=>edit(name)));
  if(draft.failed) panel.append(button('ลองวิเคราะห์อีกครั้ง',()=>{draft.failed=false;suggestSpecies(r,draft,src);render();}));
  label.append(input); panel.append(label,confirm,button('ยืนยันว่าไม่พบสัตว์',()=>confirmWildlife(r,noAnimal)));
  el('actions').append(panel);
}

function renderWildBook() {
  const day = el('wild-day').value, target=el('wild-stats');
  el('wild-demo').hidden=online;
  target.replaceChildren();
  const records = rows.filter(r=>r.type==='MOTION' && r.capturedAt && bangkokDay.format(new Date(r.capturedAt))===day);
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
      line.textContent=species+' · '+n+'/'+confirmed.length+' ภาพ ('+(100*n/confirmed.length).toLocaleString('th-TH',{maximumFractionDigits:1})+'%)';
      card.append(line);
    }
    for(const r of list){
      const time=new Date(r.capturedAt).toLocaleTimeString('th-TH',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'});
      card.append(button(time+' · '+(r.species||'รอยืนยัน')+' ↗',()=>{pick(r.id);el('title').scrollIntoView({block:'center'});}));
    }
    target.append(card);
  }
}
