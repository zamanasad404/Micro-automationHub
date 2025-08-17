const DB = (()=>{
  const DB_NAME = 'novareHub';
  const DB_VER = 1;
  let vaultKey = null;
  let db;
  function openDb(){
    return new Promise((resolve, reject)=>{
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = (e)=>{
        const d = e.target.result;
        if(!d.objectStoreNames.contains('invoices')) d.createObjectStore('invoices', {keyPath:'id', autoIncrement:true});
        if(!d.objectStoreNames.contains('shifts')) d.createObjectStore('shifts', {keyPath:'id', autoIncrement:true});
        if(!d.objectStoreNames.contains('expenses')) d.createObjectStore('expenses', {keyPath:'id', autoIncrement:true});
        if(!d.objectStoreNames.contains('compliance')) d.createObjectStore('compliance', {keyPath:'id', autoIncrement:true});
        if(!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', {keyPath:'key'});
      };
      req.onsuccess = ()=>{ db = req.result; resolve(db); };
      req.onerror = ()=> reject(req.error);
    });
  }
  function tx(store, mode='readonly'){ return db.transaction(store, mode).objectStore(store); }
  async function setVaultKey(key){ vaultKey = key; }
  function isUnlocked(){ return !!vaultKey; }
  async function put(storeName, value){
    if(!vaultKey) throw new Error('Vault locked');
    const payload = await CryptoVault.encryptJson(vaultKey, value);
    return new Promise((resolve, reject)=>{
      const req = tx(storeName, 'readwrite').put(payload);
      req.onsuccess = ()=> resolve(req.result);
      req.onerror = ()=> reject(req.error);
    });
  }
  async function getAll(storeName){
    if(!vaultKey) throw new Error('Vault locked');
    return new Promise((resolve, reject)=>{
      const req = tx(storeName).getAll();
      req.onsuccess = async ()=>{
        const out = [];
        for(const rec of req.result){
          try{ const v = await CryptoVault.decryptJson(vaultKey, rec); v.id = rec.id; out.push(v); }catch(e){ console.warn('decrypt fail', storeName, rec.id) }
        }
        resolve(out);
      };
      req.onerror = ()=> reject(req.error);
    });
  }
  async function remove(storeName, id){
    return new Promise((resolve, reject)=>{
      const req = tx(storeName, 'readwrite').delete(id);
      req.onsuccess = ()=> resolve(); req.onerror = ()=> reject(req.error);
    });
  }
  async function clearAll(){
    for(const s of ['invoices','shifts','expenses','compliance','meta']){
      await new Promise((resolve,reject)=>{ const req = tx(s,'readwrite').clear(); req.onsuccess=()=>resolve(); req.onerror=()=>reject(req.error); });
    }
  }
  async function saveMeta(key, value){
    return new Promise((resolve, reject)=>{
      const req = tx('meta','readwrite').put({key, value}); req.onsuccess=()=>resolve(); req.onerror=()=>reject(req.error);
    });
  }
  async function getMeta(key){
    return new Promise((resolve, reject)=>{
      const req = tx('meta').get(key); req.onsuccess=()=>resolve(req.result?req.result.value:null); req.onerror=()=>reject(req.error);
    });
  }
  async function exportDecrypted(){
    return { invoices: await getAll('invoices'), shifts: await getAll('shifts'), expenses: await getAll('expenses'), compliance: await getAll('compliance') };
  }
  async function migrateFromLocalStorage(){
    const migrated = await getMeta('migrated_v1'); if(migrated) return false;
    const packs = ['invoices','shifts','expenses','compliance'];
    for(const p of packs){
      const raw = localStorage.getItem(p);
      if(raw){ try{ const arr = JSON.parse(raw)||[]; for(const item of arr){ await put(p, item); } }catch(e){} }
    }
    await saveMeta('migrated_v1', true);
    packs.forEach(p => localStorage.removeItem(p));
    return true;
  }
  return { openDb, setVaultKey, isUnlocked, put, getAll, remove, exportDecrypted, clearAll, saveMeta, getMeta, migrateFromLocalStorage };
})();