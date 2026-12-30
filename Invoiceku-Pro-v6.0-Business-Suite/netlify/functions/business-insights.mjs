// Optional authenticated endpoint. Disabled by default. No raw business records are sent.
// Configure an explicit allowlist + provider API key in server-only Netlify environment variables.
const fields=['revenue','knownProfit','knownMargin','unknownInvoices','invoiceCount','operatingExpense','recordedCashIn','recordedCashOut','receivables','overdueReceivables','overpayment','negativeInvoices','topCustomerRevenueShare'];
const last=new Map();
const respond=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
export function validateAggregates(value){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==fields.length||fields.some(k=>!Object.hasOwn(value,k)))throw Error('Hanya angka agregat yang diizinkan');return Object.fromEntries(fields.map(k=>{let v=value[k];if(k==='knownMargin'&&v===null)return[k,null];if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>1e15)throw Error('Angka tidak valid');return[k,v]}))}
export default async function handler(req){
 if(req.method!=='POST')return respond({error:'Method not allowed'},405);
 const {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,OPENAI_API_KEY,OPENAI_MODEL,AI_ALLOWED_USER_IDS}=process.env;
 if(!SUPABASE_URL||!SUPABASE_PUBLISHABLE_KEY||!OPENAI_API_KEY||!OPENAI_MODEL||!AI_ALLOWED_USER_IDS)return respond({error:'AI belum dikonfigurasi; gunakan insight otomatis lokal.'},503);
 const auth=req.headers.get('authorization');if(!auth?.startsWith('Bearer '))return respond({error:'Login diperlukan'},401);
 try{
  let text=await req.text();if(text.length>3000)return respond({error:'Payload terlalu besar'},413);let metrics;try{metrics=validateAggregates(JSON.parse(text))}catch(e){return respond({error:e.message},400)}
  const identity=await fetch(SUPABASE_URL.replace(/\/$/,'')+'/auth/v1/user',{headers:{apikey:SUPABASE_PUBLISHABLE_KEY,authorization:auth},signal:AbortSignal.timeout(8000)});if(!identity.ok)return respond({error:'Sesi tidak valid'},401);
  const {id}=await identity.json();if(!id||!AI_ALLOWED_USER_IDS.split(',').map(x=>x.trim()).includes(id))return respond({error:'AI belum diizinkan untuk akun ini'},403);
  if(Date.now()-(last.get(id)||0)<60000)return respond({error:'Tunggu satu menit sebelum mencoba lagi'},429);last.set(id,Date.now());
  const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+OPENAI_API_KEY,'content-type':'application/json'},body:JSON.stringify({model:OPENAI_MODEL,input:'Ringkas metrik bisnis agregat berikut dalam bahasa Indonesia. Berikan observasi dan tindakan administrasi yang dapat diverifikasi. Jangan mengarang data, jangan memberikan keputusan investasi, dan jelaskan bahwa laporan bukan audit. Metrik: '+JSON.stringify(metrics),max_output_tokens:500,store:false}),signal:AbortSignal.timeout(20000)});
  if(!response.ok)return respond({error:'Provider AI tidak tersedia atau gagal merespons'},502);
  const output=await response.json(),summary=(output.output||[]).flatMap(x=>x.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('\n');
  if(!summary)return respond({error:'Provider tidak mengembalikan teks'},502);
  return respond({text:summary.slice(0,6000)});
 }catch(e){return respond({error:'Permintaan AI gagal. Coba kembali atau gunakan insight lokal.'},502)}
}
