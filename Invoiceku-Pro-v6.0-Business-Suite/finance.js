'use strict';
// Internal financial analysis. All invoice calculations exclude sales tax from revenue.
function hasCost(v){return v!==undefined&&v!==null&&String(v).trim()!==''&&Number.isFinite(Number(v))&&Number(v)>=0;}
function directProfit(d){
  const t=calc(d),items=d.items||[],known=items.length>0&&items.every(i=>hasCost(i.cost));
  const purchase=known?round(items.reduce((a,i)=>a+round(Number(i.qty)*Number(i.cost)),0)):null;
  const shipping=round(num(d.shipping)),cashback=round(num(d.cashback)),admin=round(num(d.admin)),other=round(num(d.otherCost));
  const extra=round(shipping+cashback+admin+other),totalCost=known?round(purchase+extra):null;
  const profit=known?round(t.taxable-totalCost):null;
  return {revenue:t.taxable,purchase,extra,totalCost,profit,margin:known&&t.taxable>0?profit/t.taxable*100:null,known};
}
function validateFinance(d){
  if((d.items||[]).some(i=>i.cost!==undefined&&i.cost!==null&&String(i.cost).trim()!==''&&!hasCost(i.cost)))throw Error('Harga beli harus berupa angka nonnegatif.');
  for(const k of ['shipping','cashback','admin','otherCost'])if(d[k]!==undefined&&!hasCost(d[k]))throw Error('Biaya langsung harus berupa angka nonnegatif.');
}
function receivable(d){let b=calc(d).balance;return {due:Math.max(0,b),credit:Math.max(0,-b)}}
function dueBucket(d,asOf=today()){
  const days=Math.max(0,Math.floor((Date.parse(asOf)-Date.parse(d.due))/86400000));
  return days===0?0:days<=30?1:days<=60?2:days<=90?3:4;
}
function rangeMatch(date,from,to){return (!from||date>=from)&&(!to||date<=to)}
function financeSummary(invoiceRecs, expenseRecs, from='',to=''){
  const rs=invoiceRecs.filter(r=>rangeMatch(r.data.date,from,to));
  let revenue=0,knownRevenue=0,knownCost=0,knownProfit=0,unknown=0,billed=0,periodReceipts=0,expense=0,cashOut=0,paidExpenseCash=0;
  for(const r of rs){const d=r.data,p=directProfit(d);revenue+=p.revenue;billed+=calc(d).total;if(p.known){knownRevenue+=p.revenue;knownCost+=p.totalCost;knownProfit+=p.profit;}else unknown++}
  for(const r of invoiceRecs)for(const p of r.data.payments||[])if(rangeMatch(p.date,from,to))periodReceipts+=num(p.amount);
  for(const r of expenseRecs){const e=r.data;if(e.cashDate&&rangeMatch(e.cashDate,from,to))cashOut+=num(e.amount);if(e.type==='operating'&&rangeMatch(e.date,from,to))expense+=num(e.amount);if(e.type==='operating'&&e.cashDate&&rangeMatch(e.cashDate,from,to))paidExpenseCash+=num(e.amount)}
  return {revenue:round(revenue),billed:round(billed),knownRevenue:round(knownRevenue),knownCost:round(knownCost),knownProfit:round(knownProfit),unknown,
    knownMargin:knownRevenue>0?knownProfit/knownRevenue*100:null,expense:round(expense),operatingResult:unknown?null:round(knownProfit-expense),
    receipts:round(periodReceipts),cashOut:round(cashOut),paidExpenseCash:round(paidExpenseCash),netCash:round(periodReceipts-cashOut),count:rs.length};
}
function fMoney(v){return v===null?'Belum lengkap':money(v)}
function fPercent(v){return v===null?'—':v.toFixed(2)+'%'}
function fMetrics(items){return '<div class="finance-metrics">'+items.map(([k,v,detail])=>'<div class="metric"><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong><div class="caption">'+esc(detail||'')+'</div></div>').join('')+'</div>'}
function profitPreview(d){
  const root=$('profit-preview');if(!root)return;const p=directProfit(d);
  root.innerHTML=fMetrics([['Penjualan neto',money(p.revenue),'Di luar pajak'],['HPP + biaya langsung',fMoney(p.totalCost),p.known?'Modal dan biaya transaksi':'Isi harga beli seluruh item'],['Margin transaksi',fMoney(p.profit),fPercent(p.margin)]]);
}
function financialFilter(){
  return '<div class="toolbar finance-filter"><label>Dari tanggal<input id="fin-from" type="date"></label><label>Sampai tanggal<input id="fin-to" type="date"></label>'+btn('Ekspor Excel','finance-export')+'</div>';
}
function financePeriod(){return [$('fin-from')?.value||'',$('fin-to')?.value||'']}
function financePage(){
  const r=$('content');r.innerHTML='<div class="stack"><div class="panel"><h2>Performa keuangan</h2><p class="muted">Pendapatan berdasarkan tanggal invoice; penerimaan dan pengeluaran berdasarkan tanggal kas.</p>'+financialFilter()+'</div><div id="finance-body" class="stack"></div></div>';
  const update=()=>{
    const [from,to]=financePeriod();if(from&&to&&from>to){$('finance-body').textContent='Rentang tanggal tidak valid.';return}
    const arr=invoices().filter(r=>rangeMatch(r.data.date,from,to)),s=financeSummary(invoices(),all('expense'),from,to);
    let customer=new Map();for(const r of arr){const p=directProfit(r.data),name=r.data.buyer.name||'Tanpa nama',key=r.data.buyerId||name.trim().toLowerCase();let a=customer.get(key)||{name,sales:0,profit:0,missing:0,count:0};a.sales+=p.revenue;a.count++;if(p.known)a.profit+=p.profit;else a.missing++;customer.set(key,a)}
    $('finance-body').innerHTML=fMetrics([['Pendapatan neto',money(s.revenue),s.count+' invoice'],['HPP terdata',money(s.knownCost),s.unknown+' invoice belum lengkap'],['Margin terdata',money(s.knownProfit),fPercent(s.knownMargin)+' dari penjualan terdata'],['Hasil operasi',fMoney(s.operatingResult),'Margin dikurangi biaya operasional']])+
      (s.unknown?'<div class="notice">Ada '+s.unknown+' invoice tanpa harga beli lengkap. HPP, margin dan hasil operasi tidak dianggap final hingga semua biaya dilengkapi.</div>':'')+
      '<div class="panel"><h2>Ringkasan operasional (basis akrual sederhana)</h2>'+table(['Pos','Nilai'],[['Penjualan neto (tanpa pajak)',money(s.revenue)],['Penjualan dengan HPP lengkap',money(s.knownRevenue)],['HPP + biaya langsung terdata',money(s.knownCost)],['Margin terdata',money(s.knownProfit)],['Biaya operasional',money(s.expense)],['Estimasi hasil operasi',fMoney(s.operatingResult)]].map(([k,v])=>'<tr><td>'+esc(k)+'</td><td class="money">'+esc(v)+'</td></tr>'))+'<p class="muted">Bukan laporan akuntansi resmi; tidak mencakup penyusutan, kewajiban pajak, persediaan atau pos nonoperasional yang belum dicatat.</p></div>'+
      '<div class="panel"><h2>Arus kas tercatat (periode)</h2>'+fMetrics([['Penerimaan invoice',money(s.receipts),'Tanggal bayar'],['Pengeluaran tercatat',money(s.cashOut),'Tanggal kas keluar'],['Arus kas bersih tercatat',money(s.netCash),'Bukan saldo rekening']])+'<p class="muted">Catat kas keluar pembelian dan biaya langsung melalui menu Biaya sebagai kategori Kas pembelian/biaya langsung. Jangan masukkan kembali sebagai biaya operasional.</p></div>'+
      '<div class="panel"><h2>Profitabilitas invoice</h2>'+table(['Invoice','Customer','Pendapatan','HPP + biaya','Margin','%',''],arr.map(r=>{let d=r.data,p=directProfit(d);return '<tr><td>'+esc(d.number)+'</td><td>'+esc(d.buyer.name)+'</td><td>'+money(p.revenue)+'</td><td>'+fMoney(p.totalCost)+'</td><td>'+fMoney(p.profit)+'</td><td>'+fPercent(p.margin)+'</td><td>'+btn('Buka','edit-invoice',r.id)+'</td></tr>'}))+'</div>'+
      '<div class="panel"><h2>Performa customer</h2>'+table(['Customer','Invoice','Penjualan neto','Margin terdata','Biaya belum lengkap'],[...customer.values()].sort((a,b)=>b.sales-a.sales).map(a=>'<tr><td>'+esc(a.name)+'</td><td>'+a.count+'</td><td>'+money(a.sales)+'</td><td>'+money(a.profit)+'</td><td>'+a.missing+'</td></tr>'))+'</div>';
  };
  $('fin-from').onchange=$('fin-to').onchange=update;update();
}
function arPage(){
  const arr=invoices(),b=[0,0,0,0,0];let dues=0,credits=0;
  for(const r of arr){let p=receivable(r.data);dues+=p.due;credits+=p.credit;b[dueBucket(r.data)]+=p.due}
  $('content').innerHTML='<div class="stack">'+fMetrics([['Piutang bruto',money(dues),'Tagihan belum lunas'],['Jatuh tempo',money(b.slice(1).reduce((a,x)=>a+x,0)),'Piutang lewat jatuh tempo'],['Kelebihan bayar',money(credits),'Tidak mengurangi tagihan lain']])+'<div class="panel"><h2>Umur piutang</h2><div class="aging-grid">'+['Belum tempo','1–30 hari','31–60 hari','61–90 hari','>90 hari'].map((x,i)=>'<div><small>'+x+'</small><strong>'+money(b[i])+'</strong><div class="aging-track"><span style="width:'+(dues?b[i]/dues*100:0)+'%"></span></div></div>').join('')+'</div></div><div class="panel"><div class="toolbar"><input id="ar-search" placeholder="Cari invoice atau customer"><select id="ar-filter"><option value="">Semua saldo</option><option value="due">Belum lunas</option><option value="late">Jatuh tempo</option><option value="credit">Kelebihan bayar</option></select>'+btn('Ekspor Excel','ar-export')+'</div><div id="ar-table"></div></div></div>';
  const update=()=>{let q=$('ar-search').value.toLowerCase(),f=$('ar-filter').value;const rows=arr.filter(r=>{let d=r.data,p=receivable(d);return (d.number+' '+d.buyer.name).toLowerCase().includes(q)&&(f==='due'?p.due>0:f==='late'?p.due>0&&dueBucket(d)>0:f==='credit'?p.credit>0:p.due>0||p.credit>0)});$('ar-table').innerHTML=table(['Nomor','Customer','Jatuh tempo','Piutang','Kelebihan bayar','Aksi'],rows.map(r=>{let d=r.data,p=receivable(d);return '<tr><td>'+esc(d.number)+'</td><td>'+esc(d.buyer.name)+'</td><td>'+esc(d.due)+'</td><td>'+money(p.due)+'</td><td>'+money(p.credit)+'</td><td>'+btn('Pembayaran','payment',r.id)+'</td></tr>'}))};
  $('ar-search').oninput=$('ar-filter').onchange=update;update();
}
const expenseTypes={operating:'Biaya operasional',direct_cash:'Kas pembelian / biaya langsung',other_cash:'Kas keluar lainnya'};
function expensePage(){
  const rows=all('expense').slice().sort((a,b)=>b.data.date.localeCompare(a.data.date));
  $('content').innerHTML='<div class="stack"><div class="notice">Gunakan Biaya operasional untuk biaya yang belum dimasukkan pada invoice. Gunakan Kas pembelian / biaya langsung untuk merekam pembayaran supplier, ongkir atau biaya invoice yang sudah diperhitungkan pada HPP.</div><div class="panel"><div class="toolbar">'+btn('+ Catat biaya','expense-add','','')+btn('Ekspor biaya','expense-export')+'</div>'+table(['Tanggal biaya','Keterangan','Kategori','Nilai','Tanggal kas keluar','Aksi'],rows.map(r=>{let d=r.data;return '<tr><td>'+esc(d.date)+'</td><td>'+esc(d.description)+'</td><td>'+esc(expenseTypes[d.type]||d.type)+'</td><td>'+money(d.amount)+'</td><td>'+esc(d.cashDate||'Belum dibayar')+'</td><td>'+btn('Edit','expense-edit',r.id)+btn('Hapus','delete',r.id,'danger')+'</td></tr>'}))+'</div></div>';
}
function expenseForm(r){
  const d=r?.data||{date:today(),type:'operating',amount:'',description:'',cashDate:'',reference:''};
  modal(r?'Edit biaya':'Catat biaya','<form id="expense-form">'+field('Keterangan','description',d.description,'text','required')+'<div class="grid">'+field('Tanggal biaya','date',d.date,'date','required')+field('Nominal','amount',d.amount,'number','required min="0.01" step="0.01"')+'</div><label>Kategori<select name="type">'+Object.entries(expenseTypes).map(([k,v])=>'<option value="'+k+'" '+(d.type===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+field('Tanggal kas keluar (kosong jika belum dibayar)','cashDate',d.cashDate,'date')+field('Referensi invoice / bukti','reference',d.reference)+'<button>Simpan</button></form>');
  $('expense-form').onsubmit=e=>{e.preventDefault();action(async()=>{const n=Object.fromEntries(new FormData(e.target));n.amount=round(Number(n.amount));n.description=n.description.trim();if(!n.description||!Number.isFinite(n.amount)||n.amount<=0||!validDate(n.date)||(n.cashDate&&!validDate(n.cashDate))||!expenseTypes[n.type])throw Error('Data biaya tidak valid.');await save('expense',n,r);$('modal').close();render();toast('Biaya tersimpan')})}
}
async function financeExport(){
  const [from,to]=financePeriod();if(from&&to&&from>to)throw Error('Rentang tanggal tidak valid');
  const w=workbook(),s=financeSummary(invoices(),all('expense'),from,to),arr=invoices().filter(r=>rangeMatch(r.data.date,from,to));
  tab(w,'Ringkasan',['Pos','Nilai'],[['Periode dari',from||'Semua'],['Periode sampai',to||'Semua'],['Pendapatan neto',s.revenue],['Pendapatan HPP lengkap',s.knownRevenue],['HPP terdata',s.knownCost],['Margin terdata',s.knownProfit],['Invoice HPP belum lengkap',s.unknown],['Biaya operasional',s.expense],['Hasil operasi',s.operatingResult===null?'Data belum lengkap':s.operatingResult],['Penerimaan kas',s.receipts],['Pengeluaran kas tercatat',s.cashOut],['Kas bersih tercatat',s.netCash]]);
  tab(w,'Profit per invoice',['Nomor','Tanggal','Pelanggan','Penjualan neto','HPP modal','Biaya langsung','Total biaya','Margin','Margin %'],arr.map(r=>{let d=r.data,p=directProfit(d);return [d.number,d.date,d.buyer.name,p.revenue,p.purchase,p.extra,p.totalCost,p.profit,p.margin]}));
  tab(w,'Kas masuk',['Tanggal bayar','Invoice','Pelanggan','Jumlah','Referensi'],invoices().flatMap(r=>(r.data.payments||[]).filter(p=>rangeMatch(p.date,from,to)).map(p=>[p.date,r.data.number,r.data.buyer.name,p.amount,p.reference])));
  tab(w,'Kas keluar',['Tanggal kas keluar','Biaya','Kategori','Nominal','Referensi'],all('expense').filter(r=>r.data.cashDate&&rangeMatch(r.data.cashDate,from,to)).map(r=>[r.data.cashDate,r.data.description,expenseTypes[r.data.type],r.data.amount,r.data.reference]));
  await saveBook(w,'InvoiceKu-Finance-'+today());
}
async function arExport(){const w=workbook();tab(w,'Piutang',['Nomor','Customer','Jatuh tempo','Piutang','Kelebihan bayar','Hari terlambat'],invoices().map(r=>{let d=r.data,p=receivable(d);return [d.number,d.buyer.name,d.due,p.due,p.credit,p.due>0?age(d):0]}));await saveBook(w,'InvoiceKu-Piutang-'+today())}
async function expenseExport(){const w=workbook();tab(w,'Biaya',['Tanggal','Deskripsi','Kategori','Nilai','Tanggal kas keluar','Referensi'],all('expense').map(r=>[r.data.date,r.data.description,expenseTypes[r.data.type],r.data.amount,r.data.cashDate,r.data.reference]));await saveBook(w,'InvoiceKu-Biaya-'+today())}
