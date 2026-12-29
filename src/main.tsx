import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

type Site = { name: string; image: string };
type User = { id: string; full_name?: string; phone: string; last_package: number; current_package: number; site_name?: string; site_image?: string };
type Payment = { id: string; user_id: string; package_no: number; amount: number; status: string; order_id?: string; phone?: string; customer_name?: string; created_at?: string };
type Announcement = { id: string; title: string; message: string; created_at: string };
type InstallPromptEvent = Event & { prompt: () => Promise<void> };
type PaymentPackage = { no: number; name: string; title: string; amount: number; description: string; features: string[] };

const SITES: Site[] = [
  ['1WINBET','1win.png'], ['SportyBet','sportybet.png'], ['BETWINNER','betwinner.png'], ['PREMIER Bet','premierbet.png'],
  ['Betpawa','betpawa.png'], ['WasafiBet','wasafibet.png'], ['BetKing','betking.png'], ['1XBet','1xbet.png'],
  ['Gwalabet','gwalabet.png'], ['Sportsbet','sportsbet.png'], ['Bet365','bet365.png'], ['sportpesa','sportpesa.png']
].map(([name,image]) => ({name,image:`/images/${image}`}));
const DOWNLOAD_PACKAGE: PaymentPackage = {no:4, name:'DOWNLOAD APP PAYMENT', title:'DOWNLOAD APP', amount:20000, description:'Pakua app kamili', features:['Full App Download','Live Odds']};
const PACKAGES: PaymentPackage[] = [
  {no:1, name:'APP ID PAYMENT', title:'LIPIA ACCESS', amount:5000, description:'Siku 7 Bure', features:['Full Predictor','Live Odds']},
  {no:2, name:'VPN SETUP PAYMENT', title:'VPN ACCESS', amount:8000, description:'LIPIA VPN CONFIGURATIONS', features:['Live Odds','Matumizi Bila Kikomo']},
  {no:3, name:'CONNECT APP PAYMENT', title:'🏆 CONNECT ACCOUNT', amount:12000, description:'Full Access', features:['Full Account Linking','Live Odds','VIP Support']},
  DOWNLOAD_PACKAGE
];
const api = async (url:string, body:unknown) => {
  const headers:Record<string,string>={'Content-Type':'application/json'};
  const token=localStorage.getItem('aviator_session'); if(token) headers['x-session-token']=token;
  const r = await fetch(url,{method:'POST',headers,body:JSON.stringify(body)});
  const raw = await r.text();
  let data:any = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { message: raw }; }
  if(!r.ok) throw Object.assign(new Error(data.message || data.error || `Request failed (${r.status})`),data);
  return data;
};
const money=(n:number)=>`TZS ${n.toLocaleString('en-TZ')}`;
const formatDateTime=(value?:string)=>{if(!value)return 'Tarehe haijulikani';const date=new Date(value);if(Number.isNaN(date.getTime()))return 'Tarehe haijulikani';return `${new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Africa/Dar_es_Salaam'}).format(date)} EAT`};
const normalizePhone=(v:string)=>{let p=v.replace(/\D/g,''); if(p.startsWith('00')) p=p.slice(2); if(p.startsWith('2550')) p='255'+p.slice(4); if(p.startsWith('0')) p='255'+p.slice(1); if(p.startsWith('255')) return p; return p.length===9?'255'+p:p;};

function App(){
  const [path,setPath]=useState(window.location.pathname);
  const [user,setUser]=useState<User|null>(()=>{try{return JSON.parse(localStorage.getItem('aviator_user')||'null')}catch{return null}});
  const [site,setSite]=useState<Site|null>(()=>{try{return JSON.parse(localStorage.getItem('aviator_site')||'null')}catch{return null}});
  const [loading,setLoading]=useState(false);
  const [installEvent,setInstallEvent]=useState<InstallPromptEvent|null>(null);
  const go=(p:string)=>{history.pushState({},'',p);setPath(p);window.scrollTo(0,0)};
  useEffect(()=>{const h=()=>setPath(window.location.pathname);addEventListener('popstate',h);return()=>removeEventListener('popstate',h)},[]);
  useEffect(()=>{
    const onBeforeInstall=(e:Event)=>{e.preventDefault();setInstallEvent(e as InstallPromptEvent)};
    const onInstalled=()=>setInstallEvent(null);
    addEventListener('beforeinstallprompt',onBeforeInstall);
    addEventListener('appinstalled',onInstalled);
    return()=>{removeEventListener('beforeinstallprompt',onBeforeInstall);removeEventListener('appinstalled',onInstalled)};
  },[]);
  const refreshUser=async(phone?:string)=>{
    if(!phone) return;
    const r=await api('/api/auth-login',{phone}); setUser(r.user); localStorage.setItem('aviator_user',JSON.stringify(r.user)); localStorage.setItem('aviator_session',r.token);
  };
  const selectSite=async(s:Site)=>{setSite(s);localStorage.setItem('aviator_site',JSON.stringify(s)); if(user){try{await api('/api/save-site',{user_id:user.id,site_name:s.name,site_image:s.image})}catch{}} go('/connecting')};
  const start=()=>go(user?'/sites':'/register');
  if(path==='/') return <Home onStart={start}/>;
  if(path==='/register') return <Register loading={loading} setLoading={setLoading} onDone={(u)=>{setUser(u);localStorage.setItem('aviator_user',JSON.stringify(u));go('/login')}} onLogin={()=>go('/login')}/>;
  if(path==='/login') return <Login loading={loading} setLoading={setLoading} onDone={(u)=>{setUser(u);localStorage.setItem('aviator_user',JSON.stringify(u));go('/sites')}} onRegister={()=>go('/register')}/>;
  if(path==='/sites') return <Sites sites={SITES} selected={site} onSelect={selectSite}/>;
  if(path==='/connecting') return <Connecting site={site} onDone={()=>go('/dashboard')}/>;
  if(path==='/package4') return <DownloadPage user={user} installEvent={installEvent} onInstallPrompted={()=>setInstallEvent(null)} onRefresh={refreshUser} onDashboard={()=>go('/dashboard')}/>;
  if(path.startsWith('/package')) return <PaymentPage user={user} packageNo={Number(path.replace('/package',''))||1} onBack={()=>go('/dashboard')} onRefresh={refreshUser}/>;
  if(path==='/dashboard') return <Dashboard user={user} site={site} onNext={async()=>{if(!user){go('/login');return} try{setLoading(true);const r=await api('/api/auth-login',{phone:user.phone});setUser(r.user);localStorage.setItem('aviator_user',JSON.stringify(r.user));localStorage.setItem('aviator_session',r.token);const next=Number(r.user.current_package||1);if(next>=1&&next<=4)go(`/package${next}`);else go('/dashboard')}catch{go('/login')}finally{setLoading(false)}}} />;
  if(path==='/control') return <Control/>;
  return <Home onStart={start}/>;
}

function Shell({children}:{children:React.ReactNode}){let stage=1;const routeStage=/^\/package([1-4])$/.exec(window.location.pathname);if(routeStage)stage=Number(routeStage[1]);else{try{const saved=JSON.parse(localStorage.getItem('aviator_user')||'null');const current=Number(saved?.current_package);if(current>=1&&current<=4)stage=current}catch{}}return <div className="app-shell"><div className="global-stage-progress"><StageProgress stage={stage}/></div>{children}</div>}
function Home({onStart}:{onStart:()=>void}){return <Shell><main className="home"><div className="home-glow"/><img className="home-logo" src="/images/aviator.png"/><h1>Aviator</h1><h2>Predictor</h2><p>Smart Predictions<br/>Better Chances</p><div className="red-line"/><img className="home-plane" src="/images/plane.png"/><button className="primary home-btn" onClick={onStart}>Start Now</button></main></Shell>}

function Register({onDone,onLogin,loading,setLoading}:{onDone:(u:User)=>void;onLogin:()=>void;loading:boolean;setLoading:(v:boolean)=>void}){
 const [fullName,setFullName]=useState(''); const [phone,setPhone]=useState('');
 const submit=async()=>{const name=fullName.trim().replace(/\s+/g,' ');const p=normalizePhone(phone);if(name.length<2)return alert('Weka jina lako kamili');if(!/^255[67]\d{8}$/.test(p))return alert('Weka namba sahihi ya simu, mfano 0712345678');try{setLoading(true);const r=await api('/api/auth-register',{full_name:name,phone:p});localStorage.setItem('aviator_session',r.token);onDone(r.user)}catch(e){alert((e as Error).message)}finally{setLoading(false)}};
 return <Shell><div className="auth-card"><img src="/images/aviator.png" className="auth-logo"/><h1>Jisajili</h1><p>Weka jina lako kamili na namba ya simu<br/>kuunda akaunti yako</p><input value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="Full Name" autoComplete="name"/><input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Namba ya simu (mfano 0712345678)" inputMode="tel" autoComplete="tel"/><button className="primary" disabled={loading} onClick={submit}>{loading?'Inasubiri...':'Jisajili'}</button><div className="auth-foot">Tayari una akaunti? <button onClick={onLogin}>Ingia</button></div></div></Shell>
}
function Login({onDone,onRegister,loading,setLoading}:{onDone:(u:User)=>void;onRegister:()=>void;loading:boolean;setLoading:(v:boolean)=>void}){
 const [phone,setPhone]=useState(''); const submit=async()=>{const p=normalizePhone(phone);try{setLoading(true);const r=await api('/api/auth-login',{phone:p});localStorage.setItem('aviator_session',r.token);onDone(r.user)}catch(e){alert((e as Error).message)}finally{setLoading(false)}};
 return <Shell><div className="auth-card"><img src="/images/aviator.png" className="auth-logo"/><h1>Ingia</h1><p>Weka namba yako ya simu</p><input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Namba ya simu" inputMode="tel"/><button className="primary" disabled={loading} onClick={submit}>{loading?'Inasubiri...':'Ingia'}</button><div className="auth-foot">Huna akaunti? <button onClick={onRegister}>Jisajili</button></div></div></Shell>
}
function Sites({sites,onSelect}:{sites:Site[];selected:Site|null;onSelect:(s:Site)=>void}){return <Shell><div className="site-page"><div className="page-head"><button className="back" onClick={()=>history.back()}>‹</button><div><h1>Chagua Betting Site</h1><p>Chagua tovuti yako ya kubeti</p></div></div><div className="site-grid">{sites.map(s=><button className="site-card" key={s.name} onClick={()=>onSelect(s)}><div className="site-img"><img src={s.image} alt={s.name}/></div><span>{s.name}</span></button>)}</div><button className="primary" disabled>Endelea</button></div></Shell>}
function Connecting({site,onDone}:{site:Site|null;onDone:()=>void}){useEffect(()=>{const t=setTimeout(onDone,2200);return()=>clearTimeout(t)},[]);return <Shell><div className="connecting"><div className="ring"><img src="/images/aviator.png"/></div><h1>Connecting to your site...</h1><p>Tafadhali subiri, tunaunganisha<br/>na tovuti yako ya kubeti.</p><div className="connect-site">{site&&<img src={site.image} alt=""/>}<b>{site?.name||''}</b></div></div></Shell>}
function StageProgress({stage}:{stage:number}){const current=Math.min(4,Math.max(1,Math.trunc(Number(stage)||1)));const colors=['#f04432','#ff9f1c','#d8c342','#35c979'];return <div className="stage-progress-track" role="progressbar" aria-label="Account progress" aria-valuemin={0} aria-valuemax={4} aria-valuenow={current}><span className="stage-progress-fill" style={{width:`${current*25}%`,backgroundColor:colors[current-1]}}/></div>}
function Dashboard({user,site,onNext}:{user:User|null;site:Site|null;onNext:()=>void}){return <Shell><div className="dashboard"><header className="dash-head"><div className="dash-brand"><img src="/images/aviator2.png" alt="Aviator"/><span>AVIATOR PRO PREDICTOR</span></div><div className="dash-actions"><button className="menu" aria-label="Menu">☰</button></div></header><div className="user-pill"><div className="avatar" aria-hidden="true">●</div><div><b>{user?.full_name||('+'+(user?.phone||''))}</b><small>+{user?.phone||''} · ● Connected</small></div></div><UserAnnouncements userId={user?.id}/><main className="predictor"><div className="signal-plane"><img src="/images/aviator-logo.jpg" alt="Ndege ya Aviator"/></div><div className="circle"><span>6.31x</span></div><button className="primary next-game-btn" onClick={onNext}>NEXT GAME<small className="next-game-hint">Gusa hapa kupata predictions</small></button></main><div className="connected-box"><small>Connected Site</small>{site&&<div><img src={site.image} alt={site.name}/><b>{site.name}</b></div>}</div><nav aria-label="Navigation"><button className="active" aria-current="page">⌂<span>Home</span></button><button>◷<span>History</span></button><button>♙<span>Profile</span></button></nav></div></Shell>}

function PaymentPage({user,packageNo,onBack,onRefresh}:{user:User|null;packageNo:number;onBack:()=>void;onRefresh:(phone?:string)=>Promise<void>}){
 const pkg=PACKAGES.find(x=>x.no===packageNo)||PACKAGES[0];
 const goToNextStage=(nextPackage:number)=>setTimeout(()=>location.replace(nextPackage>=1&&nextPackage<=4?`/package${nextPackage}`:'/dashboard'),350);
 return <Shell><div className="pay-page"><button className="back" onClick={onBack}>‹</button><div className={pkg.no===2?'pay-card vpn-pay-card':'pay-card'}><div className="pay-title">{pkg.name}</div><div className="package-official">🔥 OFFICIAL PASS</div><h2 className="package-title">{pkg.title}</h2><div className="price">{money(pkg.amount)}</div><p className="package-description">{pkg.description}</p><div className="package-features">{pkg.features.map((feature:string)=><span key={feature}>✓ {feature}</span>)}</div><PaymentForm pkg={pkg} user={user} onRefresh={onRefresh} onSuccess={goToNextStage}/></div></div></Shell>
}

function PaymentForm({pkg,user,onRefresh,onSuccess}:{pkg:PaymentPackage;user:User|null;onRefresh:(phone?:string)=>Promise<void>;onSuccess:(nextPackage:number)=>void}){
 const [phone,setPhone]=useState(user?.phone||''); const [status,setStatus]=useState<'idle'|'waiting'|'success'|'cancelled'|'failed'>('idle'); const [orderId,setOrderId]=useState(''); const [busy,setBusy]=useState(false); const [provider,setProvider]=useState(''); const [gateway,setGateway]=useState<'dalipay'|'splashpay'|'noripesa'|'settlopay'|null>(null); const [gatewayMessage,setGatewayMessage]=useState(''); const [paymentAttempts,setPaymentAttempts]=useState(0); const [warningOpen,setWarningOpen]=useState(false); const [warningAcknowledged,setWarningAcknowledged]=useState(false);
 useEffect(()=>{if(user?.phone)setPhone(user.phone)},[user?.phone]);
 useEffect(()=>{let active=true;fetch('/api/payment-provider').then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.message||'Imeshindikana kupata mtoa huduma');return data}).then(data=>{if(active&&['dalipay','splashpay','noripesa','settlopay'].includes(data.provider))setGateway(data.provider)}).catch(error=>{if(active)setGatewayMessage(error instanceof Error?error.message:'Imeshindikana kupata mtoa huduma wa malipo')});return()=>{active=false}},[]);
 useEffect(()=>{if(!warningOpen)return;const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape')setWarningOpen(false)};addEventListener('keydown',onKey);return()=>removeEventListener('keydown',onKey)},[warningOpen]);
 useEffect(()=>{if(!orderId)return; const timer=setInterval(async()=>{try{const r=await api('/api/payment-status',{order_id:orderId}); const s=String(r.payment_status||'').toUpperCase(); if(s==='SUCCESS'){clearInterval(timer);setStatus('success');setPaymentAttempts(0);setWarningOpen(false);if(user?.phone){try{await onRefresh(user.phone)}catch{}};onSuccess(Number(r.next_package||pkg.no+1))} else if(['CANCEL','CANCELED','CANCELLED','USERCANCELLED','USER_CANCELLED'].includes(s)){clearInterval(timer);setOrderId('');setStatus('cancelled')} else if(['REJECTED','FAILED'].includes(s)){clearInterval(timer);setOrderId('');setStatus('failed')}}catch{}},2000);return()=>clearInterval(timer)},[orderId]);
 const pay=async()=>{const nextAttempt=paymentAttempts+1;setPaymentAttempts(nextAttempt);if(nextAttempt>=2&&!warningAcknowledged)setWarningOpen(true);try{setBusy(true);setStatus('idle');const r=await api('/api/payment-create',{user_id:user?.id,package_no:pkg.no,phone:normalizePhone(phone),provider:gateway==='dalipay'?provider:undefined,amount:pkg.amount});setOrderId(r.order_id);setStatus('waiting')}catch(e){const error=e as Error&{next_package?:number};if(Number.isInteger(error.next_package)&&Number(error.next_package)>=1&&Number(error.next_package)<=4){onSuccess(Number(error.next_package));return}alert(error.message)}finally{setBusy(false)}};
 return <>{gateway==='dalipay'&&<><label htmlFor="payment-provider">Mtandao wa malipo</label><select id="payment-provider" value={provider} disabled={busy||status==='waiting'} onChange={e=>setProvider(e.target.value)}><option value="" disabled>Chagua mtandao</option><option value="Mpesa">M-Pesa</option><option value="Tigo">Mixx by Yas / Tigo Pesa</option><option value="Airtel">Airtel Money</option><option value="Halopesa">HaloPesa</option><option value="Azampesa">AzamPesa</option></select></>}{gateway&&gateway!=='dalipay'?<p role="status">Malipo yatasindikwa kupitia {gateway==='noripesa'?'Noripesa':gateway==='settlopay'?'Settlo Pay':'SplashPay'}; mtandao utachaguliwa kwa namba yako.</p>:null}{!gateway&&<p role="status">{gatewayMessage||'Inapakia mtoa huduma wa malipo...'}</p>}<p role="note" style={{color:'#ff2e4d',fontWeight:700,textAlign:'center',margin:'0 0 10px'}}>Hakikisha Namba Uliyoweka ina Salio la kutosha kabla ya Kugusa Lipa sasa</p><label htmlFor="payment-phone">Namba yenye salio</label><input id="payment-phone" disabled={busy||status==='waiting'} value={phone} onChange={e=>setPhone(e.target.value)} inputMode="tel" placeholder="0712345678"/><button className="primary" disabled={busy||status==='waiting'||!gateway||(gateway==='dalipay'&&!provider)} onClick={pay}>{status==='waiting'?'Inasubiri uthibitisho...':busy?'Inaanzisha...':`LIPA TSh ${pkg.amount.toLocaleString('en-US')}`}</button>{status==='waiting'&&<div className="waiting"><div className="mini-ring"/> <b>Inasubiri uthibitisho...</b><span>Thibitisha ombi kwenye simu yako.</span></div>}{status==='success'&&<div className="success">Malipo yamefanikiwa. Tunaendelea...</div>}{status==='cancelled'&&<div className="cancel">Malipo yameghairiwa. Utabaki kwenye hatua hii.</div>}{status==='failed'&&<div className="cancel">Malipo hayakukamilika. Jaribu tena.</div>}<div className="warning-modal-backdrop" hidden={!warningOpen}><section className="warning-modal" role="alertdialog" aria-modal="true" aria-labelledby="payment-warning-title" aria-describedby="payment-warning-message"><h2 id="payment-warning-title" aria-label="WARNING ⚠️">WARNING <span className="warning-symbol" aria-hidden="true">!</span></h2><p id="payment-warning-message">UMEPUSH ZAIDI YA MARA MBILI BILA KULIPIA. HAKIKISHA NAMBA ULIYOWEKA INA SALIO LA KUTOSHA KABLA YA KUGUSA LIPA SASA. UKIENDELEA KUGUSA BILA KULIPIA UTAFUNGIWA KUTUMIA APP HII.</p><button type="button" className="primary" onClick={()=>{setWarningAcknowledged(true);setWarningOpen(false)}}>Nimeelewa</button></section></div></>
}

function DownloadPage({user,installEvent,onInstallPrompted,onRefresh,onDashboard}:{user:User|null;installEvent:InstallPromptEvent|null;onInstallPrompted:()=>void;onRefresh:(phone?:string)=>Promise<void>;onDashboard:()=>void}){
 const [dialogOpen,setDialogOpen]=useState(false);
 const [unlocked,setUnlocked]=useState(false);
 useEffect(()=>{
   if(!dialogOpen)return;
   const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setDialogOpen(false)};
   addEventListener('keydown',onKey);
   return()=>removeEventListener('keydown',onKey);
 },[dialogOpen]);
 const installApp=async()=>{
   if(!installEvent){alert('Ili kudownload app: fungua menu ya browser (⋮) kisha chagua "Install app" au "Add to Home screen". Kwenye iPhone bonyeza Share kisha "Add to Home Screen".');return}
   await installEvent.prompt();
   onInstallPrompted();
 };
 const handleDownloadClick=()=>{if(unlocked)installApp();else setDialogOpen(true)};
 return <Shell><main className="download-page"><h1>DOWNLOAD AVIATOR PREDICTOR PRO</h1><section className="final-stage-message" aria-live="polite"><div className="balloon-bunch" aria-hidden="true"><span className="balloon balloon-red"/><span className="balloon balloon-orange"/><span className="balloon balloon-green"/></div><p>{unlocked?'Malipo yamekamilika! Gusa DOWNLOAD APP kupakua app.':'Hongera! Umefika hatua ya mwisho. Gusa DOWNLOAD kukamilisha malipo, kisha kupakua app.'}</p></section><button className="primary download-cta" onClick={handleDownloadClick}>DOWNLOAD</button><button className="ghost-btn" onClick={onDashboard}>Rudi Dashboard</button><div className="modal-backdrop" hidden={!dialogOpen} onClick={()=>setDialogOpen(false)}><section className="modal-panel" role="dialog" aria-modal="true" aria-labelledby="download-payment-title" onClick={e=>e.stopPropagation()}><div className="modal-head"><h2 id="download-payment-title">{DOWNLOAD_PACKAGE.name}</h2><button className="modal-close" aria-label="Funga" onClick={()=>setDialogOpen(false)}>×</button></div>{unlocked?<div className="download-ready"><p>Malipo yamefanikiwa. Sasa unaweza kudownload app.</p><button className="primary" onClick={installApp}>DOWNLOAD APP</button></div>:<div className="pay-card modal-form"><div className="price">{money(DOWNLOAD_PACKAGE.amount)}</div><PaymentForm pkg={DOWNLOAD_PACKAGE} user={user} onRefresh={onRefresh} onSuccess={()=>setUnlocked(true)}/></div>}</section></div></main></Shell>
}

type PaymentGateway = 'dalipay'|'splashpay'|'noripesa'|'settlopay';
const PROVIDER_LABELS:Record<PaymentGateway,string> = {dalipay:'Dalipay',splashpay:'SplashPay',noripesa:'Noripesa',settlopay:'Settlo Pay'};
function PaymentProviderSwitch({adminKey}:{adminKey:string}){
 const [provider,setProvider]=useState<PaymentGateway|''>('');
 const [selectedProvider,setSelectedProvider]=useState<PaymentGateway|''>('');
 const [availability,setAvailability]=useState({splashpay:false,noripesa:false,settlopay:false});
 const [busy,setBusy]=useState(false);
 const applyResponse=(result:any)=>{setProvider(result.provider);setSelectedProvider(result.provider);setAvailability({splashpay:Boolean(result.splashpay_configured),noripesa:Boolean(result.noripesa_configured),settlopay:Boolean(result.settlopay_configured)})};
 const readProvider=async()=>{try{setBusy(true);applyResponse(await api('/api/payment-provider',{key:adminKey}))}catch(e){alert((e as Error).message)}finally{setBusy(false)}};
 const switchProvider=async()=>{if(!selectedProvider)return;try{setBusy(true);applyResponse(await api('/api/payment-provider',{key:adminKey,provider:selectedProvider}))}catch(e){alert((e as Error).message)}finally{setBusy(false)}};
 return <section className="provider-switch" aria-label="Mtoa huduma wa malipo">
  <p>Mtoa huduma wa sasa: <b>{provider?PROVIDER_LABELS[provider]:'Bofya Angalia'}</b></p>
  <div className="provider-actions">
   <button type="button" className="ghost-btn" onClick={readProvider} disabled={busy||!adminKey}>Angalia</button>
   <label className="sr-only" htmlFor="active-payment-provider">Chagua mtoa huduma wa malipo</label>
   <select id="active-payment-provider" value={selectedProvider} onChange={event=>setSelectedProvider(event.target.value as PaymentGateway| '')} disabled={busy||!adminKey}>
    <option value="" disabled>Chagua mtoa huduma</option>
    <option value="dalipay">Dalipay</option>
    <option value="splashpay">SplashPay{availability.splashpay?'':' (API haijawekwa)'}</option>
    <option value="noripesa">Noripesa{availability.noripesa?'':' (API key haijawekwa)'}</option>
    <option value="settlopay">Settlo Pay{availability.settlopay?'':' (API key haijawekwa)'}</option>
   </select>
   <button type="button" className="primary" onClick={switchProvider} disabled={busy||!adminKey||!selectedProvider||selectedProvider===provider||(selectedProvider==='splashpay'&&!availability.splashpay)||(selectedProvider==='noripesa'&&!availability.noripesa)||(selectedProvider==='settlopay'&&!availability.settlopay)}>Weka mtoa huduma</button>
  </div>
 </section>;
}
type SearchedUser = { id: string | number; full_name?: string | null; phone?: string | null; blocked: boolean };

function PhoneBlockPanel({adminKey}:{adminKey:string}){
  const [query,setQuery]=useState('');
  const [users,setUsers]=useState<SearchedUser[]>([]);
  const [phone,setPhone]=useState('');
  const [blocked,setBlocked]=useState<{phone:string}[]>([]);
  const [busy,setBusy]=useState(false);
  const loadBlocked=async()=>{try{const r=await api('/api/admin-phone-block',{key:adminKey,action:'list'});setBlocked(r.phones||[])}catch(e){alert((e as Error).message)}};
  const searchUsers=async()=>{try{setBusy(true);const r=await api('/api/admin-user-search',{key:adminKey,query:query.trim()});setUsers(r.users||[])}catch(e){alert((e as Error).message)}finally{setBusy(false)}};
  const changeBlock=async(action:'block'|'unblock',target:string)=>{try{setBusy(true);await api('/api/admin-phone-block',{key:adminKey,action,phone:target});if(action==='block')setPhone('');await loadBlocked();if(users.length)await searchUsers()}catch(e){alert((e as Error).message)}finally{setBusy(false)}};
  return <section className="provider-switch" aria-label="Tafuta na zuia watumiaji">
    <p>Tafuta mtumiaji: <b>Jina au namba</b></p>
    <form className="provider-actions" onSubmit={e=>{e.preventDefault();if(query.trim())searchUsers()}}>
      <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Jina au namba ya simu" aria-label="Tafuta kwa jina au namba"/>
      <button type="submit" className="ghost-btn" disabled={busy||!adminKey||!query.trim()}>Tafuta</button>
    </form>
    {users.map(u=>{const p=u.phone??'';return <div className="row" key={String(u.id)}><span>{u.full_name||'Jina halipo'}<br/>{p||'Namba haipo'}{u.blocked?' (Imezuiwa)':''}</span>{p&&(u.blocked?<button type="button" onClick={()=>changeBlock('unblock',p)} disabled={busy}>Ondoa ban</button>:<button type="button" className="primary" onClick={()=>changeBlock('block',p)} disabled={busy}>Ban</button>)}</div>})}
    <p>Zuia namba ya simu: <b>Ban</b></p>
    <input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Namba ya kuzuia (mfano 0712345678)" inputMode="tel" aria-label="Namba ya kuzuia"/>
    <div className="provider-actions">
      <button type="button" className="ghost-btn" onClick={loadBlocked} disabled={busy||!adminKey}>Onyesha zilizozuiwa</button>
      <button type="button" className="primary" onClick={()=>changeBlock('block',phone)} disabled={busy||!adminKey||!phone.trim()}>Ban</button>
    </div>
    {blocked.map(b=><div className="row" key={b.phone}><span>{b.phone}</span><button type="button" onClick={()=>changeBlock('unblock',b.phone)} disabled={busy}>Ondoa ban</button></div>)}
  </section>;
}
function Control(){const [key,setKey]=useState('');const [rows,setRows]=useState<Payment[]>([]);const load=async()=>{try{const r=await api('/api/payment-list',{key});setRows(r.payments||[])}catch(e){alert((e as Error).message)}};const mark=async(id:string)=>{try{await api('/api/payment-admin',{key,payment_id:id});await load()}catch(e){alert((e as Error).message)}};return <Shell><div className="control"><h1>Payment Control</h1><PaymentProviderSwitch adminKey={key}/><input placeholder="Control key" value={key} onChange={e=>setKey(e.target.value)}/><button className="primary" onClick={load}>Open</button><AdminAnnouncementPanel adminKey={key}/><div className="table">{rows.map(r=><div className="row" key={r.id}><span>{r.customer_name || 'Jina halipo'}<br/>{r.phone || 'Namba haipo'}<br/>Package {r.package_no}<br/>{money(r.amount)}<small className="payment-time">{formatDateTime(r.created_at)}</small></span><b>{r.status}</b><button onClick={()=>mark(r.id)}>Mark Paid</button></div>)}</div><PhoneBlockPanel adminKey={key}/></div></Shell>}

type AnnouncementUser = { id: string | number; full_name?: string | null; phone?: string | null };
function AdminAnnouncementPanel({adminKey}:{adminKey:string}){const [query,setQuery]=useState('');const [users,setUsers]=useState<AnnouncementUser[]>([]);const [selected,setSelected]=useState<AnnouncementUser|null>(null);const [title,setTitle]=useState('');const [message,setMessage]=useState('');const [feedback,setFeedback]=useState('');const [busy,setBusy]=useState(false);const search=async()=>{if(!adminKey.trim()){setFeedback('Weka control key kwanza.');return}if(!query.trim()){setFeedback('Tafuta mtumiaji kwa jina au namba ya simu.');return}setBusy(true);setFeedback('');setSelected(null);try{const result=await api('/api/admin-user-search',{key:adminKey,query});setUsers(result.users||[]);if(!result.users?.length)setFeedback('Hakuna mtumiaji aliyepatikana.')}catch(e){setFeedback((e as Error).message)}finally{setBusy(false)}};const send=async(event:React.FormEvent)=>{event.preventDefault();if(!selected)return;setBusy(true);setFeedback('');try{await api('/api/admin-announcement',{key:adminKey,user_id:selected.id,title,message});setFeedback(`Tangazo limetumwa kwa ${selected.full_name||selected.phone||'mtumiaji'}.`);setTitle('');setMessage('')}catch(e){setFeedback((e as Error).message)}finally{setBusy(false)}};return <section className="admin-announcement"><h2>Tuma tangazo kwa mtumiaji</h2><label htmlFor="announcement-user-search">Tafuta mtumiaji kwa jina au simu</label><div className="announcement-search"><input id="announcement-user-search" value={query} onChange={event=>{setQuery(event.target.value);setSelected(null);setUsers([])}} placeholder="Jina au namba ya simu"/><button type="button" className="ghost-btn" disabled={busy} onClick={search}>Tafuta</button></div>{users.length>0&&<div className="announcement-user-results">{users.map(user=><button type="button" key={user.id} onClick={()=>{setSelected(user);setUsers([]);setFeedback('')}}>{user.full_name||'Jina halipo'} · {user.phone||'Namba haipo'}</button>)}</div>}{selected&&<p className="announcement-recipient">Linatumwa kwa: <strong>{selected.full_name||selected.phone}</strong></p>}<form onSubmit={send}><label htmlFor="announcement-title">Kichwa cha tangazo</label><input id="announcement-title" value={title} onChange={event=>setTitle(event.target.value)} maxLength={120} required/><label htmlFor="announcement-message">Ujumbe</label><textarea id="announcement-message" value={message} onChange={event=>setMessage(event.target.value)} maxLength={2000} rows={4} required/><button className="primary" type="submit" disabled={busy||!selected}>{busy?'Inatuma...':'Tuma tangazo'}</button></form><p className="announcement-feedback" role="status" aria-live="polite">{feedback}</p></section>}

function UserAnnouncements({userId}:{userId?:string}){const [items,setItems]=useState<Announcement[]>([]);useEffect(()=>{let active=true;if(!userId){setItems([]);return()=>{active=false}}api('/api/user-announcements',{}).then(result=>{if(active)setItems(Array.isArray(result.announcements)?result.announcements:[])}).catch(()=>{if(active)setItems([])});return()=>{active=false}},[userId]);if(!items.length)return null;return <section className="user-announcements" aria-label="Matangazo yako"><h2>Tangazo kwa ajili yako</h2>{items.map(item=><article className="user-announcement" key={item.id}><div className="user-announcement-heading"><h3>{item.title}</h3><time dateTime={item.created_at}>{formatDateTime(item.created_at)}</time></div><p>{item.message}</p></article>)}</section>}

createRoot(document.getElementById('root')!).render(<App/>);
