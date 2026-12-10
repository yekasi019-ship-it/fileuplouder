import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { CloudUpload, ShieldCheck, Zap, FileText, LogIn, LogOut, Copy, Trash2, Flag, LayoutDashboard, CheckCircle2, Clock3, Menu, X } from 'lucide-react';

const fmt = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n/1024).toFixed(1)} KB` : `${(n/1048576).toFixed(1)} MB`;
const statusText = {pending:'در انتظار بررسی', approved:'تأیید شده', rejected:'رد شده'};

export default function App() {
  const [session,setSession] = useState(null), [email,setEmail] = useState(''), [password,setPassword] = useState('');
  const [files,setFiles] = useState([]), [reports,setReports] = useState([]), [busy,setBusy] = useState(false);
  const [message,setMessage] = useState(''), [tab,setTab] = useState('upload'), [mobile,setMobile] = useState(false);
  const [isAdmin,setIsAdmin] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({data}) => setSession(data.session));
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => { if(session) loadData(); else {setFiles([]);setReports([]);setIsAdmin(false);} }, [session]);
  async function loadData() {
    const {data:userData} = await supabase.from('profiles').select('role').eq('id',session.user.id).maybeSingle();
    const admin = userData?.role === 'admin'; setIsAdmin(admin);
    const q = supabase.from('files').select('*').order('created_at',{ascending:false}).limit(50);
    const {data,error} = await (admin ? q : q.eq('owner_id',session.user.id));
    if(error) setMessage(error.message); else setFiles(data || []);
    if(admin) { const r = await supabase.from('reports').select('*, files(original_name)').order('created_at',{ascending:false}).limit(100); setReports(r.data || []); }
  }
  async function signIn(e) {
    e.preventDefault(); if(!supabase) return setMessage('ابتدا تنظیمات Supabase را در فایل .env وارد کنید.');
    setBusy(true); const {error} = await supabase.auth.signInWithPassword({email,password}); setBusy(false);
    setMessage(error ? error.message : 'با موفقیت وارد شدید.');
  }
  async function signUp() {
    if(!supabase) return setMessage('ابتدا تنظیمات Supabase را وارد کنید.');
    setBusy(true); const {error} = await supabase.auth.signUp({email,password}); setBusy(false);
    setMessage(error ? error.message : 'حساب ساخته شد. در صورت فعال بودن تأیید ایمیل، ایمیل خود را بررسی کنید.');
  }
  async function upload(e) {
    const file = e.target.files?.[0]; e.target.value = ''; if(!file) return;
    if(!session) return setMessage('برای آپلود ابتدا وارد حساب شوید.');
    if(file.size > 50*1024*1024) return setMessage('حداکثر حجم مجاز این نسخه ۵۰ مگابایت است.');
    setBusy(true); setMessage('');
    const safeName = `${crypto.randomUUID()}-${file.name.replace(/[^\w.\-() ]/g,'_')}`;
    const path = `${session.user.id}/${safeName}`;
    const {error:upErr} = await supabase.storage.from('private-files').upload(path,file,{upsert:false});
    if(upErr) {setBusy(false);return setMessage(upErr.message);}
    const {error:dbErr} = await supabase.from('files').insert({owner_id:session.user.id,storage_path:path,original_name:file.name,mime_type:file.type || 'application/octet-stream',size_bytes:file.size,status:'pending'});
    setBusy(false);
    if(dbErr) { await supabase.storage.from('private-files').remove([path]); return setMessage(dbErr.message); }
    setMessage('فایل بارگذاری شد و تا پایان بررسی در دسترس دانلود نیست.'); loadData();
  }
  async function downloadFile(row) {
    const {data,error} = await supabase.functions.invoke('signed-download',{body:{file_id:row.id}});
    if(error || !data?.url) return setMessage(error?.message || data?.error || 'ساخت لینک دانلود ناموفق بود.');
    window.open(data.url,'_blank','noopener,noreferrer');
  }
  async function reportFile(row) {
    const reason = prompt('دلیل گزارش را بنویسید:'); if(!reason?.trim()) return;
    const {error} = await supabase.from('reports').insert({file_id:row.id,reporter_id:session.user.id,reason:reason.trim()});
    setMessage(error ? error.message : 'گزارش شما ثبت شد.');
  }
  async function moderate(row,status) {
    const {error} = await supabase.from('files').update({status}).eq('id',row.id);
    setMessage(error ? error.message : 'وضعیت فایل تغییر کرد.'); loadData();
  }
  async function deleteFile(row) {
    if(!confirm('این فایل حذف شود؟')) return;
    const {error} = await supabase.storage.from('private-files').remove([row.storage_path]);
    if(error) return setMessage(error.message);
    const result = await supabase.from('files').delete().eq('id',row.id);
    setMessage(result.error ? result.error.message : 'فایل حذف شد.'); loadData();
  }
  async function banUser(owner) {
    if(!confirm('این کاربر مسدود شود؟')) return;
    const {error} = await supabase.from('profiles').update({banned:true}).eq('id',owner);
    setMessage(error ? error.message : 'کاربر مسدود شد.'); loadData();
  }
  async function signOut(){await supabase.auth.signOut();setMessage('از حساب خارج شدید.');}
  const myFiles = isAdmin ? files : files;

  return <div className="app">
    <header className="topbar"><a className="brand" href="#"><span className="brand-icon"><CloudUpload/></span><span>FileUploader</span></a>
      <button className="mobile-toggle" onClick={()=>setMobile(!mobile)} aria-label="منو">{mobile?<X/>:<Menu/>}</button>
      <nav className={mobile?'nav open':'nav'}><button onClick={()=>{setTab('upload');setMobile(false)}}>خانه</button><button onClick={()=>{setTab('files');setMobile(false)}}>فایل‌های من</button>{isAdmin&&<button onClick={()=>{setTab('admin');setMobile(false)}}>پنل مدیریت</button>}<a href="#features">امکانات</a></nav>
      <div className="auth-actions">{session?<button className="btn btn-outline" onClick={signOut}><LogOut size={17}/> خروج</button>:<button className="btn btn-outline" onClick={()=>document.getElementById('login')?.scrollIntoView({behavior:'smooth'})}><LogIn size={17}/> ورود</button>}</div>
    </header>
    <main>
      <section className="hero">
        <div className="hero-copy"><span className="eyebrow"><ShieldCheck size={16}/> اشتراک‌گذاری امن فایل</span><h1>فایل‌هایت را <em>امن</em> آپلود کن!</h1><p>سریع، ساده و مطمئن. فایل‌هایت را بارگذاری کن و پس از بررسی، لینک دانلود امن دریافت کن.</p>
          <div className="hero-buttons"><button className="btn btn-primary" onClick={()=>document.getElementById('upload-box')?.scrollIntoView({behavior:'smooth'})}><CloudUpload size={18}/> شروع آپلود</button><a className="btn btn-light" href="#features">بیشتر بدانید</a></div>
          <div className="trust"><span><ShieldCheck/> فضای خصوصی</span><span><Zap/> لینک موقت</span></div>
        </div>
        <div className="hero-art"><div className="cloud-card"><div className="cloud-icon"><CloudUpload size={55}/></div><b>آپلود هوشمند فایل</b><span>فایل شما ابتدا بررسی می‌شود</span><div className="fake-progress"><i/></div><small>محیط امن ذخیره‌سازی</small></div><div className="float-check"><CheckCircle2/> محافظت‌شده</div></div>
      </section>

      {!session && <section className="login-card" id="login"><div><h2>ورود یا ساخت حساب</h2><p>برای بارگذاری و مدیریت فایل‌ها وارد شوید.</p></div><form onSubmit={signIn}><input type="email" placeholder="ایمیل" value={email} onChange={e=>setEmail(e.target.value)} required/><input type="password" placeholder="رمز عبور (حداقل ۶ کاراکتر)" value={password} onChange={e=>setPassword(e.target.value)} minLength="6" required/><div className="form-buttons"><button className="btn btn-primary" disabled={busy}>ورود</button><button type="button" className="btn btn-light" onClick={signUp} disabled={busy}>ساخت حساب</button></div></form></section>}

      <section className="upload-section" id="upload-box"><div className="section-heading"><span className="eyebrow">شروع کنید</span><h2>آپلود فایل</h2><p>فایل را انتخاب کنید؛ پس از اسکن و تأیید مدیر قابل دانلود می‌شود.</p></div>
        <label className="dropzone"><input type="file" onChange={upload} disabled={busy || !session}/><span className="upload-round"><CloudUpload size={34}/></span><b>{busy?'در حال پردازش...':'فایل خود را اینجا انتخاب کنید'}</b><span>یا برای انتخاب کلیک کنید</span><small>حداکثر حجم: ۵۰ مگابایت · ذخیره‌سازی خصوصی</small></label>
        {message&&<div className="notice" role="status">{message}</div>}
      </section>

      <section className="data-section">
        <div className="section-heading row-heading"><div><span className="eyebrow">{tab==='admin'?'مدیریت':'حساب کاربری'}</span><h2>{tab==='admin'?'پنل مدیریت':tab==='files'?'فایل‌های من':'آخرین فایل‌ها'}</h2></div>
          <div className="tabs"><button className={tab==='files'?'active':''} onClick={()=>setTab('files')}>فایل‌ها</button>{isAdmin&&<button className={tab==='admin'?'active':''} onClick={()=>setTab('admin')}>گزارش‌ها و نظارت</button>}</div>
        </div>
        {!session?<p className="empty">برای مشاهده فایل‌ها ابتدا وارد حساب شوید.</p>:tab==='admin'&&!isAdmin?<p className="empty">دسترسی مدیر لازم است.</p>:tab==='admin'?<div className="admin-grid"><div className="panel"><h3>فایل‌ها برای بررسی</h3>{files.map(f=><div className="file-row" key={f.id}><FileText/><div className="file-info"><b>{f.original_name}</b><small>{statusText[f.status]} · {fmt(f.size_bytes)}</small></div><button title="تأیید" onClick={()=>moderate(f,'approved')}><CheckCircle2/></button><button title="رد" onClick={()=>moderate(f,'rejected')}><X/></button><button title="حذف" onClick={()=>deleteFile(f)}><Trash2/></button><button title="مسدودسازی صاحب فایل" onClick={()=>banUser(f.owner_id)}>مسدود</button></div>)}</div><div className="panel"><h3>گزارش کاربران</h3>{reports.length===0&&<p className="empty">گزارشی ثبت نشده است.</p>}{reports.map(r=><div className="report" key={r.id}><b>{r.files?.original_name||'فایل'}</b><p>{r.reason}</p><small>{new Date(r.created_at).toLocaleString('fa-IR')}</small></div>)}</div></div>:<div className="panel">{myFiles.length===0?<p className="empty">هنوز فایلی بارگذاری نکرده‌اید.</p>:myFiles.map(f=><div className="file-row" key={f.id}><FileText/><div className="file-info"><b>{f.original_name}</b><small>{fmt(f.size_bytes)} · {statusText[f.status]||f.status}</small></div>{f.status==='approved'&&<button title="دانلود" onClick={()=>downloadFile(f)}><Copy/></button>}<button title="گزارش فایل" onClick={()=>reportFile(f)}><Flag/></button>{(isAdmin||f.owner_id===session.user.id)&&<button title="حذف" onClick={()=>deleteFile(f)}><Trash2/></button>}</div>)}</div>}
      </section>

      <section className="features" id="features"><div className="section-heading"><span className="eyebrow">چرا FileUploader؟</span><h2>امکانات کاربردی و امن</h2></div><div className="feature-grid"><article><ShieldCheck/><h3>امنیت بالا</h3><p>فایل‌ها در فضای خصوصی نگهداری می‌شوند و دانلود فقط با لینک موقت انجام می‌شود.</p></article><article><Zap/><h3>سریع و ساده</h3><p>رابط کاربری سبک و واکنش‌گرا برای موبایل، تبلت و رایانه.</p></article><article><LayoutDashboard/><h3>پنل مدیریت</h3><p>بررسی گزارش‌ها، تأیید یا رد فایل‌ها و مدیریت کاربران.</p></article></div></section>
    </main>
    <footer><a className="brand" href="#"><span className="brand-icon"><CloudUpload/></span>FileUploader</a><span>© ۲۰۲۶ · تمامی حقوق محفوظ است</span></footer>
  </div>;
}