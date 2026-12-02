// Dashboard NOFO: tampilan & interaksi. Dibuka lewat index.php (wajib login).
// ===================== 1. DATA (dimuat dari database lewat api/data.php) =====================
// Bentuk tiap variabel mengikuti tabel di EERD. Isinya diambil ulang oleh muatData()
// setiap kali ada perubahan, jadi yang tampil selalu sama dengan isi database.
var REF = new Date(), REFS = '';   // "hari ini" menurut server
var MITRA = {}, ANGGOTA = {}, KOM = {}, PRODUK = [], PROYEK = [], ITEM = [], RIWAYAT_PROYEK = [], SAMPEL = [], KAS = [];
var GRADES = ['A','B','C'];
var BULAN_PANJANG = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

// Hak akses per jabatan TIDAK ditulis di sini lagi: dikirim dari PHP (includes/auth.php, HAK_AKSES)
// lewat window.NOFO.hak, dan server menolak aksi yang tidak sesuai hak.
var ALUR = ['Approach','Menerima Tawaran','Kirim Sampel','Menunggu Hasil QC','Deal'];
var LUAR = ['Sampel Gagal','Belum Deal'];
var SELESAI = ['Deal','Sampel Gagal','Belum Deal'];
var BULAN = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
var STATUS_ALL = ALUR.concat(LUAR);
// sama persis dengan fungsi transisi_valid() di database
var TRANSISI = {
  'Approach':['Menerima Tawaran','Belum Deal'],
  'Menerima Tawaran':['Kirim Sampel','Belum Deal'],
  'Kirim Sampel':['Menunggu Hasil QC','Belum Deal'],
  'Menunggu Hasil QC':['Deal','Sampel Gagal','Belum Deal'],
  'Sampel Gagal':['Kirim Sampel','Belum Deal'],
  'Belum Deal':['Approach','Menerima Tawaran','Kirim Sampel'],
  'Deal':[]
};
var QC_LABEL = {
  'Belum_Uji':'Belum Uji',
  'Kirim_Sampel':'Kirim Sampel',
  'Sampel_Gagal':'Sampel Gagal',
  'Lolos_QC':'Lolos QC'
};
// jenis_perubahan di RIWAYAT_PROYEK
var RIW_LABEL = {
  'Status':'Status',
  'Revisi Proyek':'Revisi Proyek',
  'Revisi Item':'Revisi Item'
};
var SUMBER_MASUK = ['Pembayaran Client','Modal','Hibah','Hadiah Lomba','Lainnya'];
var SEGMEN = ['Kafe dan restoran','Retail modern','Industri FMCG','Hotel & Katering'];
var LOKASI = ['Cianjur','Lembang','Pangalengan','Garut','Ciwidey'];
var RINGKAS = {CEO:'Ringkasan proyek, sampel, dan kas NOFO.',COO:'Ringkasan operasional proyek dan sampel.',CFO:'Ringkasan kas dan margin proyek.',CMO:'Ringkasan klien, proyek, dan margin.',CTO:'Ringkasan sistem, tim, dan akun.',Anggota:'Ringkasan proyek dan sampel NOFO.'};

// ===================== 2. HELPER FORMAT & KALKULASI AMAN =====================
function rp(n){
  if(n===null||n===undefined||n===''||isNaN(Number(n)))return '—';
  var v=Number(n);
  var s=String(Math.abs(Math.round(v))).replace(/\B(?=(\d{3})+(?!\d))/g,'.');
  return (v<0?'−':'')+'Rp'+s;
}
function tgl(s){if(!s)return '—';var d=new Date(s+'T00:00:00');return isNaN(d.getTime())?'—':d.getDate()+' '+BULAN[d.getMonth()]+' '+d.getFullYear();}
function hari(s){if(!s)return 0;return Math.round((REF-new Date(s+'T00:00:00'))/864e5);}
function pill(code,label){var cls=String(code||'').replace(/\s/g,'');return '<span class="pill p-'+cls+'">'+esc(label||code)+'</span>';}
function qcPill(st){return pill(st,QC_LABEL[st]||st);}
function riwPill(j){return pill(j,RIW_LABEL[j]||j);}
function isValNum(v){return v!==null&&v!==undefined&&v!==''&&!isNaN(Number(v));}
function hasHarga(i){return isValNum(i.beli)&&isValNum(i.ongkir)&&isValNum(i.jual);}
function marginKg(i){return hasHarga(i)?(Number(i.jual)-Number(i.beli)-Number(i.ongkir)):null;}
function marginProyek(id){
  var its=ITEM.filter(function(i){return i.p===id&&hasHarga(i);});
  if(!its.length)return null;
  return its.reduce(function(a,i){return a+marginKg(i)*Number(i.qty);},0);
}
function produkLabel(x){return (MITRA[x.s]?MITRA[x.s].nama:x.s)+' · '+(KOM[x.k]||x.k)+' · Grade '+x.g;}
// Kunci komposit PRODUK_SUPPLIER (id_supplier + id_komoditas + grade)
function pk(x){return x.s+'|'+x.k+'|'+x.g;}
function getProduk(key){return PRODUK.find(x=>pk(x)===key)||null;}
function itemLabel(it){return it?('#'+it.no+' '+(KOM[it.k]||it.k)+' (Grade '+it.grade+')'):'—';}
function itemRef(p,no){return p+' · #'+no;}

// ===================== 3. STATE & KONTROL AKSES =====================
// Pengguna yang login diambil dari sesi PHP (index.php), bukan dari pilihan di browser
const NOFO = window.NOFO;
let CUR = NOFO.user.id, VIEW = 'dashboard';
const F = {proyek:'Semua', sampel:'Semua', kasJenis:'Semua', kasBulan:'Semua'};
const VIEWS = ['dashboard','proyek','sampel','klien','supplier','komoditas','kas','laporan','tim'];
const me = () => ANGGOTA[CUR];
const jab = () => me().jabatan;
const HAK_SAYA = new Set(NOFO.hak);
const KUNCI_HAK = {margin: 'lihat_margin', kas: 'kelola_kas', report: 'lihat_laporan', cto: 'kelola_tim'};
const hak = k => HAK_SAYA.has(KUNCI_HAK[k]);
const hakView = () => ({margin: hak('margin'), kas: hak('kas'), report: hak('report'), cto: hak('cto')});
const isMgr = () => HAK_SAYA.has('kelola_proyek');   // proyek, item, status, klien
const isCOO = () => HAK_SAYA.has('kelola_qc');       // sampel QC, supplier, produk, komoditas
const seeMargin = () => hak('margin');

function $(id){return document.getElementById(id);}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function getP(id){return PROYEK.find(p=>p.id===id)||null;}
// ITEM_PROYEK diidentifikasi oleh (id_proyek, no_item)
function getItem(p,no){no=Number(no);return ITEM.find(i=>i.p===p&&i.no===no)||null;}
function sampelItem(s){return getItem(s.p,s.no);}
function sampelOfItem(p,no){no=Number(no);return SAMPEL.filter(s=>s.p===p&&s.no===no);}
function getPBySampel(s){return getP(s.p);}
function itemHasSampel(p,no){return sampelOfItem(p,no).length>0;}
// Status QC item = atribut turunan dari SAMPEL_QC terakhir (tidak disimpan di ITEM_PROYEK)
function statusQC(it){
  if(!it)return 'Belum_Uji';
  const ss=sampelOfItem(it.p,it.no).slice().sort((a,b)=>a.masuk<b.masuk?1:a.masuk>b.masuk?-1:(a.id<b.id?1:-1));
  if(!ss.length)return 'Belum_Uji';
  return ({'Menunggu':'Kirim_Sampel','Lolos':'Lolos_QC','Tidak Lolos':'Sampel_Gagal'})[ss[0].hasil]||'Belum_Uji';
}
function byTglDesc(a,b){return a.tgl<b.tgl?1:a.tgl>b.tgl?-1:(a.id<b.id?1:-1);}
function byRiwDesc(a,b){return a.waktu<b.waktu?1:a.waktu>b.waktu?-1:(a.id<b.id?1:-1);}
function num(n){return isValNum(n)?Number(n).toLocaleString('id-ID'):'—';}
function normWA(v){let s=String(v||'').replace(/[\s\-().]/g,'');if(s.charAt(0)==='+')s=s.slice(1);if(s.charAt(0)==='0')s='62'+s.slice(1);else if(s.charAt(0)==='8')s='62'+s;return s;}
function waOk(s){return /^628\d{7,11}$/.test(s);}
function waLink(s){return s?`<a href="https://wa.me/${esc(s)}" target="_blank" rel="noopener" style="color:var(--green)">${esc(s)}</a>`:'<span class="mut">—</span>';}
function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('show');clearTimeout(toast._t);toast._t=setTimeout(()=>t.classList.remove('show'),3000);}
function err(msg){const b=$('ferr');if(b)b.innerHTML=`<div class="msg w">${msg}</div>`;return false;}

// ===================== API: baca & simpan ke database lewat PHP =====================
let TERAKHIR_MUAT = 0;
async function muatData(){
  const r = await fetch('api/index.php?ep=data', {credentials: 'same-origin', cache: 'no-store'});
  if (r.status === 401) { location.href = 'login.php?habis=1'; throw new Error('Sesi login berakhir.'); }
  const j = await r.json().catch(() => ({ok: false, error: 'Server tidak merespons dengan benar.'}));
  if (!j.ok) throw new Error(j.error || 'Data gagal dimuat.');
  const d = j.data;
  MITRA = d.MITRA; ANGGOTA = d.ANGGOTA; KOM = d.KOM; PRODUK = d.PRODUK; PROYEK = d.PROYEK;
  ITEM = d.ITEM; RIWAYAT_PROYEK = d.RIWAYAT_PROYEK; SAMPEL = d.SAMPEL; KAS = d.KAS;
  REFS = j.hari_ini; REF = new Date(REFS + 'T00:00:00');
  TERAKHIR_MUAT = Date.now();
  // jabatan akun sendiri diubah? muat ulang halaman supaya menu & hak akses ikut berubah
  if (!ANGGOTA[CUR] || ANGGOTA[CUR].jabatan !== NOFO.user.jabatan) { location.reload(); throw new Error('Data akun berubah, memuat ulang…'); }
}
async function api(ep, body){
  let r;
  try {
    // semua endpoint lewat satu pintu api/index.php (lihat komentar di file itu)
    r = await fetch('api/index.php?ep=' + encodeURIComponent(ep.replace(/\.php$/, '')), {method: 'POST', credentials: 'same-origin',
      headers: {'Content-Type': 'application/json', 'X-CSRF-Token': NOFO.csrf}, body: JSON.stringify(body)});
  } catch (e) { return {ok: false, error: 'Tidak bisa terhubung ke server. Pastikan Apache di XAMPP menyala.'}; }
  if (r.status === 401) { location.href = 'login.php?habis=1'; return {ok: false, error: 'Sesi login berakhir.'}; }
  return r.json().catch(() => ({ok: false, error: 'Server tidak merespons dengan benar (kode ' + r.status + ').'}));
}
// Kirim perubahan ke server. Tombol simpan dikunci selama proses supaya tidak terkirim dua kali.
// Kalau ditolak (oleh PHP atau aturan database), pesannya tampil di form dan tidak ada data yang berubah.
// Kalau berhasil, data dimuat ulang dari database lalu lanjut(balasan) dijalankan.
async function kirim(ep, body, lanjut){
  const btn = document.querySelector('#modalRoot .mf .btn.pri');
  if (btn && btn.disabled) return null;
  const label = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan…'; }
  const j = await api(ep, body);
  if (!j.ok) {
    if (btn && document.body.contains(btn)) { btn.disabled = false; btn.textContent = label; }
    if ($('ferr')) err(esc(j.error)); else toast(j.error);
    return null;
  }
  try { await muatData(); } catch (e) { toast(e.message); return null; }
  if (lanjut) lanjut(j);
  return j;
}
function selesai(j){ closeModal(); afterChange(j.pesan); }
// bulan-bulan terakhir (format YYYY-MM) sampai bulan berjalan
function bulanTerakhir(n){
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(REF.getFullYear(), REF.getMonth() - i, 1);
    out.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'));
  }
  return out;
}

// Kelayakan item untuk sampel baru (sama dengan aturan database):
// item yang sudah Lolos tidak perlu sampel lagi, dan tiap item maksimal 1 sampel Menunggu
function alasanTakBisaSampel(p,no){
  const ss=sampelOfItem(p,no);
  if(ss.some(s=>s.hasil==='Lolos'))return 'sudah lolos QC';
  if(ss.some(s=>s.hasil==='Menunggu'))return 'masih ada sampel menunggu';
  return '';
}


// ===================== 4. MODAL =====================
let OKFN = null;
function openModal(html,wide){
  $('modalRoot').innerHTML=`<div class="ovl" id="ovl"><div class="modal${wide?' wide':''}" role="dialog" aria-modal="true">${html}</div></div>`;
  $('ovl').addEventListener('mousedown',e=>{if(e.target.id==='ovl')closeModal();});
}
function closeModal(){$('modalRoot').innerHTML='';}
function mHead(t){return `<div class="mh"><h3>${t}</h3><button class="x" type="button" onclick="closeModal()" aria-label="Tutup">×</button></div>`;}
function confirmModal(title,body,okFn,cancelJs,okLabel){
  OKFN=okFn;
  openModal(mHead(title)+`<div class="mb"><div>${body}</div><div id="ferr"></div></div><div class="mf"><button class="btn" onclick="${cancelJs||'closeModal()'}">Batal</button><button class="btn pri" onclick="OKFN&&OKFN()">${okLabel||'Ya, lanjutkan'}</button></div>`);
}
function infoModal(title,body,backJs){
  openModal(mHead(title)+`<div class="mb">${body}</div><div class="mf"><button class="btn" onclick="${backJs||'closeModal()'}">Mengerti</button></div>`);
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});

// ===================== 5. NAVIGASI & HEADER =====================
function go(v){
  const VIEW_ROLE={kas:'kas',laporan:'report',tim:'cto'};
  if(VIEWS.indexOf(v)<0||(VIEW_ROLE[v]&&!hak(VIEW_ROLE[v])))v='dashboard';
  VIEW=v;
  document.querySelectorAll('.view').forEach(el=>el.classList.toggle('hidden',el.id!=='view-'+v));
  document.querySelectorAll('.nav a[data-view]').forEach(a=>a.classList.toggle('on',a.dataset.view===v));
  renderView();
  window.scrollTo(0,0);
}
function renderView(){({dashboard:renderDashboard,proyek:renderProyek,sampel:renderSampel,klien:renderKlien,supplier:renderSupplier,komoditas:renderKomoditas,kas:renderKas,laporan:renderLaporan,tim:renderTim})[VIEW]();}
function refresh(){
  const vr={kas:'kas',laporan:'report',tim:'cto'};
  renderHeader();
  if(vr[VIEW]&&!hak(vr[VIEW])){
    if(location.hash&&location.hash!=='#dashboard')history.replaceState(null,'','#dashboard');
    go('dashboard');
    return;
  }
  renderView();
}
function afterChange(msg){refresh();if(msg)toast(msg);}
function setF(k,v){F[k]=v;renderView();}

function buildAlerts(){
  const al=[];
  if(hak('margin'))ITEM.forEach(i=>{
    const p=getP(i.p), mk=marginKg(i);
    if(p&&mk!==null&&mk<0&&LUAR.indexOf(p.status)<0)al.push(`<div class="w">Margin minus: ${esc(KOM[i.k])} (Grade ${i.grade}) di ${i.p} (${rp(mk)}/kg). Cek harga jual atau cari supplier lain.</div>`);
  });
  SAMPEL.filter(s=>s.hasil==='Menunggu').forEach(s=>{
    al.push(`<div class="i">Sampel ${s.id} (${esc(KOM[s.k])} Grade ${s.g}, ${esc(MITRA[s.s].nama)} · ${itemRef(s.p,s.no)}) menunggu hasil ${Math.max(0,hari(s.masuk))} hari.</div>`);
  });
  return al;
}
function renderHeader(){
  const ag=me(), r=ag.jabatan;
  $('hello').textContent='Selamat datang, '+ag.nama;
  $('helloSub').textContent=r+' · '+RINGKAS[r];
  $('whoNm').textContent=ag.nama+' — '+r;
  $('whoJab').textContent='ID '+CUR+' · @'+ag.username;
  document.querySelectorAll('.nav [data-role]').forEach(el=>el.classList.toggle('hidden',!hak(el.getAttribute('data-role'))));
  $('navQc').textContent=SAMPEL.filter(s=>s.hasil==='Menunggu').length||'';
  $('bellN').textContent=buildAlerts().length;
  $('chipTgl').textContent='Data per '+REF.getDate()+' '+BULAN_PANJANG[REF.getMonth()]+' '+REF.getFullYear();
}

// ===================== 6. DASHBOARD =====================
function renderDashboard(){
  var can=hakView();
  document.querySelectorAll('#view-dashboard [data-need]').forEach(function(el){el.classList.toggle('hidden',!can[el.getAttribute('data-need')]);});
  [['cProyek','cArus'],['cSampel','cTawar'],['cKas','cMarginKom']].forEach(function(pair){
    var a=$(pair[0]),b=$(pair[1]);
    a.dataset.w=a.dataset.w||(a.classList.contains('c8')?'8':'7');
    a.classList.remove('c7','c8','c12');b.classList.remove('c4','c5','c12');
    var aH=a.classList.contains('hidden'),bH=b.classList.contains('hidden');
    if(bH){a.classList.add('c12');}else if(aH){b.classList.add('c12');}
    else{a.classList.add('c'+a.dataset.w);b.classList.add(a.dataset.w==='8'?'c4':'c5');}
  });

  var aktif=PROYEK.filter(function(p){return SELESAI.indexOf(p.status)<0;});
  var deal=PROYEK.filter(function(p){return p.status==='Deal';});
  $('kAktif').textContent=aktif.length;
  $('kAktifS').textContent=deal.length+' proyek deal berjalan · '+PROYEK.length+' proyek total';

  var tunggu=SAMPEL.filter(function(s){return s.hasil==='Menunggu';});
  var terlama=tunggu.length?Math.max.apply(null,tunggu.map(function(s){return hari(s.masuk);})):0;
  $('kQc').textContent=tunggu.length;
  $('kQcS').textContent=tunggu.length?'Terlama '+Math.max(0,terlama)+' hari sejak masuk':'Tidak ada yang menunggu';

  var aktifPriced=aktif.filter(function(p){return marginProyek(p.id)!==null;});
  var mAktif=aktifPriced.reduce(function(a,p){return a+marginProyek(p.id);},0);
  $('kMargin').textContent=aktifPriced.length?rp(mAktif):'—';
  $('kMarginS').textContent='Dari '+aktifPriced.length+' dari '+aktif.length+' proyek aktif yang sudah punya harga';

  $('kSaldoL').textContent='Saldo kas '+BULAN_PANJANG[REF.getMonth()]+' '+REF.getFullYear();
  var okt=KAS.filter(function(t){return t.tgl.slice(0,7)===REFS.slice(0,7);});
  var masuk=okt.filter(function(t){return t.jenis==='PEMASUKAN';}).reduce(function(a,t){return a+t.nom;},0);
  var keluar=okt.filter(function(t){return t.jenis==='PENGELUARAN';}).reduce(function(a,t){return a+t.nom;},0);
  var saldo=masuk-keluar, kS=$('kSaldo');
  kS.textContent=(saldo>=0?'+':'')+rp(saldo);kS.className='v '+(saldo>=0?'pos':'neg');
  $('kSaldoS').textContent='Masuk '+rp(masuk)+' · keluar '+rp(keluar);

  var flow='';
  ALUR.forEach(function(st,i){
    var ps=PROYEK.filter(function(p){return p.status===st;});
    flow+='<div class="step"><div class="t"><span class="no">'+(i+1)+'</span>'+st+'</div><div class="c">'+ps.length+'</div><div class="ids">'+ps.map(function(p){return '<span title="'+esc(p.nama)+'">'+p.id+'</span>';}).join('')+'</div></div>';
  });
  $('flow').innerHTML=flow;
  $('sideOut').innerHTML='<span>Di luar alur:</span>'+LUAR.map(function(st){
    var ps=PROYEK.filter(function(p){return p.status===st;});
    return '<div class="step">'+pill(st)+'<span class="c">'+ps.length+'</span><span class="mut">'+ps.map(function(p){return p.id;}).join(', ')+'</span></div>';
  }).join('');

  var al=buildAlerts();
  $('alerts').innerHTML=al.length?al.join(''):'<div class="ok">Tidak ada yang perlu dicek.</div>';

  var th='<tr><th>ID</th><th>Proyek</th><th>Item</th><th>PIC</th><th>Status</th>'+(can.margin?'<th class="num">Margin rencana</th>':'')+'</tr>';
  $('tProyek').innerHTML=th+PROYEK.slice(0,8).map(function(p){
    var m=marginProyek(p.id);
    var tglInfo='dibuat '+tgl(p.tanggal_dibuat)+(p.tanggal_mou?' · MoU '+tgl(p.tanggal_mou):'');
    var mCell=can.margin?(m===null?'<td class="num mut">—</td>':'<td class="num'+(m<0?' minus':'')+'">'+rp(m)+'</td>'):'';
    return '<tr class="click" onclick="detailProyek(\''+p.id+'\')"><td>'+p.id+'</td><td><b>'+esc(p.nama)+'</b><div class="mut">'+esc(MITRA[p.m].nama)+' · '+tglInfo+'</div></td><td>'+itemRingkas(p.id)+'</td><td>'+esc(ANGGOTA[p.pic].nama)+'</td><td>'+pill(p.status)+'</td>'+mCell+'</tr>';
  }).join('');

  $('tSampel').innerHTML='<tr><th>ID</th><th>Produk diuji</th><th>Proyek / Item</th><th>Masuk</th><th>Hasil</th></tr>'+SAMPEL.slice(0,7).map(function(s){
    var it=sampelItem(s), p=getP(s.p);
    var ket=s.hasil==='Menunggu'?'Menunggu '+Math.max(0,hari(s.masuk))+' hari':(s.alasan?esc(s.alasan):'Keluar '+tgl(s.keluar));
    return '<tr><td>'+s.id+'</td><td>'+esc(produkLabel(s))+'</td><td>'+(p?p.id:'—')+'<div class="mut">'+esc(itemLabel(it))+'</div></td><td>'+tgl(s.masuk)+'</td><td>'+pill(s.hasil)+'<div class="mut">'+ket+'</div></td></tr>';
  }).join('');

  var perKom={};
  PRODUK.forEach(function(x){(perKom[x.k]=perKom[x.k]||[]).push(x);});
  $('tTawar').innerHTML='<tr><th>Komoditas</th><th>Termurah</th><th class="num">Harga/kg</th><th class="num">Kapasitas</th></tr>'+Object.keys(perKom).sort(function(a,b){return KOM[a]<KOM[b]?-1:1;}).map(function(k){
    var list=perKom[k].slice().sort(function(a,b){return a.harga-b.harga;}), b=list[0];
    return '<tr><td>'+esc(KOM[k])+'<div class="mut">'+list.length+' penawaran</div></td><td>'+esc(MITRA[b.s].nama)+'<div class="mut">Grade '+b.g+'</div></td><td class="num">'+rp(b.harga)+'</td><td class="num">'+num(b.kap)+' kg/mgg</td></tr>';
  }).join('');

  if(can.kas){
    $('tKas').innerHTML='<tr><th>ID</th><th>Tanggal</th><th>Jenis</th><th>Rincian</th><th>Proyek</th><th class="num">Nominal</th></tr>'+KAS.slice().sort(byTglDesc).slice(0,7).map(kasRow).join('');
    drawChart();
  }

  if(can.margin){
    var mk={};
    ITEM.forEach(function(i){
      var p=getP(i.p), mkg=marginKg(i);
      if(!p||LUAR.indexOf(p.status)>=0||mkg===null)return;
      mk[i.k]=(mk[i.k]||0)+mkg*Number(i.qty);
    });
    var ks=Object.keys(mk).sort(function(a,b){return mk[b]-mk[a];});
    var max=Math.max.apply(null,ks.map(function(k){return Math.abs(mk[k]);}))||1;
    $('bars').innerHTML=ks.length?ks.map(function(k){
      var v=mk[k], w=Math.max(2,Math.round(Math.abs(v)/max*100));
      return '<div class="bar"><span>'+esc(KOM[k])+'</span><div class="tr"><div class="fl'+(v<0?' neg':'')+'" style="width:'+w+'%"></div></div><span class="num'+(v<0?' minus':'')+'" style="text-align:right">'+rp(v)+'</span></div>';
    }).join(''):'<p class="mut">Belum ada item proyek dengan harga lengkap.</p>';
  }
}

function kasRow(t){
  var mNama=(t.m&&MITRA[t.m])?esc(MITRA[t.m].nama):'';
  var rinci;
  if(t.jenis==='PEMASUKAN'){
    var src=t.sumber||'Pembayaran Client';
    var topLabel=t.inv?esc(t.inv):('Sumber: '+esc(src));
    var sub=[];
    if(t.inv)sub.push(esc(src));
    if(mNama)sub.push(mNama);
    else if(!t.inv)sub.push('non-client');
    if(t.ket)sub.push(esc(t.ket));
    rinci=topLabel+'<div class="mut">'+(sub.join(' · ')||'—')+'</div>';
  }else{
    rinci=esc(t.kat||'Pengeluaran')+'<div class="mut">'+(mNama||'tanpa mitra')+(t.ket?' · '+esc(t.ket):'')+'</div>';
  }
  var plus=t.jenis==='PEMASUKAN';
  var pencatat=ANGGOTA[t.ang]?esc(ANGGOTA[t.ang].nama):esc(t.ang||'—');
  return '<tr><td>'+t.id+'</td><td>'+tgl(t.tgl)+'<div class="mut">dicatat '+pencatat+'</div></td><td>'+pill(t.jenis)+'</td><td>'+rinci+'</td><td>'+(t.p||'<span class="mut">umum</span>')+'</td><td class="num '+(plus?'plus':'minus')+'">'+(plus?'+':'−')+rp(t.nom).replace('−','')+'<div class="mut">'+esc(t.metode||'')+'</div></td></tr>';
}

function drawChart(){
  var months=bulanTerakhir(6);
  var data=months.map(function(m){
    var t=KAS.filter(function(x){return x.tgl.slice(0,7)===m;});
    return {m:m,in:t.filter(function(x){return x.jenis==='PEMASUKAN';}).reduce(function(a,x){return a+x.nom;},0),
            out:t.filter(function(x){return x.jenis==='PENGELUARAN';}).reduce(function(a,x){return a+x.nom;},0)};
  });
  var peak=Math.max.apply(null,data.map(function(d){return Math.max(d.in,d.out);}));
  var stepV=peak>8e6?4e6:2e6, top=Math.max(6e6,Math.ceil(peak/stepV)*stepV), ticks=[];
  for(var tv=0;tv<=top;tv+=stepV)ticks.push(tv);
  var W=360,H=210,L=52,B=28,T=10,ih=H-B-T,cw=(W-L-8)/6,bw=cw*0.3;
  var y=function(v){return T+ih-(v/top)*ih;};
  var s='<svg viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="Pemasukan dan pengeluaran 6 bulan terakhir">';
  ticks.forEach(function(v){s+='<line x1="'+L+'" x2="'+(W-4)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#E0E7E1"/><text x="'+(L-6)+'" y="'+(y(v)+4)+'" font-size="10" text-anchor="end" fill="#5A6A61">'+(v/1e6)+' jt</text>';});
  data.forEach(function(d,i){
    var x0=L+i*cw+cw*0.18;
    s+='<rect x="'+x0+'" y="'+y(d.in)+'" width="'+bw+'" height="'+(T+ih-y(d.in))+'" fill="#1F8A5B" rx="2"><title>Pemasukan '+rp(d.in)+'</title></rect>';
    s+='<rect x="'+(x0+bw+2)+'" y="'+y(d.out)+'" width="'+bw+'" height="'+(T+ih-y(d.out))+'" fill="#D9822B" rx="2"><title>Pengeluaran '+rp(d.out)+'</title></rect>';
    s+='<text x="'+(L+i*cw+cw/2)+'" y="'+(H-8)+'" font-size="11" text-anchor="middle" fill="#5A6A61">'+BULAN[Number(d.m.slice(5))-1]+'</text>';
  });
  $('chart').innerHTML=s+'</svg>';
}

// ===================== 7. PROYEK & RIWAYAT_PROYEK =====================
function itemRingkas(pid){
  const its=ITEM.filter(i=>i.p===pid).map(i=>esc(KOM[i.k])+' ('+i.grade+')');
  return its.length+' item: '+its.slice(0,2).join(', ')+(its.length>2?' +'+(its.length-2):'');
}

function renderProyek(){
  const sm=seeMargin(), mg=isMgr();
  const cnt=s=>s==='Semua'?PROYEK.length:PROYEK.filter(p=>p.status===s).length;
  const list=PROYEK.filter(p=>F.proyek==='Semua'||p.status===F.proyek);
  $('view-proyek').innerHTML=`
  <div class="vhead"><div><h2>Proyek</h2><p>Pipeline pengadaan klien, item komoditas (per grade &amp; QC), dan jejak audit perubahan.</p></div>
    ${mg?'<button class="btn pri" onclick="formProyekBaru()">+ Proyek Baru</button>':''}</div>
  <section class="card">
    <div class="filters">${['Semua'].concat(STATUS_ALL).map(s=>`<button class="fbtn${F.proyek===s?' on':''}" onclick="setF('proyek','${s}')">${s} · ${cnt(s)}</button>`).join('')}</div>
    <div class="tw"><table>
      <tr><th>ID</th><th>Proyek</th><th>Item</th><th>PIC</th><th>Tgl dibuat</th><th>Tgl MoU</th><th>Status</th>${sm?'<th class="num">Margin rencana</th>':''}<th></th></tr>
      ${list.length?list.map(p=>{
        const m=marginProyek(p.id);
        const mCell=sm?(m===null?'<td class="num mut">—</td>':`<td class="num${m<0?' minus':''}">${rp(m)}</td>`):'';
        return `<tr class="click" onclick="detailProyek('${p.id}')"><td>${p.id}</td><td><b>${esc(p.nama)}</b><div class="mut">${esc(MITRA[p.m].nama)}</div></td><td>${itemRingkas(p.id)}</td><td>${esc(ANGGOTA[p.pic].nama)}</td><td>${tgl(p.tanggal_dibuat)}</td><td>${p.tanggal_mou?tgl(p.tanggal_mou):'<span class="mut">—</span>'}</td><td>${pill(p.status)}</td>${mCell}<td class="act"><button class="btn sm" onclick="event.stopPropagation();detailProyek('${p.id}')">${mg?'Detail / Kelola':'Detail'}</button></td></tr>`;
      }).join(''):`<tr><td colspan="${sm?9:8}" class="mut">Tidak ada proyek dengan status ini.</td></tr>`}
    </table></div>
  </section>`;
}

function detailProyek(id){
  const p=getP(id); if(!p)return;
  const sm=seeMargin(), mg=isMgr(), canKas=hak('kas');
  const items=ITEM.filter(i=>i.p===id).sort((a,b)=>a.no-b.no);
  const minus=items.filter(i=>{const mk=marginKg(i);return mk!==null&&mk<0;});
  const sam=SAMPEL.filter(s=>s.p===id);
  const kas=KAS.filter(t=>t.p===id).sort(byTglDesc);
  const riw=RIWAYAT_PROYEK.filter(r=>r.p===id).slice().sort(byRiwDesc);
  const trans=TRANSISI[p.status]||[];
  const mTot=marginProyek(id);

  let st='';
  if(mg){
    st=`<div class="sec"><div class="hd"><h4>Status &amp; Pengelolaan Proyek</h4><button class="btn sm" onclick="formRevisiHeader('${id}')">Revisi Header Proyek</button></div>${trans.length
      ?`<div class="row"><span class="hint">Dari ${pill(p.status)} ke:</span>${trans.map(s=>`<button class="btn sm${LUAR.indexOf(s)>=0?' dan':''}" onclick="ubahStatus('${id}','${s}')">→ ${s}</button>`).join('')}</div>`
      :'<div class="msg ok">Proyek berstatus <b>Deal</b> (final). Revisi header maupun item proyek tetap diizinkan dengan menyertakan alasan perubahan yang otomatis dicatat di Riwayat Perubahan Proyek.</div>'}</div>`;
  }

  const itTable=`<div class="tw"><table>
    <tr><th>No</th><th>Komoditas</th><th>Grade</th><th class="num">Qty kg</th><th>Status QC</th><th class="num">Harga beli</th><th class="num">Ongkir</th><th class="num">Harga jual</th>${sm?'<th class="num">Margin/kg</th><th class="num">Total margin</th>':''}</tr>
    ${items.map(i=>{
      const mk=marginKg(i);
      return `<tr>
        <td><code>#${i.no}</code></td><td><b>${esc(KOM[i.k])}</b></td><td>${i.grade}</td><td class="num">${num(i.qty)}</td>
        <td>${qcPill(statusQC(i))}</td>
        <td class="num">${isValNum(i.beli)?rp(i.beli):'<span class="mut">—</span>'}</td>
        <td class="num">${isValNum(i.ongkir)?rp(i.ongkir):'<span class="mut">—</span>'}</td>
        <td class="num">${isValNum(i.jual)?rp(i.jual):'<span class="mut">—</span>'}</td>
        ${sm?`<td class="num${mk!==null&&mk<0?' minus':''}">${mk!==null?rp(mk):'<span class="mut">—</span>'}</td><td class="num${mk!==null&&mk<0?' minus':''}">${mk!==null?rp(mk*i.qty):'<span class="mut">—</span>'}</td>`:''}
      </tr>`;
    }).join('')}
    ${sm?`<tr class="tot"><td colspan="9">Total margin rencana</td><td class="num${mTot!==null&&mTot<0?' minus':''}">${mTot!==null?rp(mTot):'—'}</td></tr>`:''}
  </table></div>`;

  const samTable=sam.length?`<div class="tw"><table>
    <tr><th>ID</th><th>Item</th><th>Produk diuji</th><th>Masuk</th><th>Keluar</th><th>Hasil</th><th>Alasan / catatan</th></tr>
    ${sam.map(s=>{
      const it=sampelItem(s);
      return `<tr><td>${s.id}</td><td><code>#${s.no}</code><div class="mut">${it?esc(KOM[it.k])+' · '+it.grade:''}</div></td><td>${esc(produkLabel(s))}</td><td>${tgl(s.masuk)}</td><td>${s.hasil==='Menunggu'?'<span class="mut">menunggu '+Math.max(0,hari(s.masuk))+' hari</span>':tgl(s.keluar)}</td><td>${pill(s.hasil)}</td><td>${s.alasan?esc(s.alasan):'<span class="mut">—</span>'}</td></tr>`;
    }).join('')}
  </table></div>`:'<p class="mut">Belum ada sampel untuk proyek ini.</p>';

  const riwTable=riw.length?`<div class="tw"><table>
    <tr><th>ID</th><th>Waktu</th><th>Oleh</th><th>Jenis</th><th>Status</th><th>Detail</th><th>Alasan</th></tr>
    ${riw.map(r=>`<tr>
      <td><code>${r.id}</code></td>
      <td style="white-space:nowrap">${esc(r.waktu)}</td>
      <td>${esc(ANGGOTA[r.ang]?ANGGOTA[r.ang].nama:r.ang)}</td>
      <td>${riwPill(r.jenis)}</td>
      <td>${r.status_lama?esc(r.status_lama)+' → ':''}<b>${esc(r.status_baru||'—')}</b></td>
      <td>${esc(r.detail||'—')}</td>
      <td>${r.alasan?esc(r.alasan):'<span class="mut">—</span>'}</td>
    </tr>`).join('')}
  </table></div>`:'<p class="mut">Belum ada catatan riwayat perubahan untuk proyek ini.</p>';

  const kasSec=canKas?`<div class="sec"><h4>Transaksi Kas Terkait</h4>${
    kas.length?`<div class="tw"><table><tr><th>ID</th><th>Tanggal</th><th>Jenis</th><th>Rincian</th><th>Proyek</th><th class="num">Nominal</th></tr>${kas.map(kasRow).join('')}</table></div>`:'<p class="mut">Belum ada transaksi kas untuk proyek ini.</p>'
  }</div>`:'';

  openModal(mHead(`${p.id} · ${esc(p.nama)}`)+`<div class="mb">
    <div class="kv">
      <div><span>Klien</span>${esc(MITRA[p.m].nama)}</div>
      <div><span>PIC</span>${esc(ANGGOTA[p.pic].nama)} (${ANGGOTA[p.pic].jabatan})</div>
      <div><span>Tanggal dibuat</span>${tgl(p.tanggal_dibuat)}</div>
      <div><span>Tanggal MoU</span>${p.tanggal_mou?tgl(p.tanggal_mou):'<span class="mut">Belum MoU</span>'}</div>
      <div><span>Status</span>${pill(p.status)}</div>
    </div>
    ${st}
    <div class="sec"><div class="hd"><h4>Item Proyek</h4>${mg?`<button class="btn sm" onclick="formItems('${id}')">Ubah / Tambah Item</button>`:''}</div>
      ${sm&&minus.length?`<div class="msg w" style="margin-bottom:8px">Margin minus: ${minus.map(i=>esc(KOM[i.k])+' Grade '+i.grade+' ('+rp(marginKg(i))+'/kg)').join(', ')}.</div>`:''}
      ${itTable}</div>
    <div class="sec"><h4>Riwayat Sampel QC</h4>${samTable}</div>
    <div class="sec"><h4>Riwayat Perubahan Proyek</h4>${riwTable}</div>
    ${kasSec}
  </div><div class="mf"><button class="btn" onclick="closeModal()">Tutup</button></div>`,true);
}

// ---------- Revisi Header Proyek (termasuk proyek Deal dengan alasan wajib) ----------
function formRevisiHeader(id){
  if(!isMgr())return;
  const p=getP(id); if(!p)return;
  const isDeal=p.status==='Deal';
  openModal(mHead(`${id} · Revisi Header Proyek`)+`<div class="mb">
    ${isDeal?'<div class="msg i">Proyek berstatus <b>Deal</b>. Tanggal MoU dan alasan perubahan wajib diisi untuk jejak audit.</div>':''}
    <div class="fg">
      <div class="fld"><label>Nama proyek</label><input id="hNama" value="${esc(p.nama)}"></div>
      <div class="fld"><label>PIC</label><select id="hPic">${Object.keys(ANGGOTA).filter(a=>ANGGOTA[a].status==='Aktif'||a===p.pic).map(a=>`<option value="${a}"${a===p.pic?' selected':''}>${esc(ANGGOTA[a].nama)} — ${ANGGOTA[a].jabatan}</option>`).join('')}</select></div>
      <div class="fld"><label>Tanggal dibuat</label><input type="date" id="hDibuat" value="${esc(p.tanggal_dibuat)}"></div>
      <div class="fld"><label>Tanggal MoU ${isDeal?'(wajib)':'(diisi saat Deal)'}</label><input type="date" id="hMou" value="${esc(p.tanggal_mou)}" min="${esc(p.tanggal_dibuat)}"${isDeal?'':' disabled'}></div>
    </div>
    <div class="fld"><label>Alasan perubahan ${isDeal?'(wajib)':'(opsional)'}</label><textarea id="hAlasan" rows="2" placeholder="Contoh: Penyesuaian PIC proyek atau koreksi tanggal penandatanganan MoU"></textarea></div>
    <div id="ferr"></div></div>
    <div class="mf"><button class="btn" onclick="detailProyek('${id}')">Batal</button><button class="btn pri" onclick="simpanRevisiHeader('${id}')">Simpan revisi</button></div>`);
}
function simpanRevisiHeader(id){
  if(!isMgr())return;
  const p=getP(id); if(!p)return;
  const isDeal=p.status==='Deal';
  const nama=$('hNama').value.trim(), pic=$('hPic').value, dibuat=$('hDibuat').value, mou=isDeal?$('hMou').value:p.tanggal_mou, alasan=$('hAlasan').value.trim();
  if(!nama)return err('Nama proyek wajib diisi.');
  if(!dibuat)return err('Tanggal dibuat wajib diisi.');
  const earliestSam=SAMPEL.filter(s=>s.p===id).map(s=>s.masuk).sort()[0];
  if(earliestSam&&dibuat>earliestSam)return err(`Tanggal dibuat tidak boleh sesudah tanggal masuk sampel pertama (${tgl(earliestSam)}).`);
  if(isDeal){
    if(!mou)return err('Tanggal MoU wajib diisi untuk proyek berstatus Deal.');
    if(mou<dibuat)return err(`Tanggal MoU (${tgl(mou)}) tidak boleh sebelum tanggal dibuat (${tgl(dibuat)}).`);
    if(!alasan)return err('Alasan perubahan wajib diisi untuk revisi proyek berstatus Deal.');
  }
  if(p.nama===nama&&p.pic===pic&&p.tanggal_dibuat===dibuat&&p.tanggal_mou===mou)return err('Tidak ada perubahan pada header proyek.');
  kirim('proyek_revisi.php',{id:id,nama:nama,pic:pic,tanggal_dibuat:dibuat,tanggal_mou:mou||'',alasan:alasan},
    j=>{afterChange(j.pesan);detailProyek(id);});
}

// ---------- Transisi Status Proyek ----------
function ubahStatus(id,to){
  const p=getP(id), from=p.status;
  if(!isMgr()||!TRANSISI[from]||TRANSISI[from].indexOf(to)<0){toast('Perpindahan status ini tidak diizinkan.');return;}
  const back=`<button class="btn" onclick="detailProyek('${id}')">Kembali</button>`;

  // Belum Deal boleh dibuka lagi ke Approach / Menerima Tawaran / Kirim Sampel
  if(from==='Belum Deal'){
    openModal(mHead(`${id} · Buka Ulang Proyek (Belum Deal → ${esc(to)})`)+`<div class="mb">
      <div class="msg i">Proyek dibuka lagi dari <b>Belum Deal</b> ke <b>${esc(to)}</b>. Perubahan ini dicatat di Riwayat Proyek.</div>
      <div class="fld"><label>Alasan buka ulang proyek (wajib)</label><textarea id="fAlasanBuka" rows="2" placeholder="Contoh: Klien kembali mengajukan kebutuhan suplai untuk periode baru"></textarea></div>
      <div id="ferr"></div></div>
      <div class="mf">${back}<button class="btn pri" onclick="simpanBukaUlang('${id}','${to}')">Buka ulang proyek</button></div>`);
    return;
  }

  // Belum Deal bisa dari tahap mana pun sebelum Deal (termasuk Menunggu Hasil QC)
  if(to==='Belum Deal'){
    openModal(mHead(`${id} · Ubah Status ke Belum Deal`)+`<div class="mb">
      <p style="margin:0">Ubah status <b>${esc(p.nama)}</b> dari ${pill(from)} menjadi ${pill(to)}?</p>
      <div class="fld"><label>Alasan belum deal (opsional)</label><textarea id="fAlasanBD" rows="2" placeholder="Contoh: Harga belum sesuai target klien / ditunda"></textarea></div>
      <div id="ferr"></div></div>
      <div class="mf">${back}<button class="btn pri" onclick="simpanBelumDeal('${id}')">Simpan &amp; ubah status</button></div>`);
    return;
  }

  if(from==='Kirim Sampel'&&to==='Menunggu Hasil QC'){
    const items=ITEM.filter(i=>i.p===id).sort((a,b)=>a.no-b.no);
    const adaTunggu=SAMPEL.some(s=>s.p===id&&s.hasil==='Menunggu');
    const semuaLolos=items.length>0&&items.every(it=>sampelOfItem(id,it.no).some(s=>s.hasil==='Lolos'));
    const bisaLewati=adaTunggu||semuaLolos;
    const opsi=items.map(it=>{const a=alasanTakBisaSampel(id,it.no);return `<option value="${it.no}"${a?' disabled':''}>${esc(itemLabel(it))}${a?' — '+a:''}</option>`;}).join('');
    openModal(mHead(`${id} · Kirim Sampel → Menunggu Hasil QC`)+`<div class="mb">
      <p class="hint" style="margin:0">Pilih item proyek terlebih dahulu. Katalog produk supplier difilter ketat hanya menampilkan penawaran dengan <b>komoditas &amp; grade identik</b>. Item yang sudah lolos QC atau masih punya sampel menunggu tidak bisa dikirimi sampel baru.</p>
      <div class="fg">
        <div class="fld"><label>Item proyek</label><select id="fItem" onchange="syncKirimProduk('${id}')"><option value="">— pilih item proyek —</option>${bisaLewati?`<option value="__lewati">Tanpa sampel baru (${adaTunggu?'sudah ada sampel menunggu':'semua item sudah lolos QC'})</option>`:''}${opsi}</select></div>
        <div class="fld"><label>Produk supplier (komoditas &amp; grade cocok)</label><select id="fProduk" disabled><option value="">— pilih item proyek dulu —</option></select></div>
        <div class="fld"><label>Tanggal masuk sampel</label><input type="date" id="fMasuk" min="${p.tanggal_dibuat}" value="${REFS<p.tanggal_dibuat?p.tanggal_dibuat:REFS}"></div>
      </div>
      <div id="kirimProdInfo"></div>
      <div id="ferr"></div></div>
      <div class="mf">${back}<button class="btn pri" onclick="simpanKirimSampel('${id}')">Simpan &amp; ubah status</button></div>`);
    return;
  }

  if(from==='Menunggu Hasil QC'){
    const pend=SAMPEL.filter(s=>s.p===id&&s.hasil==='Menunggu');
    const isDeal=to==='Deal';
    const pendHtml=pend.length?`<div class="sec"><h4>Sampel berstatus Menunggu di proyek ini</h4>
      <p class="hint" style="margin:0 0 8px">${isDeal?'Centang sampel yang sekaligus ingin ditandai <b>Lolos</b>. Proyek baru bisa Deal kalau <b>semua item</b> sudah lolos QC dan harganya lengkap.':'Centang <b>hanya</b> sampel yang terbukti <b>Tidak Lolos</b> agar sampel item lain tidak tertimpa secara massal.'}</p>
      <div style="display:grid;gap:6px">${pend.map(s=>{
        return `<label class="chk"><input type="checkbox" class="chkSam" value="${s.id}"${isDeal?' checked':''}> <span><b>${s.id}</b> · <code>#${s.no}</code> ${esc(KOM[s.k])} Grade ${s.g} (${esc(MITRA[s.s].nama)}, masuk ${tgl(s.masuk)})</span></label>`;
      }).join('')}</div></div>`:'<div class="msg i">Tidak ada sampel berstatus Menunggu di proyek ini.</div>';

    openModal(mHead(`${id} · Menunggu Hasil QC → ${to}`)+`<div class="mb">
      ${isDeal?`<div class="fg">
        <div class="fld"><label>Tanggal MoU (wajib, &ge; ${tgl(p.tanggal_dibuat)})</label><input type="date" id="fMou" min="${p.tanggal_dibuat}" value="${REFS<p.tanggal_dibuat?p.tanggal_dibuat:REFS}"></div>
        ${pend.length?`<div class="fld"><label>Tanggal keluar QC (untuk sampel dicentang)</label><input type="date" id="fKeluar" value="${REFS}"></div>`:''}
      </div>
      <div class="fld"><label>Catatan transisi ke Deal (opsional)</label><textarea id="fAlasan" rows="2" placeholder="Contoh: Penandatanganan MoU disepakati bersama klien"></textarea></div>`
      :`<div class="fg">
        ${pend.length?`<div class="fld"><label>Tanggal keluar QC (jika ada sampel dicentang)</label><input type="date" id="fKeluar" value="${REFS}"></div>`:''}
      </div>
      <div class="fld"><label>Alasan gagal QC / perubahan status (wajib)</label><textarea id="fAlasan" rows="2" placeholder="Contoh: kadar air tinggi, ukuran tidak seragam"></textarea></div>`}
      ${pendHtml}
      <div id="ferr"></div></div>
      <div class="mf">${back}<button class="btn pri" onclick="simpanHasilProyek('${id}','${to}')">Simpan &amp; ubah status</button></div>`);
    return;
  }

  confirmModal(`${id} · Ubah status`,`Ubah status <b>${esc(p.nama)}</b> dari ${pill(from)} menjadi ${pill(to)}?`,
    ()=>kirim('proyek_status.php',{id:id,ke:to},j=>{afterChange(j.pesan);detailProyek(id);}),`detailProyek('${id}')`);
}

function simpanBukaUlang(id,to){
  const p=getP(id), alasan=$('fAlasanBuka').value.trim();
  if(p.status!=='Belum Deal'||TRANSISI['Belum Deal'].indexOf(to)<0)return err('Tujuan status tidak valid.');
  if(!alasan)return err('Alasan buka ulang proyek wajib diisi.');
  kirim('proyek_status.php',{id:id,ke:to,alasan:alasan},j=>{afterChange(j.pesan);detailProyek(id);});
}

function simpanBelumDeal(id){
  const p=getP(id), from=p.status, alasan=$('fAlasanBD').value.trim();
  if(TRANSISI[from].indexOf('Belum Deal')<0)return err('Perpindahan status ini tidak diizinkan.');
  kirim('proyek_status.php',{id:id,ke:'Belum Deal',alasan:alasan},j=>{afterChange(j.pesan);detailProyek(id);});
}

function syncKirimProduk(pid){
  const no=$('fItem').value, sel=$('fProduk'), info=$('kirimProdInfo');
  if(!no||no==='__lewati'){
    sel.disabled=true;
    sel.innerHTML=`<option value="">${no?'— tidak perlu produk —':'— pilih item proyek dulu —'}</option>`;
    info.innerHTML=no?'<div class="hint">Status langsung diubah ke Menunggu Hasil QC tanpa mencatat sampel baru.</div>':'';
    return;
  }
  const it=getItem(pid,no);
  const cocok=PRODUK.filter(x=>x.k===it.k&&x.g===it.grade);
  if(!cocok.length){
    sel.disabled=true;
    sel.innerHTML='<option value="">— tidak ada penawaran cocok —</option>';
    info.innerHTML=`<div class="msg i">Belum ada supplier di katalog yang menawarkan <b>${esc(KOM[it.k])} Grade ${it.grade}</b>. Tambahkan penawaran terlebih dahulu di halaman Supplier atau Komoditas.</div>`;
    return;
  }
  sel.disabled=false;
  sel.innerHTML='<option value="">— pilih produk supplier —</option>'+cocok.map(x=>`<option value="${esc(pk(x))}">${esc(produkLabel(x))} · ${rp(x.harga)}/kg</option>`).join('');
  info.innerHTML=`<div class="hint">Menampilkan ${cocok.length} penawaran katalog untuk <b>${esc(KOM[it.k])} Grade ${it.grade}</b>.</div>`;
}

function simpanKirimSampel(id){
  const p=getP(id), no=$('fItem').value;
  if(!no)return err('Pilih item proyek terlebih dahulu.');
  if(no==='__lewati'){
    kirim('proyek_status.php',{id:id,ke:'Menunggu Hasil QC',tanpa_sampel:true},j=>{afterChange(j.pesan);detailProyek(id);});
    return;
  }
  const pkey=$('fProduk').value, masuk=$('fMasuk').value;
  const it=getItem(id,no);
  if(!it)return err('Item proyek tidak valid.');
  const tak=alasanTakBisaSampel(id,it.no);
  if(tak)return err(`Item #${it.no} ${tak}, jadi tidak bisa dikirimi sampel baru.`);
  if(!pkey)return err('Pilih produk supplier yang sesuai komoditas & grade item.');
  if(!masuk)return err('Tanggal masuk sampel wajib diisi.');
  if(masuk<p.tanggal_dibuat)return err('Tanggal masuk sampel tidak boleh sebelum tanggal dibuat proyek ('+tgl(p.tanggal_dibuat)+').');
  const x=getProduk(pkey);
  if(!x||x.k!==it.k||x.g!==it.grade)return err('Komoditas & grade produk supplier harus persis sama dengan item proyek.');
  kirim('proyek_status.php',{id:id,ke:'Menunggu Hasil QC',no_item:it.no,produk:{s:x.s,k:x.k,g:x.g},tanggal_masuk:masuk},
    j=>{afterChange(j.pesan);detailProyek(id);});
}

function simpanHasilProyek(id,to){
  const p=getP(id), isDeal=to==='Deal', alasan=$('fAlasan').value.trim();
  const checkedIds=Array.from(document.querySelectorAll('.chkSam:checked')).map(el=>el.value);
  const chosen=SAMPEL.filter(s=>checkedIds.includes(s.id)&&s.p===id&&s.hasil==='Menunggu');
  let mou='';
  if(isDeal){
    mou=$('fMou').value;
    if(!mou)return err('Tanggal MoU wajib diisi saat proyek berstatus Deal.');
    if(mou<p.tanggal_dibuat)return err(`Tanggal MoU tidak boleh sebelum tanggal dibuat proyek (${tgl(p.tanggal_dibuat)}).`);
    // aturan database: semua item wajib sudah lolos QC & harga lengkap
    const items=ITEM.filter(i=>i.p===id).sort((a,b)=>a.no-b.no);
    const belum=items.filter(it=>!sampelOfItem(id,it.no).some(s=>s.hasil==='Lolos')&&!chosen.some(s=>s.no===it.no));
    if(belum.length)return err(`Belum bisa Deal: item ${belum.map(i=>'#'+i.no+' '+esc(KOM[i.k])+' Grade '+i.grade).join(', ')} belum lolos QC. Centang sampelnya kalau sudah lolos, atau kirim sampel dulu.`);
    const tanpaHarga=items.filter(i=>!hasHarga(i));
    if(tanpaHarga.length)return err(`Belum bisa Deal: harga beli, ongkir, dan harga jual item ${tanpaHarga.map(i=>'#'+i.no).join(', ')} belum lengkap. Lengkapi lewat "Ubah / Tambah Item".`);
  }else{
    if(!alasan)return err('Alasan gagal QC / perubahan status wajib diisi.');
  }
  let keluar='';
  if(chosen.length){
    keluar=$('fKeluar')?$('fKeluar').value:'';
    if(!keluar)return err('Tanggal keluar QC wajib diisi untuk sampel yang dicentang.');
    const telat=chosen.find(s=>keluar<s.masuk);
    if(telat)return err(`Tanggal keluar tidak boleh sebelum tanggal masuk sampel ${telat.id} (${tgl(telat.masuk)}).`);
  }
  kirim('proyek_status.php',{id:id,ke:to,tanggal_mou:mou,sampel:chosen.map(s=>s.id),tanggal_keluar:keluar,alasan:alasan},
    j=>{afterChange(j.pesan);detailProyek(id);});
}

// ---------- Editor Item Proyek (weak entity: PK = id_proyek + no_item permanen, grade A/B/C) ----------
let DRAFT=[], DRAFT_OK=false, DRAFT_PID='';
const emptyRow=()=>({no:null,src:'',k:'',grade:'A',qty:'',beli:'',ongkir:'',jual:''});

function itemEditor(){
  return `<div class="tw"><table id="itT"></table></div>
  <div class="row" style="margin-top:8px">
    <button class="btn sm" type="button" onclick="addRow()">+ Tambah item</button>
    <span class="hint">Harga beli, ongkir &amp; jual boleh dikosongkan sebelum Deal, tapi wajib lengkap saat Deal. Item yang sudah memiliki sampel QC terkunci komoditas, grade, dan penghapusannya; no_item tidak diurutkan ulang.</span>
  </div>
  <div id="itWarn" style="display:grid;gap:8px;margin-top:8px"></div>`;
}

function drawItems(){
  const inp=(i,f,r,min,ph)=>`<input type="number" min="${min}" step="any" value="${esc(r[f]==null?'':r[f])}" placeholder="${ph||''}" oninput="setRow(${i},'${f}',this.value)">`;
  $('itT').innerHTML=`<tr><th>No</th><th>Produk katalog</th><th>Komoditas</th><th>Grade</th><th class="num">Qty kg</th><th class="num">Beli/kg</th><th class="num">Ongkir/kg</th><th class="num">Jual/kg</th><th class="num">Margin/kg</th><th></th></tr>`+DRAFT.map((r,i)=>{
    const locked=Boolean(DRAFT_PID&&r.no!==null&&itemHasSampel(DRAFT_PID,r.no));
    const delDis=DRAFT.length<2||locked;
    const delTitle=locked?'Item sudah memiliki riwayat sampel QC dan tidak dapat dihapus':(DRAFT.length<2?'Item terakhir tidak bisa dihapus':'Hapus item');
    return `<tr class="it">
      <td><code>${r.no!==null?'#'+r.no:'Baru'}</code>${locked?'<div class="mut">ada QC</div>':''}</td>
      <td><select onchange="pickProduk(${i},this.value)"${locked?' disabled title="Komoditas & grade terkunci karena sudah memiliki sampel QC"':''}>
        <option value="">— isi cepat —</option>
        ${PRODUK.map(x=>{const key=pk(x);return `<option value="${esc(key)}"${r.src===key?' selected':''}>${esc(produkLabel(x))} · ${rp(x.harga)}</option>`;}).join('')}
      </select></td>
      <td><select onchange="setRow(${i},'k',this.value)"${locked?' disabled title="Terkunci karena sudah memiliki sampel QC"':''}>
        <option value="">— pilih —</option>
        ${Object.keys(KOM).map(k=>`<option value="${k}"${r.k===k?' selected':''}>${esc(KOM[k])}</option>`).join('')}
      </select></td>
      <td><select class="gr" onchange="setRow(${i},'grade',this.value)"${locked?' disabled title="Terkunci karena sudah memiliki sampel QC"':''}>
        ${GRADES.map(g=>`<option value="${g}"${r.grade===g?' selected':''}>${g}</option>`).join('')}
      </select></td>
      <td>${inp(i,'qty',r,1,'kg')}</td>
      <td>${inp(i,'beli',r,1,'opsional')}</td>
      <td>${inp(i,'ongkir',r,0,'opsional')}</td>
      <td>${inp(i,'jual',r,1,'opsional')}</td>
      <td class="num" id="mg${i}"></td>
      <td><button class="btn sm dan" type="button" onclick="delRow(${i})"${delDis?` disabled title="${esc(delTitle)}"`:''}>Hapus</button></td>
    </tr>`;
  }).join('');
  DRAFT.forEach((r,i)=>updMg(i));
  updWarn();
}

function rowFilled(r){return isValNum(r.beli)&&isValNum(r.ongkir)&&isValNum(r.jual);}
function rowMg(r){return rowFilled(r)?(Number(r.jual)-Number(r.beli)-Number(r.ongkir)):null;}
function updMg(i){
  const r=DRAFT[i], el=$('mg'+i); if(!el)return;
  const m=rowMg(r);
  if(m===null){el.className='num';el.innerHTML='<span class="mut">—</span>';return;}
  el.className='num '+(m<0?'minus':'plus');
  el.textContent=rp(m);
}
function updWarn(){
  const bad=DRAFT.filter(r=>{const m=rowMg(r);return m!==null&&m<0;});
  if(!bad.length){DRAFT_OK=false;$('itWarn').innerHTML='';return;}
  $('itWarn').innerHTML=`<div class="msg w">Margin minus pada: ${bad.map(r=>`${esc(KOM[r.k]||'item tanpa komoditas')} Grade ${r.grade} (${rp(rowMg(r))}/kg)`).join(', ')}. Cek harga jual atau cari supplier lain.</div>
  <label class="chk"><input type="checkbox" id="okMinus"${DRAFT_OK?' checked':''} onchange="DRAFT_OK=this.checked"> Saya sudah cek, tetap simpan walau ada margin minus</label>`;
}
function setRow(i,f,v){
  const r=DRAFT[i];
  if((f==='k'||f==='grade')&&DRAFT_PID&&r.no!==null&&itemHasSampel(DRAFT_PID,r.no)){toast('Komoditas & grade item yang sudah diuji QC tidak boleh diubah.');drawItems();return;}
  r[f]=v;
  if(f==='k'||f==='grade'){
    r.src='';
    drawItems();
    return;
  }
  updMg(i);
  updWarn();
}
function pickProduk(i,pkey){
  const r=DRAFT[i];
  if(DRAFT_PID&&r.no!==null&&itemHasSampel(DRAFT_PID,r.no)){toast('Komoditas & grade item yang sudah diuji QC tidak boleh diubah.');drawItems();return;}
  const x=getProduk(pkey);
  r.src=pkey;
  if(x){r.k=x.k;r.grade=x.g;r.beli=x.harga;}
  drawItems();
}
function addRow(){DRAFT.push(emptyRow());drawItems();}
function delRow(i){
  if(DRAFT.length<2){toast('Item terakhir tidak bisa dihapus.');return;}
  if(DRAFT_PID&&DRAFT[i].no!==null&&itemHasSampel(DRAFT_PID,DRAFT[i].no)){toast('Item yang sudah memiliki riwayat sampel QC tidak dapat dihapus.');return;}
  DRAFT.splice(i,1);drawItems();
}

function validateDraft(){
  if(!DRAFT.length)return 'Minimal harus ada 1 item komoditas.';
  const seen={};
  for(let n=0;n<DRAFT.length;n++){
    const r=DRAFT[n], no='Item '+(r.no!==null?'#'+r.no:(n+1))+': ';
    if(!r.k)return no+'pilih komoditas.';
    if(GRADES.indexOf(r.grade)<0)return no+'pilih grade global (A, B, atau C).';
    const key=r.k+'|'+r.grade;
    if(seen[key])return no+KOM[r.k]+' Grade '+r.grade+' sudah ada di item lain. Gabungkan qty-nya atau gunakan grade berbeda.';
    seen[key]=1;
    if(!(Number(r.qty)>0))return no+'qty harus lebih dari 0.';
    if(r.beli!==''&&r.beli!==null&&!(Number(r.beli)>0))return no+'harga beli harus lebih dari 0 (atau kosongkan).';
    if(r.ongkir!==''&&r.ongkir!==null&&(isNaN(Number(r.ongkir))||Number(r.ongkir)<0))return no+'ongkir tidak boleh negatif (boleh 0 atau kosongkan).';
    if(r.jual!==''&&r.jual!==null&&!(Number(r.jual)>0))return no+'harga jual harus lebih dari 0 (atau kosongkan).';
    if(DRAFT_PID&&r.no!==null&&itemHasSampel(DRAFT_PID,r.no)){
      const orig=getItem(DRAFT_PID,r.no);
      if(orig&&(orig.k!==r.k||orig.grade!==r.grade))return no+'komoditas dan grade item yang sudah dipakai di Sampel QC tidak boleh diubah.';
    }
  }
  const prDraft=DRAFT_PID?getP(DRAFT_PID):null;
  if(prDraft&&prDraft.status==='Deal'){
    const kosong=DRAFT.findIndex(r=>!rowFilled(r));
    if(kosong>=0)return 'Proyek sudah Deal: harga beli, ongkir, dan harga jual semua item wajib diisi (item '+(DRAFT[kosong].no!==null?'#'+DRAFT[kosong].no:'baru')+').';
  }
  if(DRAFT.some(r=>{const m=rowMg(r);return m!==null&&m<0;})&&!DRAFT_OK)return 'Ada item dengan margin minus. Centang "Saya sudah cek, tetap simpan walau ada margin minus" sebelum menyimpan.';
  return '';
}



function formItems(id){
  if(!isMgr())return;
  const p=getP(id); if(!p)return;
  const isDeal=p.status==='Deal';
  DRAFT_PID=id;
  DRAFT=ITEM.filter(i=>i.p===id).sort((a,b)=>a.no-b.no).map(i=>({
    no:i.no,src:'',k:i.k,grade:i.grade,qty:i.qty,
    beli:i.beli===null?'':i.beli,
    ongkir:i.ongkir===null?'':i.ongkir,
    jual:i.jual===null?'':i.jual
  }));
  DRAFT_OK=false;
  if(!DRAFT.length)DRAFT=[emptyRow()];
  openModal(mHead(`${id} · Ubah / Tambah Item Proyek`)+`<div class="mb">
    ${isDeal?'<div class="msg i">Proyek berstatus <b>Deal</b>. Revisi item tetap diizinkan, namun <b>alasan perubahan wajib diisi</b> dan akan dicatat di Riwayat Proyek.</div>':''}
    ${itemEditor()}
    <div class="fld"><label>Alasan perubahan item ${isDeal?'(wajib untuk proyek Deal)':'(opsional)'}</label><textarea id="fAlasanItem" rows="2" placeholder="Contoh: Penambahan grade B / penyesuaian harga beli supplier"></textarea></div>
    <div id="ferr"></div></div>
    <div class="mf"><button class="btn" onclick="detailProyek('${id}')">Batal</button><button class="btn pri" onclick="simpanItems('${id}')">Simpan item</button></div>`,true);
  drawItems();
}

function simpanItems(id){
  if(!isMgr())return;
  const p=getP(id); if(!p)return;
  const e=validateDraft(); if(e)return err(esc(e));
  const alasan=$('fAlasanItem')?$('fAlasanItem').value.trim():'';
  if(p.status==='Deal'&&!alasan)return err('Alasan perubahan wajib diisi untuk revisi item proyek berstatus Deal.');
  const keptNos=new Set(DRAFT.map(r=>r.no).filter(n=>n!==null));
  const blockedDel=ITEM.find(i=>i.p===id&&!keptNos.has(i.no)&&itemHasSampel(id,i.no));
  if(blockedDel)return err(`Item #${blockedDel.no} (${esc(KOM[blockedDel.k])}) sudah memiliki sampel QC dan tidak boleh dihapus.`);
  kirim('item_simpan.php',{id:id,items:DRAFT.map(r=>({no:r.no,k:r.k,grade:r.grade,qty:r.qty,beli:r.beli,ongkir:r.ongkir,jual:r.jual})),alasan:alasan,konfirmasi_minus:DRAFT_OK},
    j=>{afterChange(j.pesan);detailProyek(id);});
}

function formProyekBaru(){
  if(!isMgr())return;
  DRAFT_PID='';
  DRAFT=[emptyRow()];
  DRAFT_OK=false;
  const kl=Object.keys(MITRA).filter(k=>MITRA[k].isClient);
  openModal(mHead('Tambah Proyek Baru')+`<div class="mb">
    <div class="fg">
      <div class="fld"><label>Nama proyek</label><input id="fNama" placeholder="Contoh: Supply Sayur Hotel X"></div>
      <div class="fld"><label>Klien</label><select id="fKlien"><option value="">— pilih klien —</option>${kl.map(k=>`<option value="${k}">${k} · ${esc(MITRA[k].nama)}</option>`).join('')}</select></div>
      <div class="fld"><label>PIC</label><select id="fPic">${Object.keys(ANGGOTA).filter(a=>ANGGOTA[a].status==='Aktif').map(a=>`<option value="${a}"${a===CUR?' selected':''}>${esc(ANGGOTA[a].nama)} — ${ANGGOTA[a].jabatan}</option>`).join('')}</select></div>
      <div class="fld"><label>Tanggal dibuat</label><input type="date" id="fDibuat" value="${REFS}"></div>
      <div class="fld"><label>Status awal</label><input value="Approach" disabled></div>
    </div>
    <div class="sec"><h4>Item komoditas (minimal 1 · harga boleh diisi nanti)</h4>${itemEditor()}</div>
    <div id="ferr"></div></div>
    <div class="mf"><button class="btn" onclick="closeModal()">Batal</button><button class="btn pri" onclick="simpanProyekBaru()">Simpan proyek</button></div>`,true);
  drawItems();
}

function simpanProyekBaru(){
  if(!isMgr())return;
  const nama=$('fNama').value.trim(), m=$('fKlien').value, pic=$('fPic').value, dibuat=$('fDibuat').value;
  if(!nama)return err('Nama proyek wajib diisi.');
  if(!m)return err('Pilih klien.');
  if(!dibuat)return err('Tanggal dibuat wajib diisi.');
  const e=validateDraft(); if(e)return err(esc(e));
  kirim('proyek_tambah.php',{nama:nama,id_mitra:m,pic:pic,tanggal_dibuat:dibuat,items:DRAFT.map(r=>({no:r.no,k:r.k,grade:r.grade,qty:r.qty,beli:r.beli,ongkir:r.ongkir,jual:r.jual})),konfirmasi_minus:DRAFT_OK},
    j=>{afterChange(j.pesan);detailProyek(j.id);});
}

// ===================== 8. SAMPEL QC =====================
function renderSampel(){
  const tot=SAMPEL.length, tg=SAMPEL.filter(s=>s.hasil==='Menunggu'), lo=SAMPEL.filter(s=>s.hasil==='Lolos').length, tl=SAMPEL.filter(s=>s.hasil==='Tidak Lolos').length;
  const rasio=lo+tl?Math.round(lo/(lo+tl)*100):0;
  const list=SAMPEL.filter(s=>F.sampel==='Semua'||s.hasil===F.sampel);
  const coo=isCOO();
  const cnt=h=>h==='Semua'?tot:SAMPEL.filter(s=>s.hasil===h).length;
  const terlama=tg.length?Math.max(...tg.map(s=>Math.max(0,hari(s.masuk)))):0;
  const projSet=new Set(SAMPEL.map(s=>s.p).filter(Boolean));
  $('view-sampel').innerHTML=`
  <div class="vhead"><div><h2>Sampel QC</h2><p>Riwayat uji kualitas sampel per item proyek (histori permanen / append-only).</p></div>${coo?'<button class="btn pri" onclick="formSampelBaru()">+ Sampel QC Baru</button>':''}</div>
  <section class="kpis">
    <div class="kpi"><div class="l">Total sampel</div><div class="v">${tot}</div><div class="s">${projSet.size} proyek · ${new Set(SAMPEL.map(s=>s.p+'|'+s.no)).size} item proyek diuji</div></div>
    <div class="kpi"><div class="l">Menunggu hasil</div><div class="v">${tg.length}</div><div class="s">${tg.length?'Terlama '+terlama+' hari':'Tidak ada antrean'}</div></div>
    <div class="kpi"><div class="l">Rasio lolos QC</div><div class="v ${rasio>=50?'pos':'neg'}">${rasio}%</div><div class="s">${lo} lolos · ${tl} tidak lolos</div></div>
  </section>
  <section class="card">
    <div class="filters">${['Semua','Menunggu','Lolos','Tidak Lolos'].map(h=>`<button class="fbtn${F.sampel===h?' on':''}" onclick="setF('sampel','${h}')">${h} · ${cnt(h)}</button>`).join('')}</div>
    <div class="tw"><table>
      <tr><th>ID</th><th>Proyek &amp; Item</th><th>Klien</th><th>Supplier</th><th>Komoditas &amp; Grade</th><th>Tgl masuk</th><th>Tgl keluar / durasi</th><th>Hasil</th><th>Alasan / catatan</th>${coo?'<th></th>':''}</tr>
      ${list.length?list.map(s=>{
        const p=getP(s.p);
        const dur=s.hasil==='Menunggu'?`<span class="mut">Menunggu ${Math.max(0,hari(s.masuk))} hari</span>`:`${tgl(s.keluar)}<div class="mut">${Math.round((new Date(s.keluar+'T00:00:00')-new Date(s.masuk+'T00:00:00'))/864e5)} hari uji</div>`;
        return `<tr>
          <td>${s.id}</td>
          <td>${p?`<b>${p.id}</b> · ${esc(p.nama)}`:'—'}<div class="mut">Item <code>#${s.no}</code></div></td>
          <td>${p&&MITRA[p.m]?esc(MITRA[p.m].nama):'—'}</td>
          <td>${esc(MITRA[s.s]?MITRA[s.s].nama:s.s)}</td>
          <td>${esc(KOM[s.k])} <span class="badge">Grade ${s.g}</span></td>
          <td>${tgl(s.masuk)}</td>
          <td>${dur}</td>
          <td>${pill(s.hasil)}</td>
          <td>${s.alasan?esc(s.alasan):'<span class="mut">—</span>'}</td>
          ${coo?`<td class="act">${s.hasil==='Menunggu'?`<button class="btn sm pri" onclick="formHasilQC('${s.id}')">Update Hasil QC</button>`:'<span class="mut">Final</span>'}</td>`:''}
        </tr>`;
      }).join(''):`<tr><td colspan="${coo?10:9}" class="mut">Tidak ada sampel dengan hasil ini.</td></tr>`}
    </table></div>
  </section>`;
}

function formHasilQC(sid){
  if(!isCOO())return;
  const s=SAMPEL.find(x=>x.id===sid);
  if(!s||s.hasil!=='Menunggu'){toast('Hasil sampel sudah final dan tidak bisa diubah.');return;}
  const it=sampelItem(s), p=getP(s.p);
  openModal(mHead(`Update Hasil QC · ${s.id}`)+`<div class="mb">
    <div class="kv">
      <div><span>Produk</span>${esc(produkLabel(s))}</div>
      <div><span>Proyek / Item</span>${p?p.id:'—'} · <code>#${s.no}</code>${it?' '+esc(KOM[it.k]):''}</div>
      <div><span>Tanggal masuk</span>${tgl(s.masuk)}</div>
    </div>
    <div class="fg">
      <div class="fld"><label>Hasil</label><select id="fHasil" onchange="$('wrapAlasan').classList.toggle('hidden',this.value!=='Tidak Lolos')"><option>Lolos</option><option>Tidak Lolos</option></select></div>
      <div class="fld"><label>Tanggal keluar</label><input type="date" id="fKeluar" min="${s.masuk}" value="${REFS<s.masuk?s.masuk:REFS}"></div>
    </div>
    <div class="fld hidden" id="wrapAlasan"><label>Alasan tidak lolos (wajib)</label><textarea id="fAlasan" rows="2" placeholder="Contoh: kadar air tinggi"></textarea></div>
    <div id="ferr"></div></div>
    <div class="mf"><button class="btn" onclick="closeModal()">Batal</button><button class="btn pri" onclick="simpanHasilQC('${sid}')">Simpan hasil</button></div>`);
}

function simpanHasilQC(sid){
  if(!isCOO())return;
  const s=SAMPEL.find(x=>x.id===sid);
  if(!s||s.hasil!=='Menunggu')return err('Hasil sampel sudah final dan bersifat permanen.');
  const h=$('fHasil').value, keluar=$('fKeluar').value, alasan=$('fAlasan').value.trim();
  if(!keluar)return err('Tanggal keluar wajib diisi.');
  if(keluar<s.masuk)return err('Tanggal keluar tidak boleh sebelum tanggal masuk ('+tgl(s.masuk)+').');
  if(h==='Tidak Lolos'&&!alasan)return err('Alasan tidak lolos wajib diisi.');
  kirim('sampel_hasil.php',{id:sid,hasil:h,tanggal_keluar:keluar,alasan:h==='Tidak Lolos'?alasan:''},j=>{
    const it=sampelItem(SAMPEL.find(x=>x.id===sid)||s);
    closeModal();
    afterChange(`${j.pesan} Status QC ${itemRef(s.p,s.no)} kini ${QC_LABEL[statusQC(it)]||''}.`);
    if(j.tawarkan_sampel_gagal)tawarSampelGagal(sid);
  });
}
// Setelah sampel Tidak Lolos: tawarkan ubah status proyek ke Sampel Gagal
function tawarSampelGagal(sid){
  const s=SAMPEL.find(x=>x.id===sid), p=s?getP(s.p):null;
  if(!s||!p||p.status!=='Menunggu Hasil QC')return;
  confirmModal(`Sampel ${sid} Tidak Lolos · Ubah Status ${p.id}?`,
    `Sampel <b>${sid}</b> untuk item <code>#${s.no}</code> (${esc(KOM[s.k])} Grade ${s.g}) dinyatakan <b>Tidak Lolos</b>.<br><br>Apakah Anda ingin mengubah status proyek <b>${p.id} (${esc(p.nama)})</b> menjadi ${pill('Sampel Gagal')}? <div class="hint" style="margin-top:6px">Catatan: sampel item lain yang masih Menunggu tidak akan ditimpa.</div>`,
    ()=>kirim('proyek_status.php',{id:p.id,ke:'Sampel Gagal',setelah_sampel:sid},selesai),null,'Ya, ubah ke Sampel Gagal');
}

function formSampelBaru(){
  if(!isCOO())return;
  openModal(mHead('Tambah Sampel QC Baru')+`<div class="mb">
    <p class="hint" style="margin:0">Pilih <b>Proyek → Item Proyek</b> terlebih dahulu. Katalog produk supplier difilter ketat sesuai komoditas dan grade item proyek.</p>
    <div class="fg">
      <div class="fld"><label>Proyek</label><select id="sP" onchange="syncSampelItems()"><option value="">— pilih proyek —</option>${PROYEK.map(p=>`<option value="${p.id}">${p.id} · ${esc(p.nama)} (${esc(MITRA[p.m].nama)})</option>`).join('')}</select></div>
      <div class="fld"><label>Item proyek</label><select id="sItem" onchange="syncSampelProduk()" disabled><option value="">— pilih proyek dulu —</option></select></div>
      <div class="fld"><label>Produk supplier (komoditas &amp; grade cocok)</label><select id="sPr" disabled><option value="">— pilih item proyek dulu —</option></select></div>
      <div class="fld"><label>Tanggal masuk</label><input type="date" id="sMasuk" value="${REFS}"></div>
      <div class="fld"><label>Hasil</label><select id="sHasil" onchange="togSampelBaru()"><option>Menunggu</option><option>Lolos</option><option>Tidak Lolos</option></select></div>
      <div class="fld hidden" id="wrapSKeluar"><label>Tanggal keluar</label><input type="date" id="sKeluar" value="${REFS}"></div>
    </div>
    <div id="samProdInfo"></div>
    <div class="fld hidden" id="wrapSAlasan"><label>Alasan tidak lolos (wajib)</label><textarea id="sAlasan" rows="2" placeholder="Contoh: kadar air tinggi, ukuran tidak seragam"></textarea></div>
    <div id="ferr"></div></div>
    <div class="mf"><button class="btn" onclick="closeModal()">Batal</button><button class="btn pri" onclick="simpanSampelBaru()">Simpan sampel</button></div>`);
}

function syncSampelItems(){
  const pid=$('sP').value, selIt=$('sItem'), selPr=$('sPr'), info=$('samProdInfo');
  selPr.disabled=true;
  selPr.innerHTML='<option value="">— pilih item proyek dulu —</option>';
  info.innerHTML='';
  if(!pid){
    selIt.disabled=true;
    selIt.innerHTML='<option value="">— pilih proyek dulu —</option>';
    return;
  }
  const p=getP(pid);
  if(p&&$('sMasuk')){$('sMasuk').min=p.tanggal_dibuat;if($('sMasuk').value<p.tanggal_dibuat)$('sMasuk').value=p.tanggal_dibuat;}
  const its=ITEM.filter(i=>i.p===pid).sort((a,b)=>a.no-b.no);
  selIt.disabled=false;
  selIt.innerHTML='<option value="">— pilih item proyek —</option>'+its.map(it=>{const a=alasanTakBisaSampel(pid,it.no);return `<option value="${it.no}"${a?' disabled':''}>${esc(itemLabel(it))} · ${num(it.qty)} kg${a?' — '+a:''}</option>`;}).join('');
}

function syncSampelProduk(){
  const pid=$('sP').value, no=$('sItem').value, selPr=$('sPr'), info=$('samProdInfo');
  if(!pid||!no){
    selPr.disabled=true;
    selPr.innerHTML='<option value="">— pilih item proyek dulu —</option>';
    info.innerHTML='';
    return;
  }
  const it=getItem(pid,no);
  const cocok=PRODUK.filter(x=>x.k===it.k&&x.g===it.grade);
  if(!cocok.length){
    selPr.disabled=true;
    selPr.innerHTML='<option value="">— tidak ada penawaran cocok —</option>';
    info.innerHTML=`<div class="msg i">Belum ada supplier di katalog yang menawarkan <b>${esc(KOM[it.k])} Grade ${it.grade}</b>. Silakan tambahkan penawaran supplier terlebih dahulu di menu Supplier atau Komoditas.</div>`;
    return;
  }
  selPr.disabled=false;
  selPr.innerHTML='<option value="">— pilih produk supplier —</option>'+cocok.map(x=>`<option value="${esc(pk(x))}">${esc(produkLabel(x))} · ${rp(x.harga)}/kg</option>`).join('');
  info.innerHTML=`<div class="hint">Menampilkan ${cocok.length} penawaran katalog untuk <b>${esc(KOM[it.k])} Grade ${it.grade}</b>.</div>`;
}

function togSampelBaru(){
  const h=$('sHasil').value;
  $('wrapSKeluar').classList.toggle('hidden',h==='Menunggu');
  $('wrapSAlasan').classList.toggle('hidden',h!=='Tidak Lolos');
}

function simpanSampelBaru(){
  if(!isCOO())return;
  const pid=$('sP').value, no=$('sItem').value, pkey=$('sPr').value, masuk=$('sMasuk').value, hasil=$('sHasil').value;
  if(!pid)return err('Pilih proyek terlebih dahulu.');
  if(!no)return err('Pilih item proyek terlebih dahulu.');
  const it=getItem(pid,no), p=getP(pid);
  if(!it)return err('Item proyek tidak sesuai dengan proyek yang dipilih.');
  const tak=alasanTakBisaSampel(pid,it.no);
  if(tak)return err(`Item #${it.no} ${tak}, jadi tidak bisa ditambah sampel baru.`);
  if(!pkey)return err('Pilih produk supplier dari katalog yang cocok dengan komoditas & grade item.');
  if(!masuk)return err('Tanggal masuk wajib diisi.');
  if(masuk<p.tanggal_dibuat)return err('Tanggal masuk tidak boleh sebelum tanggal dibuat proyek ('+tgl(p.tanggal_dibuat)+').');
  const x=getProduk(pkey);
  if(!x||x.k!==it.k||x.g!==it.grade)return err('Komoditas & grade produk supplier harus persis sama dengan item proyek.');
  let keluar='', alasan='';
  if(hasil!=='Menunggu'){
    keluar=$('sKeluar').value;
    if(!keluar)return err('Tanggal keluar wajib diisi untuk sampel yang sudah selesai diuji.');
    if(keluar<masuk)return err('Tanggal keluar tidak boleh sebelum tanggal masuk ('+tgl(masuk)+').');
    if(hasil==='Tidak Lolos'){alasan=$('sAlasan').value.trim();if(!alasan)return err('Alasan tidak lolos wajib diisi.');}
  }
  kirim('sampel_tambah.php',{id_proyek:pid,no_item:it.no,produk:{s:x.s,k:x.k,g:x.g},tanggal_masuk:masuk,hasil:hasil,tanggal_keluar:keluar,alasan:alasan},
    j=>{closeModal();afterChange(j.pesan);if(j.tawarkan_sampel_gagal)tawarSampelGagal(j.id);});
}

// ===================== 9. MITRA (KLIEN & SUPPLIER) =====================
function canEditMitra(t){return t==='klien'?isMgr():isCOO();}
function findMitraByName(n,exclude){n=String(n||'').trim().toLowerCase();if(!n)return null;return Object.keys(MITRA).find(k=>k!==exclude&&MITRA[k].nama.trim().toLowerCase()===n)||null;}

function formMitra(t,id){
  if(!canEditMitra(t))return;
  const K=t==='klien';
  const m=id?MITRA[id]:{nama:'',isClient:K,isSupplier:!K,wa:'',segmen:'',lokasi:''};
  const other=K?m.isSupplier:m.isClient;
  openModal(mHead(`${id?'Ubah':'Tambah'} ${K?'Klien':'Supplier'}${id?' · '+id:''}`)+`<div class="mb">
    <div class="fld"><label>Nama mitra</label><input id="fNama" value="${esc(m.nama)}" oninput="cekNama('${t}','${id||''}')" autocomplete="off"><div id="namaMsg"></div></div>
    <div class="fg">
      <div class="fld"><label>Nomor WhatsApp</label><input id="fWa" value="${esc(m.wa)}" placeholder="08xx / +628xx / 628xx" oninput="cekWa()"><div id="waMsg" class="hint"></div></div>
      <div class="fld${K||other?'':' hidden'}" id="wrapSeg"><label>Segmen pasar</label><select id="fSeg"><option value="">— pilih segmen —</option>${SEGMEN.map(s=>`<option${m.segmen===s?' selected':''}>${esc(s)}</option>`).join('')}</select></div>
      <div class="fld${!K||other?'':' hidden'}" id="wrapLok"><label>Lokasi / daerah</label><input id="fLok" list="dlLok" value="${esc(m.lokasi)}" placeholder="Contoh: Lembang"><datalist id="dlLok">${LOKASI.map(l=>`<option value="${l}">`).join('')}</datalist></div>
    </div>
    <label class="chk"><input type="checkbox" id="fOther"${other?' checked':''} onchange="$('${K?'wrapLok':'wrapSeg'}').classList.toggle('hidden',!this.checked)"> Mitra ini juga ${K?'supplier':'klien'}</label>
    <div id="ferr"></div></div>
    <div class="mf"><button class="btn" onclick="closeModal()">Batal</button><button class="btn pri" onclick="simpanMitra('${t}','${id||''}')">Simpan</button></div>`);
  cekWa();
  $('fNama').focus();
}
function cekNama(t,id){
  const k=findMitraByName($('fNama').value,id), box=$('namaMsg'), K=t==='klien';
  if(!k){box.innerHTML='';return;}
  const m=MITRA[k], sudah=K?m.isClient:m.isSupplier;
  if(sudah||id){box.innerHTML=`<div class="msg w" style="margin-top:6px">${esc(m.nama)} sudah terdaftar sebagai ${m.isClient&&m.isSupplier?'klien & supplier':(m.isClient?'klien':'supplier')} (${k}). Gunakan data yang sudah ada.</div>`;return;}
  box.innerHTML=`<div class="msg w" style="margin-top:6px">${esc(m.nama)} sudah terdaftar sebagai ${K?'supplier':'klien'}. Gunakan tombol tandai sebagai ${K?'klien':'supplier'}.</div><div class="row" style="margin-top:6px"><button class="btn sm pri" type="button" onclick="tandaiPeran('${k}','${t}')">Tandai ${esc(m.nama)} sebagai ${K?'klien':'supplier'}</button></div>`;
}
function tandaiPeran(k,t){
  const K=t==='klien', body={id:k,peran:t};
  if(K){body.segmen=$('fSeg').value;if(!body.segmen)return err('Pilih segmen pasar dulu sebelum menandai sebagai klien.');}
  else{body.lokasi=$('fLok').value.trim();if(!body.lokasi)return err('Isi lokasi/daerah dulu sebelum menandai sebagai supplier.');}
  kirim('mitra_tandai.php',body,selesai);
}
function cekWa(){
  const raw=$('fWa').value, s=normWA(raw), box=$('waMsg');
  if(!raw.trim()){box.className='hint';box.textContent='Format disimpan: 628xxxxxxxxx';return;}
  if(waOk(s)){box.className='hint plus';box.innerHTML=`Disimpan sebagai: <b>${s}</b>${s!==raw.trim()?' (otomatis dikonversi)':''}`;}
  else{box.className='hint minus';box.innerHTML=`Hasil konversi: <b>${esc(s)}</b> — belum valid (harus 628 + 7–11 digit).`;}
}
function simpanMitra(t,id){
  if(!canEditMitra(t))return;
  const K=t==='klien', nama=$('fNama').value.trim();
  if(!nama)return err('Nama mitra wajib diisi.');
  if(findMitraByName(nama,id))return err('Nama sudah terdaftar. Lihat pesan di bawah kolom nama.');
  const wa=normWA($('fWa').value);
  if(!waOk(wa))return err('Nomor WhatsApp belum valid.');
  const other=$('fOther').checked, isClient=K?true:other, isSupplier=K?other:true;
  const seg=$('fSeg').value, lok=$('fLok').value.trim();
  if(isClient&&!seg)return err('Pilih segmen pasar klien.');
  if(isSupplier&&!lok)return err('Isi lokasi/daerah supplier.');
  if(id){
    const m=MITRA[id];
    if(m.isSupplier&&!isSupplier&&(PRODUK.some(x=>x.s===id)||SAMPEL.some(s=>s.s===id)))return err('Mitra ini masih punya produk katalog / riwayat sampel, jadi status supplier tidak bisa dilepas.');
    if(m.isClient&&!isClient&&PROYEK.some(p=>p.m===id))return err('Mitra ini masih punya proyek, jadi status klien tidak bisa dilepas.');
  }
  kirim('mitra_simpan.php',{tipe:t,id:id||null,nama:nama,wa:wa,segmen:isClient?seg:'',lokasi:isSupplier?lok:'',peran_lain:other},selesai);
}

// ===================== 10. KLIEN =====================
function renderKlien(){
  const ks=Object.keys(MITRA).filter(k=>MITRA[k].isClient), mg=isMgr(), canKas=hak('kas');
  $('view-klien').innerHTML=`
  <div class="vhead"><div><h2>Klien</h2><p>Mitra pembeli NOFO beserta riwayat proyek dan nilai transaksi.</p></div>
    ${mg?'<button class="btn pri" onclick="formMitra(\'klien\')">+ Klien Baru</button>':''}</div>
  <section class="card"><div class="tw"><table>
    <tr><th>ID</th><th>Nama klien</th><th>Segmen pasar</th><th>WhatsApp</th><th class="num">Jumlah proyek</th>${canKas?'<th class="num">Total transaksi masuk</th>':''}${mg?'<th></th>':''}</tr>
    ${ks.map(k=>{
      const m=MITRA[k], np=PROYEK.filter(p=>p.m===k).length, tot=KAS.filter(t=>t.m===k&&t.jenis==='PEMASUKAN').reduce((a,t)=>a+t.nom,0);
      return `<tr><td>${k}</td><td><b>${esc(m.nama)}</b>${m.isSupplier?'<span class="badge">Juga supplier</span>':''}</td><td>${esc(m.segmen)||'<span class="mut">—</span>'}</td><td>${waLink(m.wa)}</td><td class="num">${np}</td>${canKas?`<td class="num${tot?' plus':''}">${rp(tot)}</td>`:''}${mg?`<td class="act"><button class="btn sm" onclick="formMitra('klien','${k}')">Ubah</button> <button class="btn sm dan" onclick="hapusKlien('${k}')">Hapus</button></td>`:''}</tr>`;
    }).join('')}
  </table></div></section>`;
}
function hapusKlien(k){
  if(!isMgr())return;
  const m=MITRA[k], np=PROYEK.filter(p=>p.m===k);
  if(np.length)return infoModal('Klien tidak bisa dihapus',`<div class="msg w"><b>${esc(m.nama)}</b> memiliki riwayat ${np.length} proyek (${np.map(p=>p.id).join(', ')}). Klien dengan riwayat proyek tidak boleh dihapus agar data proyek &amp; kas tetap utuh.</div>`);
  if(KAS.some(t=>t.m===k))return infoModal('Klien tidak bisa dihapus',`<div class="msg w"><b>${esc(m.nama)}</b> masih tercatat di transaksi kas.</div>`);
  confirmModal('Hapus klien',m.isSupplier?`<b>${esc(m.nama)}</b> juga terdaftar sebagai supplier. Data mitra tetap disimpan, hanya status kliennya yang dicabut. Lanjutkan?`:`Hapus <b>${esc(m.nama)}</b> (${k}) dari daftar klien?`,
    ()=>kirim('mitra_hapus.php',{id:k},selesai),null,'Ya, hapus');
}

// ===================== 11. SUPPLIER =====================
function rekorQC(sid,k){const s=SAMPEL.filter(x=>x.s===sid&&(!k||x.k===k));return {lo:s.filter(x=>x.hasil==='Lolos').length,tl:s.filter(x=>x.hasil==='Tidak Lolos').length,mn:s.filter(x=>x.hasil==='Menunggu').length};}
function rekorHTML(r){return `<span class="pill p-Lolos">${r.lo} Lolos</span> <span class="pill p-TidakLolos">${r.tl} Tidak</span>${r.mn?` <span class="mut">${r.mn} menunggu</span>`:''}`;}

function renderSupplier(){
  const ss=Object.keys(MITRA).filter(k=>MITRA[k].isSupplier), coo=isCOO();
  $('view-supplier').innerHTML=`
  <div class="vhead"><div><h2>Supplier</h2><p>Mitra pemasok, katalog produk per grade, dan rekam jejak uji kualitas.</p></div>
    ${coo?'<div class="row"><button class="btn pri" onclick="formProduk({})">+ Produk Katalog</button><button class="btn pri" onclick="formMitra(\'supplier\')">+ Supplier Baru</button></div>':''}</div>
  <section class="card"><div class="tw"><table>
    <tr><th>ID</th><th>Nama supplier</th><th>Lokasi / daerah</th><th>WhatsApp</th><th class="num">Produk katalog</th><th>Rekor QC</th><th></th></tr>
    ${ss.map(k=>{
      const m=MITRA[k];
      return `<tr class="click" onclick="katalogSupplier('${k}')"><td>${k}</td><td><b>${esc(m.nama)}</b>${m.isClient?'<span class="badge">Juga klien</span>':''}</td><td>${esc(m.lokasi)||'<span class="mut">—</span>'}</td><td onclick="event.stopPropagation()">${waLink(m.wa)}</td><td class="num">${PRODUK.filter(x=>x.s===k).length}</td><td>${rekorHTML(rekorQC(k))}</td><td class="act"><button class="btn sm" onclick="event.stopPropagation();katalogSupplier('${k}')">${coo?'Kelola Katalog':'Lihat Katalog'}</button>${coo?` <button class="btn sm" onclick="event.stopPropagation();formMitra('supplier','${k}')">Ubah</button>`:''}</td></tr>`;
    }).join('')}
  </table></div></section>`;
}
function termurah(k){const l=PRODUK.filter(x=>x.k===k);return l.length?Math.min(...l.map(x=>x.harga)):0;}
function katalogSupplier(sid){
  const m=MITRA[sid], coo=isCOO();
  const list=PRODUK.filter(x=>x.s===sid).sort((a,b)=>KOM[a.k]<KOM[b.k]?-1:KOM[a.k]>KOM[b.k]?1:(a.g<b.g?-1:1));
  openModal(mHead(`Katalog · ${esc(m.nama)} (${sid})`)+`<div class="mb">
    <div class="kv"><div><span>Lokasi</span>${esc(m.lokasi)||'—'}</div><div><span>WhatsApp</span>${waLink(m.wa)}</div><div><span>Produk di katalog</span>${list.length}</div><div><span>Rekor QC</span>${rekorHTML(rekorQC(sid))}</div></div>
    <div class="tw"><table><tr><th>Komoditas</th><th>Grade</th><th class="num">Harga/kg</th><th class="num">Kapasitas</th><th>Posisi harga</th>${coo?'<th></th>':''}</tr>
    ${list.length?list.map(x=>{const key=pk(x);return `<tr><td>${esc(KOM[x.k])}</td><td>${x.g}</td><td class="num">${rp(x.harga)}</td><td class="num">${num(x.kap)} kg/mgg</td><td>${x.harga===termurah(x.k)?'<span class="badge g">Termurah</span>':'<span class="mut">+'+rp(x.harga-termurah(x.k))+' dari termurah</span>'}</td>${coo?`<td class="act"><button class="btn sm" onclick="formProduk({key:'${esc(key)}',back:'katalog'})">Ubah</button> <button class="btn sm dan" onclick="hapusProduk('${esc(key)}')">Hapus</button></td>`:''}</tr>`;}).join(''):`<tr><td colspan="${coo?6:5}" class="mut">Belum ada produk di katalog.</td></tr>`}
    </table></div></div>
    <div class="mf">${coo?`<button class="btn pri" onclick="formProduk({s:'${sid}',back:'katalog'})">+ Tambah Produk</button>`:''}<button class="btn" onclick="closeModal()">Tutup</button></div>`,true);
}

let PB={t:null,key:null};
function produkBack(){if(PB.t==='katalog')katalogSupplier(PB.key);else if(PB.t==='banding')bandingKom(PB.key);else closeModal();}
function formProduk(o){
  if(!isCOO())return;
  const x=o.key?getProduk(o.key):{s:o.s||'',k:o.k||'',g:'A',harga:'',kap:''};
  if(!x)return;
  PB={t:o.back||null,key:o.back==='katalog'?x.s:(o.back==='banding'?x.k:null)};
  const sup=Object.keys(MITRA).filter(k=>MITRA[k].isSupplier);
  openModal(mHead(o.key?`Ubah Produk · ${esc(produkLabel(x))}`:'Tambah Penawaran Supplier')+`<div class="mb"><div class="fg">
    <div class="fld"><label>Supplier</label><select id="pS"${o.back==='katalog'?' disabled':''}><option value="">— pilih supplier —</option>${sup.map(k=>`<option value="${k}"${x.s===k?' selected':''}>${k} · ${esc(MITRA[k].nama)}</option>`).join('')}</select></div>
    <div class="fld"><label>Komoditas</label><select id="pK"><option value="">— pilih komoditas —</option>${Object.keys(KOM).map(k=>`<option value="${k}"${x.k===k?' selected':''}>${esc(KOM[k])}</option>`).join('')}</select></div>
    <div class="fld"><label>Grade</label><select id="pG">${GRADES.map(g=>`<option${x.g===g?' selected':''}>${g}</option>`).join('')}</select></div>
    <div class="fld"><label>Harga/kg (Rp)</label><input type="number" id="pH" min="1" value="${esc(x.harga)}"></div>
    <div class="fld"><label>Kapasitas (kg/minggu)</label><input type="number" id="pC" min="1" value="${esc(x.kap)}"></div>
    </div><div id="ferr"></div></div>
    <div class="mf"><button class="btn" onclick="produkBack()">Batal</button><button class="btn pri" onclick="simpanProduk('${esc(o.key||'')}')">Simpan</button></div>`);
}
function simpanProduk(oldKey){
  if(!isCOO())return;
  const s=$('pS').value, k=$('pK').value, g=$('pG').value, h=+$('pH').value, c=+$('pC').value;
  if(!s)return err('Pilih supplier.');
  if(!k)return err('Pilih komoditas.');
  if(!(h>0))return err('Harga/kg harus lebih dari 0.');
  if(!(c>0))return err('Kapasitas harus lebih dari 0.');
  if(PRODUK.some(x=>pk(x)!==oldKey&&x.s===s&&x.k===k&&x.g===g))return err(`${esc(MITRA[s].nama)} sudah punya penawaran ${esc(KOM[k])} Grade ${g}. Ubah data yang sudah ada.`);
  const lama=oldKey?getProduk(oldKey):null;
  if(oldKey&&!lama)return err('Produk katalog tidak ditemukan.');
  if(lama&&(lama.s!==s||lama.k!==k||lama.g!==g)&&SAMPEL.some(q=>q.s===lama.s&&q.k===lama.k&&q.g===lama.g))return err('Produk ini sudah dipakai di riwayat sampel QC. Hanya harga dan kapasitas yang boleh diubah.');
  kirim('produk_simpan.php',{lama:lama?{s:lama.s,k:lama.k,g:lama.g}:null,s:s,k:k,g:g,harga:h,kap:c},j=>{
    if(PB.t==='banding')PB.key=k;
    afterChange(j.pesan);
    produkBack();
  });
}
function hapusProduk(key){
  if(!isCOO())return;
  const x=getProduk(key); if(!x)return;
  PB={t:'katalog',key:x.s};
  if(SAMPEL.some(q=>q.s===x.s&&q.k===x.k&&q.g===x.g))return infoModal('Produk tidak bisa dihapus',`<div class="msg w">${esc(produkLabel(x))} sudah dipakai di riwayat sampel QC.</div>`,`katalogSupplier('${x.s}')`);
  confirmModal('Hapus produk',`Hapus <b>${esc(produkLabel(x))}</b> dari katalog?`,()=>kirim('produk_hapus.php',{s:x.s,k:x.k,g:x.g},j=>{afterChange(j.pesan);katalogSupplier(x.s);}),`katalogSupplier('${x.s}')`,'Ya, hapus');
}

// ===================== 12. KOMODITAS =====================
function renderKomoditas(){
  const coo=isCOO();
  $('view-komoditas').innerHTML=`
  <div class="vhead"><div><h2>Komoditas</h2><p>Master komoditas dan perbandingan penawaran antar supplier per grade global (A/B/C).</p></div>
    ${coo?'<div class="row"><button class="btn pri" onclick="formKomoditas()">+ Komoditas Baru</button><button class="btn pri" onclick="formProduk({})">+ Penawaran Supplier</button></div>':''}</div>
  <section class="card"><div class="tw"><table>
    <tr><th>ID</th><th>Komoditas</th><th class="num">Penawaran</th><th>Termurah</th><th class="num">Harga/kg</th><th>Rentang harga</th><th>Grade tersedia</th><th class="num">Total kapasitas</th><th class="num">Dipakai proyek</th><th></th></tr>
    ${Object.keys(KOM).sort().map(k=>{
      const l=PRODUK.filter(x=>x.k===k).sort((a,b)=>a.harga-b.harga), b=l[0], np=new Set(ITEM.filter(i=>i.k===k).map(i=>i.p)).size;
      return `<tr class="click" onclick="bandingKom('${k}')"><td>${k}</td><td><b>${esc(KOM[k])}</b></td><td class="num">${l.length}</td><td>${b?esc(MITRA[b.s].nama)+'<div class="mut">Grade '+b.g+'</div>':'<span class="mut">Belum ada penawaran</span>'}</td><td class="num">${b?rp(b.harga):'—'}</td><td>${l.length>1?rp(b.harga)+' – '+rp(l[l.length-1].harga):(b?'<span class="mut">1 penawaran</span>':'—')}</td><td>${[...new Set(l.map(x=>x.g))].sort().join(', ')||'—'}</td><td class="num">${l.length?num(l.reduce((a,x)=>a+x.kap,0))+' kg/mgg':'—'}</td><td class="num">${np}</td><td class="act"><button class="btn sm" onclick="event.stopPropagation();bandingKom('${k}')">Bandingkan</button></td></tr>`;
    }).join('')}
  </table></div></section>`;
}
function bandingKom(k){
  const l=PRODUK.filter(x=>x.k===k).sort((a,b)=>a.harga-b.harga), min=l.length?l[0].harga:0, coo=isCOO();
  openModal(mHead(`Perbandingan penawaran · ${esc(KOM[k])} (${k})`)+`<div class="mb">
    ${l.length?`<div class="kv"><div><span>Termurah</span>${esc(MITRA[l[0].s].nama)} · ${rp(min)}</div><div><span>Termahal</span>${rp(l[l.length-1].harga)}</div><div><span>Total kapasitas</span>${num(l.reduce((a,x)=>a+x.kap,0))} kg/mgg</div><div><span>Supplier</span>${new Set(l.map(x=>x.s)).size}</div></div>
    <div class="tw"><table><tr><th>#</th><th>Supplier</th><th>Grade</th><th class="num">Harga/kg</th><th class="num">Selisih vs termurah</th><th class="num">Kapasitas</th><th>Rekor QC komoditas ini</th></tr>
    ${l.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(MITRA[x.s].nama)}${i===0?'<span class="badge g">Termurah</span>':''}<div class="mut">${esc(MITRA[x.s].lokasi)}</div></td><td>${x.g}</td><td class="num">${rp(x.harga)}</td><td class="num${x.harga>min?' minus':''}">${x.harga>min?'+'+rp(x.harga-min)+' ('+Math.round((x.harga-min)/min*100)+'%)':'—'}</td><td class="num">${num(x.kap)} kg/mgg</td><td>${rekorHTML(rekorQC(x.s,k))}</td></tr>`).join('')}
    </table></div>`:'<div class="msg i">Belum ada supplier yang menawarkan komoditas ini.</div>'}
  </div><div class="mf">${coo?`<button class="btn pri" onclick="formProduk({k:'${k}',back:'banding'})">+ Tambah Penawaran</button>`:''}<button class="btn" onclick="closeModal()">Tutup</button></div>`,true);
}
function formKomoditas(){
  if(!isCOO())return;
  openModal(mHead('Tambah Komoditas')+`<div class="mb"><div class="fld"><label>Nama komoditas</label><input id="kNama" placeholder="Contoh: Brokoli" autocomplete="off"></div><div id="ferr"></div></div>
    <div class="mf"><button class="btn" onclick="closeModal()">Batal</button><button class="btn pri" onclick="simpanKomoditas()">Simpan</button></div>`);
  $('kNama').focus();
}
function simpanKomoditas(){
  if(!isCOO())return;
  const n=$('kNama').value.trim();
  if(!n)return err('Nama komoditas wajib diisi.');
  const ada=Object.keys(KOM).find(k=>KOM[k].toLowerCase()===n.toLowerCase());
  if(ada)return err(`${esc(KOM[ada])} sudah terdaftar sebagai ${ada}.`);
  kirim('komoditas_tambah.php',{nama:n},selesai);
}

// ===================== 13. TRANSAKSI KAS (PEMASUKAN CLIENT & NON-CLIENT) =====================
const KAT_BIAYA = ['Pembelian Barang','Pembelian Sampel','Ongkir','Transport','Gaji','Sewa','Operasional','Lainnya'];
const KAT_WAJIB_SUPPLIER = ['Pembelian Barang','Pembelian Sampel'];
const METODE = ['Tunai','Transfer','QRIS'];
function nextInv(){
  const y=REF.getFullYear(), pola=new RegExp('^INV-'+y+'-(\\d+)$');
  let max=0;
  KAS.forEach(t=>{const m=pola.exec(t.inv||'');if(m&&+m[1]>max)max=+m[1];});
  return 'INV-'+y+'-'+String(max+1).padStart(3,'0');
}
function blnLabel(ym){const p=ym.split('-');return BULAN[+p[1]-1]+' '+p[0];}

function renderKas(){
  const totIn=KAS.filter(t=>t.jenis==='PEMASUKAN').reduce((a,t)=>a+t.nom,0);
  const totOut=KAS.filter(t=>t.jenis==='PENGELUARAN').reduce((a,t)=>a+t.nom,0);
  const saldo=totIn-totOut;
  const inCount=KAS.filter(t=>t.jenis==='PEMASUKAN').length;
  const nonClientCount=KAS.filter(t=>t.jenis==='PEMASUKAN'&&t.sumber&&t.sumber!=='Pembayaran Client').length;
  const months=[...new Set(bulanTerakhir(6).concat(KAS.map(t=>t.tgl.slice(0,7))))].sort().reverse();
  const list=KAS.slice().sort(byTglDesc).filter(t=>(F.kasJenis==='Semua'||t.jenis===F.kasJenis)&&(F.kasBulan==='Semua'||t.tgl.slice(0,7)===F.kasBulan));
  const cnt=j=>j==='Semua'?KAS.length:KAS.filter(t=>t.jenis===j).length;
  $('view-kas').innerHTML=`
  <div class="vhead"><div><h2>Kas</h2><p>Buku kas masuk (invoice klien, modal, hibah, lainnya) dan pengeluaran operasional NOFO.</p></div>
    <div class="row"><button class="btn pri" onclick="formKas('PEMASUKAN')">+ Catat Pemasukan</button><button class="btn pri" onclick="formKas('PENGELUARAN')">+ Catat Pengeluaran</button></div></div>
  <section class="kpis">
    <div class="kpi"><div class="l">Total pemasukan</div><div class="v pos">${rp(totIn)}</div><div class="s">${inCount} transaksi (${nonClientCount} non-client)</div></div>
    <div class="kpi"><div class="l">Total pengeluaran</div><div class="v neg">${rp(totOut)}</div><div class="s">${KAS.filter(t=>t.jenis==='PENGELUARAN').length} transaksi biaya keluar</div></div>
    <div class="kpi"><div class="l">Saldo bersih</div><div class="v ${saldo>=0?'pos':'neg'}">${(saldo>=0?'+':'')+rp(saldo)}</div><div class="s">Selisih seluruh pemasukan &amp; pengeluaran</div></div>
  </section>
  <section class="card">
    <div class="filters">
      ${['Semua','PEMASUKAN','PENGELUARAN'].map(j=>`<button class="fbtn${F.kasJenis===j?' on':''}" onclick="setF('kasJenis','${j}')">${j} · ${cnt(j)}</button>`).join('')}
      <select class="fsel" onchange="setF('kasBulan',this.value)" aria-label="Filter bulan">
        <option value="Semua"${F.kasBulan==='Semua'?' selected':''}>Semua bulan</option>
        ${months.map(m=>`<option value="${m}"${F.kasBulan===m?' selected':''}>${blnLabel(m)}</option>`).join('')}
      </select>
    </div>
    <div class="tw"><table>
      <tr><th>ID</th><th>Tanggal</th><th>Jenis</th><th>Rincian</th><th>Proyek</th><th class="num">Nominal</th></tr>
      ${list.length?list.map(kasRow).join(''):'<tr><td colspan="6" class="mut">Tidak ada transaksi kas yang sesuai filter.</td></tr>'}
    </table></div>
  </section>`;
}

let DEF_INV = '';
function formKas(jenis){
  if(!hak('kas'))return;
  const isIn=jenis==='PEMASUKAN';
  const kl=Object.keys(MITRA).filter(k=>MITRA[k].isClient);
  const sup=Object.keys(MITRA).filter(k=>MITRA[k].isSupplier);
  DEF_INV=nextInv();
  openModal(mHead(isIn?'Catat Pemasukan Kas':'Catat Pengeluaran Kas')+`<div class="mb">
    <div class="fg">
      <div class="fld"><label>Tanggal</label><input type="date" id="kTgl" value="${REFS}"></div>
      <div class="fld"><label>Nominal (Rp)</label><input type="number" id="kNom" min="1" placeholder="Contoh: 1500000"></div>
      <div class="fld"><label>Metode bayar</label><select id="kMet">${METODE.map(m=>`<option>${m}</option>`).join('')}</select></div>
      <div class="fld"><label>Pencatat (aktif)</label><input value="${esc(me().nama)} (${jab()} · ${CUR})" disabled></div>
      ${isIn?`
      <div class="fld"><label>Sumber pemasukan</label><select id="kSumber" onchange="togSumberKas()">${SUMBER_MASUK.map(s=>`<option value="${s}">${s}</option>`).join('')}</select></div>
      <div class="fld" id="wrapInv"><label>Nomor invoice (wajib, unik)</label><input id="kInv" value="${DEF_INV}" placeholder="Contoh: ${DEF_INV}"></div>
      <div class="fld"><label id="lblProyek">Proyek terkait (wajib)</label><select id="kProyek" onchange="syncKlienKas(this.value)"><option value="">— tanpa proyek —</option>${PROYEK.map(p=>`<option value="${p.id}">${p.id} · ${esc(p.nama)} (${esc(MITRA[p.m].nama)})</option>`).join('')}</select></div>
      <div class="fld" id="wrapMitra"><label>Klien pembayar (wajib, sesuai pemilik proyek)</label><select id="kMitra"><option value="">— pilih klien —</option>${kl.map(k=>`<option value="${k}">${k} · ${esc(MITRA[k].nama)}</option>`).join('')}</select></div>
      <div class="fld"><label>Keterangan (opsional)</label><input id="kKet" placeholder="Contoh: Pelunasan invoice / setoran modal / dana hibah"></div>
      `:`
      <div class="fld"><label>Kategori biaya</label><select id="kKat" onchange="togKatKas()">${KAT_BIAYA.map(k=>`<option>${k}</option>`).join('')}</select></div>
      <div class="fld"><label>Proyek (opsional)</label><select id="kProyek"><option value="">— umum / tanpa proyek —</option>${PROYEK.map(p=>`<option value="${p.id}">${p.id} · ${esc(p.nama)}</option>`).join('')}</select></div>
      <div class="fld"><label id="lblSup">Supplier (wajib)</label><select id="kMitra"><option value="">— tanpa supplier —</option>${sup.map(k=>`<option value="${k}">${k} · ${esc(MITRA[k].nama)}</option>`).join('')}</select></div>
      <div class="fld"><label>Keterangan</label><input id="kKet" placeholder="Contoh: beli kemasan / bensin kurir"></div>
      `}
    </div>
    ${isIn?'<div id="sumberHint" class="hint">Untuk sumber <b>Pembayaran Client</b>, proyek, klien, dan nomor invoice wajib diisi, dan klien harus pemilik proyek tersebut.</div>':'<div id="katHint" class="hint">Pembelian barang dan pembelian sampel wajib dibayar ke supplier. Kategori lain boleh tanpa supplier dan tanpa proyek.</div>'}
    <div id="ferr"></div></div>
    <div class="mf"><button class="btn" onclick="closeModal()">Batal</button><button class="btn pri" onclick="simpanKas('${jenis}')">Simpan transaksi</button></div>`);
}

// Aturan database: Pembayaran Client wajib punya proyek, klien pemilik proyek, dan invoice unik;
// sumber lain (Modal, Hibah, Hadiah Lomba, Lainnya) tidak punya klien dan invoice.
function togSumberKas(){
  const src=$('kSumber').value, isCl=src==='Pembayaran Client';
  $('wrapInv').classList.toggle('hidden',!isCl);
  $('wrapMitra').classList.toggle('hidden',!isCl);
  $('lblProyek').textContent='Proyek terkait '+(isCl?'(wajib)':'(opsional)');
  if(isCl){if(!$('kInv').value)$('kInv').value=DEF_INV;}
  else{$('kInv').value='';$('kMitra').value='';}
  $('sumberHint').innerHTML=isCl
    ?'Untuk sumber <b>Pembayaran Client</b>, proyek, klien, dan nomor invoice wajib diisi, dan klien harus pemilik proyek tersebut.'
    :`Sumber <b>${esc(src)}</b> tidak punya klien dan nomor invoice. Proyek boleh dikosongkan.`;
}
function togKatKas(){
  const wajib=KAT_WAJIB_SUPPLIER.indexOf($('kKat').value)>=0;
  $('lblSup').textContent='Supplier '+(wajib?'(wajib)':'(opsional)');
}

function syncKlienKas(pid){const p=getP(pid);if(p&&$('kMitra'))$('kMitra').value=p.m;}

function simpanKas(jenis){
  if(!hak('kas'))return;
  const isIn=jenis==='PEMASUKAN', tglV=$('kTgl').value, nom=+$('kNom').value, met=$('kMet').value, p=$('kProyek').value, m=$('kMitra').value, ket=$('kKet').value.trim();
  if(!tglV)return err('Tanggal transaksi wajib diisi.');
  if(!(nom>0))return err('Nominal harus lebih dari 0.');
  const body={jenis:jenis,tanggal:tglV,nominal:nom,metode:met,keterangan:ket,id_proyek:p||null};
  if(isIn){
    const sumber=$('kSumber').value, inv=$('kInv').value.trim();
    if(SUMBER_MASUK.indexOf(sumber)<0)return err('Pilih sumber pemasukan yang valid.');
    const isCl=sumber==='Pembayaran Client';
    if(isCl){
      if(!inv)return err('Nomor invoice wajib diisi untuk Pembayaran Client.');
      if(KAS.some(t=>t.inv&&t.inv.toLowerCase()===inv.toLowerCase()))return err(`Nomor invoice ${esc(inv)} sudah dipakai pada transaksi lain.`);
      if(!p)return err('Pembayaran client wajib terkait proyek.');
      if(!m)return err('Klien pembayar wajib dipilih.');
      const pr=getP(p);
      if(pr&&pr.m!==m)return err(`Klien (${esc(MITRA[m].nama)}) bukan pemilik proyek ${p} (${esc(MITRA[pr.m].nama)}).`);
    }
    Object.assign(body,{sumber:sumber,no_invoice:isCl?inv:'',id_mitra:isCl?m:null});
  }else{
    const kat=$('kKat').value;
    if(KAT_BIAYA.indexOf(kat)<0)return err('Pilih kategori biaya yang valid.');
    if(KAT_WAJIB_SUPPLIER.indexOf(kat)>=0&&!m)return err(`Kategori ${kat} wajib dibayar ke supplier.`);
    Object.assign(body,{kategori:kat,id_mitra:m||null});
  }
  kirim('kas_tambah.php',body,selesai);
}

// ===================== 14. LAPORAN =====================
function renderLaporan(){
  const can=hakView();
  const maxSt=Math.max(1,...STATUS_ALL.map(s=>PROYEK.filter(p=>p.status===s).length));
  const stBars=STATUS_ALL.map(s=>{
    const c=PROYEK.filter(p=>p.status===s).length, w=Math.max(3,Math.round(c/maxSt*100));
    return `<div class="bar"><span>${pill(s)}</span><div class="tr"><div class="fl${LUAR.indexOf(s)>=0?' neg':''}" style="width:${w}%"></div></div><span class="num" style="text-align:right"><b>${c}</b> proyek</span></div>`;
  }).join('');

  const picRows=Object.keys(ANGGOTA).map(a=>{
    const ps=PROYEK.filter(p=>p.pic===a), ak=ps.filter(p=>SELESAI.indexOf(p.status)<0).length, dl=ps.filter(p=>p.status==='Deal').length;
    const priced=ps.filter(p=>marginProyek(p.id)!==null);
    const mSum=priced.length?priced.reduce((s,p)=>s+marginProyek(p.id),0):null;
    return `<tr><td><b>${esc(ANGGOTA[a].nama)}</b><div class="mut">${ANGGOTA[a].jabatan} · @${esc(ANGGOTA[a].username)}</div></td><td class="num">${ps.length}</td><td class="num">${ak}</td><td class="num plus">${dl}</td>${can.margin?`<td class="num">${mSum!==null?rp(mSum):'<span class="mut">—</span>'}</td>`:''}</tr>`;
  }).join('');

  const supRank=Object.keys(MITRA).filter(k=>MITRA[k].isSupplier).map(k=>{
    const r=rekorQC(k), uji=r.lo+r.tl+r.mn, fin=r.lo+r.tl, ras=fin?Math.round(r.lo/fin*100):0;
    return {k:k,m:MITRA[k],uji:uji,lo:r.lo,tl:r.tl,mn:r.mn,ras:ras,fin:fin};
  }).sort((a,b)=>b.ras-a.ras||b.lo-a.lo||b.uji-a.uji);

  let tJual=0, tBeli=0, tOng=0, tMar=0, anyPriced=false;
  const marRows=PROYEK.map(p=>{
    const its=ITEM.filter(i=>i.p===p.id&&hasHarga(i));
    if(!its.length){
      return `<tr class="click" onclick="detailProyek('${p.id}')"><td>${p.id}</td><td><b>${esc(p.nama)}</b><div class="mut">${esc(MITRA[p.m].nama)}</div></td><td>${pill(p.status)}</td><td class="num mut">—</td><td class="num mut">—</td><td class="num mut">—</td><td class="num mut">—</td></tr>`;
    }
    anyPriced=true;
    const jual=its.reduce((a,i)=>a+Number(i.jual)*Number(i.qty),0);
    const beli=its.reduce((a,i)=>a+Number(i.beli)*Number(i.qty),0);
    const ong=its.reduce((a,i)=>a+Number(i.ongkir)*Number(i.qty),0);
    const mar=jual-beli-ong;
    tJual+=jual; tBeli+=beli; tOng+=ong; tMar+=mar;
    return `<tr class="click" onclick="detailProyek('${p.id}')"><td>${p.id}</td><td><b>${esc(p.nama)}</b><div class="mut">${esc(MITRA[p.m].nama)}</div></td><td>${pill(p.status)}</td><td class="num">${rp(jual)}</td><td class="num">${rp(beli)}</td><td class="num">${rp(ong)}</td><td class="num ${mar<0?'minus':'plus'}"><b>${rp(mar)}</b></td></tr>`;
  }).join('');

  const months=bulanTerakhir(6);
  let totM=0, totK=0;
  const kasRows=months.map(m=>{
    const ts=KAS.filter(t=>t.tgl.slice(0,7)===m);
    const ms=ts.filter(t=>t.jenis==='PEMASUKAN').reduce((a,t)=>a+t.nom,0);
    const kl=ts.filter(t=>t.jenis==='PENGELUARAN').reduce((a,t)=>a+t.nom,0);
    const sl=ms-kl; totM+=ms; totK+=kl;
    return `<tr><td><b>${blnLabel(m)}</b></td><td class="num">${ts.length}</td><td class="num plus">${rp(ms)}</td><td class="num minus">${rp(kl)}</td><td class="num ${sl>=0?'plus':'minus'}"><b>${(sl>=0?'+':'')+rp(sl)}</b></td></tr>`;
  }).join('');

  $('view-laporan').innerHTML=`
  <div class="vhead"><div><h2>Laporan</h2><p>Rekapitulasi analitik performa proyek, kualitas supplier, margin, dan arus kas NOFO.</p></div></div>
  <div class="grid">
    <section class="card c6">
      <h2>Rekapitulasi Performa Proyek</h2>
      <p class="sub">Sebaran jumlah proyek per status dan beban kerja per PIC.</p>
      <div class="bars" style="margin-bottom:14px">${stBars}</div>
      <div class="tw"><table>
        <tr><th>PIC</th><th class="num">Total</th><th class="num">Aktif</th><th class="num">Deal</th>${can.margin?'<th class="num">Total margin</th>':''}</tr>
        ${picRows}
      </table></div>
    </section>

    <section class="card c6">
      <h2>Evaluasi Kualitas Supplier</h2>
      <p class="sub">Ranking supplier berdasarkan rasio kelulusan uji sampel QC.</p>
      <div class="tw"><table>
        <tr><th>#</th><th>Supplier</th><th class="num">Sampel diuji</th><th class="num">Lolos</th><th class="num">Tidak lolos</th><th class="num">Rasio lolos QC</th></tr>
        ${supRank.map((x,i)=>`<tr class="click" onclick="katalogSupplier('${x.k}')"><td>${i+1}</td><td><b>${esc(x.m.nama)}</b><div class="mut">${esc(x.m.lokasi)}</div></td><td class="num">${x.uji}${x.mn?`<div class="mut">${x.mn} menunggu</div>`:''}</td><td class="num plus">${x.lo}</td><td class="num minus">${x.tl}</td><td class="num"><span class="pill ${x.fin?(x.ras>=50?'p-Lolos':'p-TidakLolos'):'p-Menunggu'}">${x.fin?x.ras+'%':'Belum selesai'}</span></td></tr>`).join('')}
      </table></div>
    </section>

    <section class="card ${can.kas?'c7':'c12'}${can.margin?'':' hidden'}" id="cLapMargin" data-need="margin">
      <h2>Analisis Margin Proyek</h2>
      <p class="sub">Rincian pendapatan jual, biaya beli, ongkir, dan margin rencana (proyek tanpa harga menampilkan —).</p>
      <div class="tw"><table>
        <tr><th>ID</th><th>Proyek</th><th>Status</th><th class="num">Pendapatan jual</th><th class="num">Biaya beli</th><th class="num">Ongkir</th><th class="num">Total margin</th></tr>
        ${marRows}
        <tr class="tot"><td colspan="3">Total proyek berharga</td><td class="num">${anyPriced?rp(tJual):'—'}</td><td class="num">${anyPriced?rp(tBeli):'—'}</td><td class="num">${anyPriced?rp(tOng):'—'}</td><td class="num ${tMar<0?'minus':'plus'}">${anyPriced?rp(tMar):'—'}</td></tr>
      </table></div>
    </section>

    <section class="card ${can.margin?'c5':'c12'}${can.kas?'':' hidden'}" id="cLapKas" data-need="kas">
      <h2>Rekapitulasi Arus Kas Bulanan</h2>
      <p class="sub">Ringkasan kas masuk, kas keluar, dan saldo bersih ${blnLabel(months[0])} – ${blnLabel(months[5])}.</p>
      <div class="tw"><table>
        <tr><th>Bulan</th><th class="num">Transaksi</th><th class="num">Kas masuk</th><th class="num">Kas keluar</th><th class="num">Saldo bersih</th></tr>
        ${kasRows}
        <tr class="tot"><td>Total 6 bulan</td><td class="num">${KAS.filter(t=>months.indexOf(t.tgl.slice(0,7))>=0).length}</td><td class="num plus">${rp(totM)}</td><td class="num minus">${rp(totK)}</td><td class="num ${totM-totK>=0?'plus':'minus'}">${(totM-totK>=0?'+':'')+rp(totM-totK)}</td></tr>
      </table></div>
    </section>
  </div>`;
}

// ===================== 15. TIM & AKUN =====================
const JABATAN_LIST = ['CEO','COO','CMO','CFO','CTO','Anggota'];

function renderTim(){
  const ids=Object.keys(ANGGOTA), canCto=hak('cto');
  $('view-tim').innerHTML=`
  <div class="vhead"><div><h2>Tim &amp; Akun</h2><p>Daftar akun anggota tim NOFO, username unik, hash password, jabatan, proyek yang dipegang, dan status akses.</p></div>
    ${canCto?'<button class="btn pri" onclick="formAnggota()">+ Anggota Baru</button>':''}</div>
  <section class="card"><div class="tw"><table>
    <tr><th>ID</th><th>Nama</th><th>Username</th><th>Password Hash</th><th>Jabatan</th><th>Proyek yang dipegang</th><th>Status akun</th>${canCto?'<th></th>':''}</tr>
    ${ids.map(id=>{
      const a=ANGGOTA[id], st=a.status||'Aktif', ps=PROYEK.filter(p=>p.pic===id), ph=a.password_hash||'';
      return `<tr><td>${id}</td><td><b>${esc(a.nama)}</b>${id===CUR?'<span class="badge g">Sedang aktif</span>':''}</td><td><code>@${esc(a.username)}</code></td><td><code title="Hash bcrypt (hanya awalannya yang ditampilkan)">${ph?esc(ph)+'…':'—'}</code></td><td>${a.jabatan}</td><td>${ps.length?`<b>${ps.length} proyek</b>: ${ps.map(p=>`<span title="${esc(p.nama)}">${p.id}</span>`).join(', ')}`:'<span class="mut">Belum memegang proyek</span>'}</td><td>${pill(st)}</td>${canCto?`<td class="act"><button class="btn sm" onclick="formAnggota('${id}')">Ubah</button> <button class="btn sm" onclick="resetPass('${id}')">Reset Password</button></td>`:''}</tr>`;
    }).join('')}
  </table></div></section>`;
}
function formAnggota(id){
  if(!hak('cto'))return;
  const a=id?ANGGOTA[id]:{nama:'',username:'',jabatan:'Anggota',status:'Aktif'};
  const st=a.status||'Aktif';
  openModal(mHead(id?`Ubah Anggota · ${id}`:'Tambah Anggota Baru')+`<div class="mb"><div class="fg">
    <div class="fld"><label>Nama anggota</label><input id="aNama" value="${esc(a.nama)}" placeholder="Contoh: Salsa" autocomplete="off"></div>
    <div class="fld"><label>Username (unik)</label><input id="aUser" value="${esc(a.username||'')}" placeholder="Contoh: salsa.tim" autocomplete="off"></div>
    <div class="fld"><label>Jabatan</label><select id="aJab">${JABATAN_LIST.map(j=>`<option${a.jabatan===j?' selected':''}>${j}</option>`).join('')}</select></div>
    <div class="fld"><label>Status akun</label><select id="aSt">${['Aktif','Nonaktif'].map(s=>`<option${st===s?' selected':''}>${s}</option>`).join('')}</select></div>
    ${id?'':`<div class="fld"><label>Password awal (opsional)</label><input type="password" id="aPass" placeholder="Kosongkan untuk dibuatkan password sementara" autocomplete="new-password"></div>`}
  </div><div class="hint">Username hanya boleh huruf, angka, titik (.), garis bawah (_), atau tanda hubung (-), 3–30 karakter. Password disimpan sebagai hash bcrypt (<code>password_hash()</code> PHP), minimal 8 karakter. Kalau dikosongkan, server membuat password sementara acak yang ditampilkan sekali.</div><div id="ferr"></div></div>
  <div class="mf"><button class="btn" onclick="closeModal()">Batal</button><button class="btn pri" onclick="simpanAnggota('${id||''}')">Simpan</button></div>`);
  $('aNama').focus();
}
function simpanAnggota(id){
  if(!hak('cto'))return;
  const nama=$('aNama').value.trim(), user=$('aUser').value.trim().toLowerCase(), jabV=$('aJab').value, st=$('aSt').value;
  if(!nama)return err('Nama anggota wajib diisi.');
  if(!user)return err('Username wajib diisi.');
  if(!/^[a-z0-9._-]{3,30}$/.test(user))return err('Format username tidak valid (gunakan 3–30 karakter huruf/angka/./_/- tanpa spasi).');
  const dupNama=Object.keys(ANGGOTA).find(k=>k!==id&&ANGGOTA[k].nama.toLowerCase()===nama.toLowerCase());
  if(dupNama)return err(`${esc(ANGGOTA[dupNama].nama)} sudah terdaftar sebagai ${dupNama}.`);
  const dupUser=Object.keys(ANGGOTA).find(k=>k!==id&&(ANGGOTA[k].username||'').toLowerCase()===user);
  if(dupUser)return err(`Username @${esc(user)} sudah dipakai oleh ${esc(ANGGOTA[dupUser].nama)} (${dupUser}).`);
  const body={id:id||null,nama:nama,username:user,jabatan:jabV,status:st};
  if(!id){
    body.password=$('aPass')?$('aPass').value:'';
    if(body.password&&body.password.length<8)return err('Password awal minimal 8 karakter.');
  }
  kirim('anggota_simpan.php',body,j=>{
    afterChange(j.pesan);
    if(j.password_sementara)tampilPasswordSementara(nama,j.password_sementara);
    else closeModal();
  });
}
function tampilPasswordSementara(nama,pass){
  infoModal('Password sementara',`<p style="margin-top:0">Password sementara untuk <b>${esc(nama)}</b>:</p>
    <p><code style="font-size:16px;padding:6px 10px">${esc(pass)}</code></p>
    <div class="hint">Sampaikan langsung ke yang bersangkutan. Password ini hanya ditampilkan sekali; yang disimpan di database hanya hash bcrypt-nya.</div>`);
}
function resetPass(id){
  if(!hak('cto'))return;
  const a=ANGGOTA[id];
  confirmModal(`Reset Password · ${id}`,`Reset password akun <b>${esc(a.nama)} (@${esc(a.username)} · ${a.jabatan})</b>? Server akan membuat password sementara acak yang ditampilkan sekali, dan password lama tidak bisa dipakai lagi.`,
    ()=>kirim('anggota_reset.php',{id:id},j=>{afterChange(j.pesan);tampilPasswordSementara(a.nama,j.password_sementara);}),null,'Ya, Reset Password');
}

// ===================== 16. INISIALISASI =====================
// Logout lewat form POST di sidebar (logout.php), sesi disimpan di server.
document.querySelectorAll('.nav a[data-view]').forEach(function(a){a.addEventListener('click',function(e){e.preventDefault();if(location.hash==='#'+a.dataset.view)go(a.dataset.view);else location.hash=a.dataset.view;});});
window.addEventListener('hashchange',function(){go(location.hash.slice(1));});
$('sideToggle').addEventListener('click',function(){var app=$('app');if(window.innerWidth<=900){var o=app.classList.toggle('mob-open');this.setAttribute('aria-expanded',String(o));}else{var c=app.classList.toggle('collapsed');this.setAttribute('aria-expanded',String(!c));}});
$('sideBack').addEventListener('click',function(){$('app').classList.remove('mob-open');$('sideToggle').setAttribute('aria-expanded','false');});
document.querySelectorAll('.nav a').forEach(function(a){a.addEventListener('click',function(){if(window.innerWidth<=900){$('app').classList.remove('mob-open');$('sideToggle').setAttribute('aria-expanded','false');}});});
(async function mulai(){
  try { await muatData(); }
  catch (e) {
    infoModal('Data belum bisa dimuat', `<div class="msg w">${esc(e.message)}</div><p class="hint">Pastikan Apache dan PostgreSQL menyala, lalu muat ulang halaman. Cek juga <a href="cek_koneksi.php">halaman Cek Koneksi</a>.</p>`);
    return;
  }
  document.body.classList.remove('memuat');
  renderHeader();
  go(location.hash.slice(1)||'dashboard');
})();
// kembali ke tab ini: ambil data terbaru (misalnya setelah anggota lain menyimpan perubahan)
window.addEventListener('focus', function(){
  if(!$('modalRoot').innerHTML && TERAKHIR_MUAT && Date.now()-TERAKHIR_MUAT>30000) muatData().then(refresh).catch(function(){});
});
