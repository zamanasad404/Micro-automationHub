let deferredPrompt;
const installBtn = document.getElementById('btnInstall');
window.addEventListener('beforeinstallprompt', (e)=>{ e.preventDefault(); deferredPrompt=e; installBtn.hidden=false; });
installBtn?.addEventListener('click', async ()=>{ if(!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; installBtn.hidden=true; });
if('serviceWorker' in navigator){ window.addEventListener('load', ()=> navigator.serviceWorker.register('./sw.js').catch(console.error)); }

const PLAN_LEVELS = { free:0, starter:1, growth:2, enterprise:3 };
const planBadge = document.getElementById('planBadge');
function getPlan(){ try{ return JSON.parse(localStorage.getItem('plan')) || {name:'free',level:0,subscriptionId:null}; }catch{ return {name:'free',level:0,subscriptionId:null}; } }
function setPlan(name, subscriptionId=null){ const level=PLAN_LEVELS[name]??0; const p={name,level,subscriptionId}; localStorage.setItem('plan', JSON.stringify(p)); planBadge.textContent='Plan: '+name.charAt(0).toUpperCase()+name.slice(1); applyPlanLocks(); }
function requirePlan(lvl){ return getPlan().level >= lvl; }
function applyPlanLocks(){ const lockStarter = !requirePlan(PLAN_LEVELS.starter); document.querySelectorAll('[data-lock="starter"]').forEach(el=> el.classList.toggle('plan-locked', lockStarter)); }

let idleTimer; function resetIdle(){ clearTimeout(idleTimer); idleTimer=setTimeout(lockVault, 10*60*1000); }
;['click','keydown','mousemove','touchstart'].forEach(evt => document.addEventListener(evt, resetIdle));

const vaultOverlay=document.getElementById('vaultOverlay');
const vaultTitle=document.getElementById('vaultTitle');
const vaultDesc=document.getElementById('vaultDesc');
const pass1=document.getElementById('pass1');
const pass2=document.getElementById('pass2');
const passUnlock=document.getElementById('passUnlock');
const btnVaultConfirm=document.getElementById('vaultConfirm');
let derived=null;

async function showCreatePassphrase(){ vaultTitle.textContent='Create vault passphrase'; vaultDesc.textContent='This passphrase encrypts your data on this device. Do not lose it.'; document.getElementById('vaultNewFields').style.display='flex'; document.getElementById('vaultUnlockField').style.display='none'; vaultOverlay.style.display='block'; }
async function showUnlock(){ vaultTitle.textContent='Unlock vault'; vaultDesc.textContent='Enter your passphrase to decrypt data.'; document.getElementById('vaultNewFields').style.display='none'; document.getElementById('vaultUnlockField').style.display='flex'; vaultOverlay.style.display='block'; passUnlock.focus(); }
async function hideVault(){ vaultOverlay.style.display='none'; pass1.value=pass2.value=passUnlock.value=''; }
async function lockVault(){ await DB.setVaultKey(null); document.body.setAttribute('data-locked','1'); hideSensitiveUI(true); await showUnlock(); }
async function initVault(){ await DB.openDb(); const salt=localStorage.getItem('vault_salt'); if(!salt){ await showCreatePassphrase(); } else { await showUnlock(); } }
btnVaultConfirm.addEventListener('click', async ()=>{
  try{
    const salt = localStorage.getItem('vault_salt');
    if(!salt){
      if(!pass1.value || pass1.value!==pass2.value){ alert('Passphrases do not match.'); return; }
      derived = await CryptoVault.deriveKey(pass1.value);
      localStorage.setItem('vault_salt', derived.saltB64);
      await DB.setVaultKey(derived.key);
      await DB.saveMeta('created_at', Date.now());
      await DB.migrateFromLocalStorage();
      await postUnlock();
    } else {
      derived = await CryptoVault.deriveKey(passUnlock.value, salt);
      await DB.setVaultKey(derived.key);
      await postUnlock();
    }
    resetIdle(); await hideVault();
  }catch(e){ console.error(e); alert('Unlock failed.'); }
});
function hideSensitiveUI(isLocked){ document.querySelectorAll('section.tool').forEach(s => s.style.filter = isLocked ? 'blur(2px)' : ''); document.getElementById('security').style.filter=''; document.getElementById('integrations').style.filter=''; }
document.getElementById('btnLock').addEventListener('click', lockVault);
document.getElementById('btnChangePass').addEventListener('click', async ()=>{
  const current = prompt('Enter current passphrase'); if(!current) return;
  try{
    const salt=localStorage.getItem('vault_salt'); const old=await CryptoVault.deriveKey(current, salt); await DB.setVaultKey(old.key); await DB.getAll('invoices').catch(()=>{});
    const np1=prompt('New passphrase'); const np2=prompt('Confirm new passphrase'); if(!np1 || np1!==np2){ alert('Mismatch.'); return; }
    const fresh=await CryptoVault.deriveKey(np1); localStorage.setItem('vault_salt', fresh.saltB64); await DB.setVaultKey(fresh.key); alert('Passphrase changed.');
  }catch(e){ alert('Incorrect current passphrase.'); }
});
document.getElementById('btnExportJson').addEventListener('click', async ()=>{ const data=await DB.exportDecrypted(); const blob=new Blob([JSON.stringify(data,null,2)], {type:'application/json'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='novare-hub-export.json'; a.click(); });
document.getElementById('btnWipe').addEventListener('click', async ()=>{ if(confirm('This wipes ALL local data. Continue?')){ await DB.clearAll(); localStorage.clear(); location.reload(); } });

const navLinks=document.querySelectorAll('nav a'); const sections=document.querySelectorAll('main > section');
function showSection(id){ sections.forEach(s => s.style.display=(s.id===id?'block':'none')); navLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href')==='#'+id)); history.replaceState(null,'','#'+id); }
navLinks.forEach(a => a.addEventListener('click', e=>{ e.preventDefault(); showSection(a.getAttribute('href').slice(1)); }));

const roleSelect=document.getElementById('roleSelect');
function applyRole(){ const role=localStorage.getItem('role')||'admin'; if(roleSelect) roleSelect.value=role; const settingsWrapper=document.getElementById('settings').parentElement; settingsWrapper.style.display = (role!=='admin') ? 'none' : 'block'; }
roleSelect?.addEventListener('change', ()=>{ localStorage.setItem('role', roleSelect.value); applyRole(); });

function toCSV(rows){ return rows.map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(',')).join('\n'); }
function download(filename, text){ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([text], {type:'text/csv'})); a.download=filename; a.click(); }

async function renderInvoices(){
  const tbody=document.getElementById('invoiceTable');
  const invoices=await DB.getAll('invoices');
  tbody.innerHTML=invoices.map(inv=>{
    const overdue=!inv.paid && new Date(inv.due) < new Date();
    return `<tr>
      <td>${inv.client}<br><small>${inv.email}</small></td>
      <td>£${Number(inv.amount).toFixed(2)}</td>
      <td>${inv.due}</td>
      <td>${inv.paid?'Paid':(overdue?'<span style="color:#ff9e9e">Overdue</span>':'Open')}</td>
      <td class="row">
        <button data-action="markPaid" data-id="${inv.id}" class="btn">Mark paid</button>
        <button data-action="delete" data-id="${inv.id}" class="btn">Delete</button>
        <button data-action="sendChase" data-id="${inv.id}" class="btn" ${requirePlan(PLAN_LEVELS.growth)?'':'disabled title="Growth plan required"'}>Send chase</button>
      </td>
    </tr>`;
  }).join('');
}
document.getElementById('invoiceForm').addEventListener('submit', async e=>{ e.preventDefault(); const fd=new FormData(e.target); const inv=Object.fromEntries(fd.entries()); inv.paid=false; await DB.put('invoices', inv); e.target.reset(); await renderInvoices(); refreshDashboard(); });
document.getElementById('invoiceTable').addEventListener('click', async e=>{
  const btn=e.target.closest('button'); if(!btn) return;
  const id=Number(btn.dataset.id); const list=await DB.getAll('invoices'); const inv=list.find(i=>i.id===id); if(!inv) return;
  if(btn.dataset.action==='markPaid'){ inv.paid=true; await DB.put('invoices', inv); }
  if(btn.dataset.action==='delete'){ await DB.remove('invoices', id); }
  if(btn.dataset.action==='sendChase'){
    if(!requirePlan(PLAN_LEVELS.growth)){ alert('Growth plan required.'); return; }
    try{
      const resp=await API.sendInvoiceChase({ clientName:inv.client, clientEmail:inv.email, amount:Number(inv.amount), due:inv.due, company:'Novare Enterprises' });
      alert('Chase email queued: '+(resp.id||'ok'));
    }catch(err){ alert(err.message); }
  }
  await renderInvoices(); refreshDashboard();
});
document.getElementById('exportInvoices').addEventListener('click', async ()=>{ if(!requirePlan(PLAN_LEVELS.starter)){ alert('Unlock Starter plan to export.'); return; } const rows=[['Client','Email','Amount','Due','Paid']].concat((await DB.getAll('invoices')).map(i=>[i.client,i.email,i.amount,i.due,i.paid])); download('invoices.csv', toCSV(rows)); });

async function renderShifts(){
  const tbody=document.getElementById('shiftTable'); const shifts=await DB.getAll('shifts');
  tbody.innerHTML=shifts.map(s=>`<tr><td>${s.staff}</td><td>${s.date}</td><td>${s.start}</td><td>${s.end}</td><td><button data-action="delete" data-id="${s.id}" class="btn">Delete</button></td></tr>`).join('');
}
document.getElementById('shiftForm').addEventListener('submit', async e=>{ e.preventDefault(); const fd=new FormData(e.target); const s=Object.fromEntries(fd.entries()); await DB.put('shifts', s); e.target.reset(); await renderShifts(); refreshDashboard(); });
document.getElementById('shiftTable').addEventListener('click', async e=>{ const btn=e.target.closest('button'); if(!btn) return; const id=Number(btn.dataset.id); await DB.remove('shifts', id); await renderShifts(); });
document.getElementById('exportShifts').addEventListener('click', async ()=>{ if(!requirePlan(PLAN_LEVELS.starter)){ alert('Unlock Starter plan to export.'); return; } const rows=[['Staff','Date','Start','End']].concat((await DB.getAll('shifts')).map(s=>[s.staff,s.date,s.start,s.end])); download('shifts.csv', toCSV(rows)); });

async function renderExpenses(){
  const tbody=document.getElementById('expenseTable'); const expenses=await DB.getAll('expenses');
  tbody.innerHTML=expenses.map(x=>`<tr><td>${x.category}</td><td>£${Number(x.amount).toFixed(2)}</td><td>${x.date}</td><td>${x.note||''}</td><td><button data-action="delete" data-id="${x.id}" class="btn">Delete</button></td></tr>`).join('');
}
document.getElementById('expenseForm').addEventListener('submit', async e=>{ e.preventDefault(); const fd=new FormData(e.target); const x=Object.fromEntries(fd.entries()); x.amount=parseFloat(x.amount); await DB.put('expenses', x); e.target.reset(); await renderExpenses(); refreshDashboard(); });
document.getElementById('expenseTable').addEventListener('click', async e=>{ const btn=e.target.closest('button'); if(!btn) return; const id=Number(btn.dataset.id); await DB.remove('expenses', id); await renderExpenses(); refreshDashboard(); });
document.getElementById('exportExpenses').addEventListener('click', async ()=>{ if(!requirePlan(PLAN_LEVELS.starter)){ alert('Unlock Starter plan to export.'); return; } const rows=[['Category','Amount','Date','Note']].concat((await DB.getAll('expenses')).map(x=>[x.category,x.amount,x.date,x.note||''])); download('expenses.csv', toCSV(rows)); });

async function renderCompliance(){
  const tbody=document.getElementById('complianceTable'); const list=await DB.getAll('compliance');
  tbody.innerHTML=list.map(c=>`<tr><td>${c.title}</td><td>${c.due}</td><td>${c.owner||''}</td><td><button data-action="delete" data-id="${c.id}" class="btn">Delete</button></td></tr>`).join('');
}
document.getElementById('complianceForm').addEventListener('submit', async e=>{ e.preventDefault(); const fd=new FormData(e.target); const c=Object.fromEntries(fd.entries()); await DB.put('compliance', c); e.target.reset(); await renderCompliance(); refreshDashboard(); });
document.getElementById('complianceTable').addEventListener('click', async e=>{ const btn=e.target.closest('button'); if(!btn) return; const id=Number(btn.dataset.id); await DB.remove('compliance', id); await renderCompliance(); refreshDashboard(); });
document.getElementById('exportCompliance').addEventListener('click', async ()=>{ if(!requirePlan(PLAN_LEVELS.starter)){ alert('Unlock Starter plan to export.'); return; } const rows=[['Item','Due','Owner']].concat((await DB.getAll('compliance')).map(c=>[c.title,c.due,c.owner||''])); download('compliance.csv', toCSV(rows)); });

function monthKey(d){ return d.toISOString().slice(0,7); }
async function refreshDashboard(){
  document.getElementById('year').textContent=(new Date()).getFullYear();
  const invs=await DB.getAll('invoices');
  const overdue=invs.filter(i=>!i.paid && new Date(i.due)<new Date());
  document.getElementById('overdueList').innerHTML=overdue.length?overdue.map(i=>`<li>${i.client} — £${Number(i.amount).toFixed(2)} (due ${i.due})</li>`).join(''):'<li>None 🎉</li>';
  const upcoming=(await DB.getAll('compliance')).filter(c=>{ const d=new Date(c.due); const now=new Date(); const diff=(d-now)/(1000*60*60*24); return diff>=0 && diff<=30; });
  document.getElementById('upcomingCompliance').innerHTML=upcoming.length?upcoming.map(c=>`<li>${c.title} — due ${c.due}</li>`).join(''):'<li>Nothing in the next 30 days</li>';
  const paid=invs.filter(i=>i.paid); const expenses=await DB.getAll('expenses');
  const months=Array.from({length:6},(_,k)=>{ const d=new Date(); d.setMonth(d.getMonth()-(5-k)); return d.toISOString().slice(0,7); });
  const incomeSeries=months.map(m=>paid.filter(i=>i.due.slice(0,7)===m).reduce((a,b)=>a+Number(b.amount),0));
  const expenseSeries=months.map(m=>expenses.filter(x=>x.date.slice(0,7)===m).reduce((a,b)=>a+Number(b.amount),0));
  drawChart('cashChart', months, incomeSeries, expenseSeries);
}
function drawChart(canvasId, labels, income, expenses){
  const c=document.getElementById(canvasId); const ctx=c.getContext('2d'); ctx.clearRect(0,0,c.width,c.height);
  const pad=30; const w=c.width-pad*2, h=c.height-pad*2; const maxVal=Math.max(1, ...income, ...expenses);
  ctx.strokeStyle='#333'; ctx.lineWidth=1; ctx.strokeRect(pad,pad,w,h);
  ctx.fillStyle='#a9a9a9'; ctx.font='12px system-ui';
  labels.forEach((lab,i)=>{ const x=pad+i*(w/(labels.length-1)); ctx.fillText(lab, x-18, c.height-6); ctx.beginPath(); ctx.moveTo(x,pad); ctx.lineTo(x,pad+h); ctx.strokeStyle='#222'; ctx.stroke(); });
  function plot(series, color){ ctx.strokeStyle=color; ctx.lineWidth=2; ctx.beginPath(); series.forEach((v,i)=>{ const x=pad+i*(w/(labels.length-1)); const y=pad+h-(v/maxVal)*h; if(i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y); }); ctx.stroke(); }
  plot(income, '#7acfff'); plot(expenses, '#ffd36e');
}

document.getElementById('btnResetPlan').addEventListener('click', ()=> setPlan('free', null));
document.getElementById('btnRestore').addEventListener('click', ()=>{ const p=getPlan(); alert(p.subscriptionId?('Active: '+p.name+' — subscription '+p.subscriptionId):'No active subscription found on this device.'); });
const PAYPAL_PLANS = { starter: "REPLACE_WITH_YOUR_PAYPAL_STARTER_PLAN_ID", growth: "REPLACE_WITH_YOUR_PAYPAL_GROWTH_PLAN_ID" };
function mountPayPalButtons(){
  if(typeof paypal==='undefined'){ console.warn('PayPal SDK not loaded. Did you set your client-id?'); return; }
  paypal.Buttons({ style:{shape:'rect',label:'subscribe'}, createSubscription:(d,a)=>a.subscription.create({plan_id:PAYPAL_PLANS.starter}), onApprove:(data)=>{ setPlan('starter', data.subscriptionID); alert('Starter plan active. Thank you!'); } }).render('#paypal-starter');
  paypal.Buttons({ style:{shape:'rect',label:'subscribe'}, createSubscription:(d,a)=>a.subscription.create({plan_id:PAYPAL_PLANS.growth}), onApprove:(data)=>{ setPlan('growth', data.subscriptionID); alert('Growth plan active. Nice.'); } }).render('#paypal-growth');
}
const apiBaseInput=document.getElementById('apiBase'); apiBaseInput?.addEventListener('change', ()=> localStorage.setItem('apiBase', apiBaseInput.value));

window.addEventListener('load', async ()=>{
  setPlan(getPlan().name, getPlan().subscriptionId); applyPlanLocks(); applyRole(); if(apiBaseInput) apiBaseInput.value=localStorage.getItem('apiBase')||'';
  await initVault();
  showSection(location.hash.slice(1) || 'dashboard');
  await renderInvoices(); await renderShifts(); await renderExpenses(); await renderCompliance(); await refreshDashboard();
  mountPayPalButtons();
});