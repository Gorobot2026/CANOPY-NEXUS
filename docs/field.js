const field = (() => {
 const by=id=>document.getElementById(id), slot='canopy-field-notes-v1';
 let data={};try{data=JSON.parse(localStorage.getItem(slot))||{}}catch{}
 const defaults=['เสียงคล้ายเลื่อยไม้','เสียงดังคล้ายปืน','สัญญาณไฟป่าจำลอง','เสียงร้องสัตว์หายาก'];
 let pending=[], imageDraft='', revision=0;
 const zone=()=>by('edit-zone').value;
 function get(z){return data[z]||{}}
 function heading(z){return get(z).title||defaults['ABCD'.indexOf(z)]}
 function showImage(node,src){node.hidden=!src;if(src)node.src=src;else node.removeAttribute('src')}
 function load(){revision++;const d=get(zone());by('edit-title').value=d.title||'';by('edit-note').value=d.note||'';imageDraft=d.image||'';by('edit-file').value='';showImage(by('thumb'),imageDraft);by('save-zone').disabled=false;by('edit-status').textContent=''}
 by('manage').onclick=()=>{load();by('editor').showModal()};
 by('edit-zone').onchange=load;
 by('edit-file').onchange=async e=>{
   const file=e.target.files[0];if(!file)return;
   const ticket=++revision;by('save-zone').disabled=true;
   const url=URL.createObjectURL(file);
   try{const im=new Image();im.src=url;await im.decode();
     const scale=Math.min(1,850/im.width,700/im.height),c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.width*scale));c.height=Math.max(1,Math.round(im.height*scale));
     c.getContext('2d').drawImage(im,0,0,c.width,c.height);
     if(ticket===revision){imageDraft=c.toDataURL('image/jpeg',.72);showImage(by('thumb'),imageDraft)}
   }catch{if(ticket===revision)by('edit-status').textContent='อ่านภาพไม่ได้ กรุณาเลือกไฟล์ JPG หรือ PNG'}finally{URL.revokeObjectURL(url);if(ticket===revision)by('save-zone').disabled=false}
 };
 by('clear-img').onclick=()=>{revision++;imageDraft='';by('edit-file').value='';showImage(by('thumb'),'');by('save-zone').disabled=false};
 by('save-zone').onclick=()=>{
   const next={...data,[zone()]:{title:by('edit-title').value.trim(),note:by('edit-note').value.trim(),image:imageDraft}};
   try{localStorage.setItem(slot,JSON.stringify(next));data=next;by('editor').close();render()}catch{by('edit-status').textContent='พื้นที่จัดเก็บไม่พอ กรุณาใช้ภาพขนาดเล็กลง'}
 };
 function notify(r){pending.push(r);if(!by('alertbox').open)display()}
 function display(){const r=pending.shift();if(!r)return;
   by('alert-zone').textContent='ZONE '+r.zone+'   /   '+new Date(r.created).toLocaleTimeString('th-TH');
   by('alert-title').textContent=r.type==='PLANT'?'ภารกิจสำรวจพืช':heading(r.zone);
   by('alert-note').textContent=get(r.zone).note||'ตรวจสอบตำแหน่งสถานีบนแผนที่ แล้วส่งโดรนสำรวจพื้นที่';
   showImage(by('alert-img'),get(r.zone).image);by('alert-caption').hidden=!get(r.zone).image;
   by('alertbox').showModal();
 }
 by('alertbox').addEventListener('close',display);
 return {get,heading,notify};
})();
