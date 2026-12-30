'use strict';
// Existing records use NULL company_id = default workspace. New workspaces remain owned by same account.
let scopeId=null, workspaceIndex=[], localAudit=[];
const scopeOf=r=>r.company_id||null;
const scopeMatch=(r,id)=>r.kind!=='workspace'&&scopeOf(r)===id;
function splitWorkspace(rows,id){return {companies:rows.filter(r=>r.kind==='workspace'),records:rows.filter(r=>scopeMatch(r,id))}}
function currentWorkspace(){return scopeId?workspaceIndex.find(r=>r.id===scopeId)?.data.name||'Perusahaan':'Perusahaan utama'}
function scopeQuery(q,id=scopeId){return id?q.eq('company_id',id):q.is('company_id',null)}
function localRead(){let a=JSON.parse(localStorage.getItem('invoiceku-pro-local-v1')||'[]');if(!Array.isArray(a))throw Error('Penyimpanan lokal tidak valid');return a}
function persistScoped(){
  const prior=localRead(), before=new Map(prior.filter(r=>scopeMatch(r,scopeId)).map(r=>[r.id,r])), after=new Map(records.map(r=>[r.id,r])), stamp=new Date().toISOString(), ev=[];
  for(const [id,r] of after){const old=before.get(id);if(!old||JSON.stringify(old)!==JSON.stringify(r))ev.push({id:uid(),company_id:scopeId,record_id:id,kind:r.kind,action:old?'UPDATE':'INSERT',created_at:stamp})}
  for(const [id,r] of before)if(!after.has(id))ev.push({id:uid(),company_id:scopeId,record_id:id,kind:r.kind,action:'DELETE',created_at:stamp});
  localStorage.setItem('invoiceku-pro-local-v1',JSON.stringify([...prior.filter(r=>!scopeMatch(r,scopeId)&&r.kind!=='workspace'),...workspaceIndex,...records]));
  if(ev.length){try{const hist=JSON.parse(localStorage.getItem('invoiceku-audit-v6')||'[]');localStorage.setItem('invoiceku-audit-v6',JSON.stringify([...hist,...ev].slice(-5000)))}catch(e){toast('Data tersimpan, tetapi log lokal gagal disimpan.');}}
}
function workspaceUi(){
  const sel=$('company-switch');if(!sel)return;sel.innerHTML='<option value="">Perusahaan utama</option>'+workspaceIndex.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.data.name)+'</option>').join('');sel.value=scopeId||'';if($('account-name'))$('account-name').textContent=currentWorkspace(); 
}
async function switchWorkspace(id){
  if(id&&!workspaceIndex.some(r=>r.id===id))throw Error('Perusahaan tidak ditemukan.');
  if(id===scopeId)return;const before=scopeId,oldRecords=records;generation++;scopeId=id;draft=null;
  try{await load();workspaceUi();go('dashboard');setTimeout(()=>runDueReport().catch(e=>toast(e.message)),0);}catch(e){scopeId=before;records=oldRecords;workspaceUi();throw e}
}
function workspacePage(){
  $('content').innerHTML='<div class="panel"><div class="toolbar">'+btn('+ Perusahaan baru','workspace-add','','')+'</div><p class="muted">Satu akun dapat mengelola beberapa perusahaan terpisah. Data invoice, produk, customer dan laporan tidak tercampur. Perusahaan utama adalah data lama.</p>'+table(['Perusahaan','Status','Aksi'],[{id:'',data:{name:'Perusahaan utama'}},...workspaceIndex].map(r=>'<tr><td>'+esc(r.data.name)+'</td><td>'+((r.id||null)===scopeId?'Aktif':'—')+'</td><td>'+btn('Buka','workspace-switch',r.id)+(r.id?btn('Ubah nama','workspace-edit',r.id):'')+'</td></tr>'))+'</div>';
}
function workspaceForm(r){
  modal(r?'Ubah perusahaan':'Perusahaan baru','<form id="workspace-form">'+field('Nama workspace','name',r?.data.name||'','text','required maxlength="100"')+'<button>Simpan</button></form>');
  $('workspace-form').onsubmit=e=>{e.preventDefault();action(async()=>{const name=new FormData(e.target).get('name').trim();if(!name)throw Error('Nama wajib diisi');if(workspaceIndex.some(x=>x.id!==r?.id&&x.data.name.toLowerCase()===name.toLowerCase()))throw Error('Nama workspace sudah ada');let row={id:r?.id||uid(),owner_id:user?.id||'local',company_id:null,kind:'workspace',data:{name},version:(r?.version||0)+1,created_at:r?.created_at||new Date().toISOString(),updated_at:new Date().toISOString()};
    if(local){const prior=workspaceIndex;workspaceIndex=[...prior.filter(x=>x.id!==row.id),row];try{persistScoped()}catch(e){workspaceIndex=prior;throw e}}else{let q=r?db.from('invoiceku_records').update({data:row.data,version:row.version,updated_at:row.updated_at}).eq('id',r.id).eq('owner_id',user.id).eq('version',r.version).select().maybeSingle():db.from('invoiceku_records').insert(row).select().single();let res=await q;if(res.error)throw res.error;if(!res.data)throw Error('Workspace berubah, muat ulang');workspaceIndex=[...workspaceIndex.filter(x=>x.id!==row.id),res.data]}
    $('modal').close();workspaceUi();render();toast('Workspace tersimpan. Buka lalu lengkapi profil perusahaan di Pengaturan.');
  })}
}
async function auditPage(){
  $('content').innerHTML='<div class="panel"><h2>Riwayat aktivitas</h2><p class="muted">Aktivitas insert, update dan delete. Log lokal dibatasi 5.000 aktivitas; log cloud dicatat oleh database.</p><div id="audit-body">Memuat…</div></div>';
  let rows;if(local){rows=JSON.parse(localStorage.getItem('invoiceku-audit-v6')||'[]').filter(r=>(r.company_id||null)===scopeId).reverse().slice(0,250)}else{let q=scopeQuery(db.from('invoiceku_audit').select('id,record_id,kind,action,created_at').eq('owner_id',user.id)).order('created_at',{ascending:false}).limit(250),{data,error}=await q;if(error){if(page==='audit'&&$('audit-body'))$('audit-body').textContent='Log belum dapat dimuat. Cek migrasi V6.';return}rows=data}
  if(page==='audit'&&$('audit-body'))$('audit-body').innerHTML=table(['Waktu','Jenis data','Aksi','ID data'],rows.map(r=>'<tr><td>'+esc(new Date(r.created_at).toLocaleString('id-ID'))+'</td><td>'+esc(r.kind)+'</td><td>'+esc(r.action)+'</td><td>'+esc(r.record_id)+'</td></tr>'));
}
