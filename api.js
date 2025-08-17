const API = (()=>{
  function getBase(){ return localStorage.getItem('apiBase') || ''; }
  async function sendInvoiceChase(payload){
    const base = getBase(); if(!base) throw new Error('API base not configured.');
    const res = await fetch(base + '/email/chase', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
    if(!res.ok){ const t = await res.text(); throw new Error('Email send failed: '+t); }
    return await res.json();
  }
  return { sendInvoiceChase };
})();