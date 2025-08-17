const CryptoVault = (()=>{
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  function bufToB64(buf){ return btoa(String.fromCharCode(...new Uint8Array(buf))); }
  function b64ToBuf(b64){ const bin = atob(b64); const u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i); return u.buffer; }
  async function deriveKey(passphrase, saltB64){
    const salt = saltB64 ? b64ToBuf(saltB64) : crypto.getRandomValues(new Uint8Array(16)).buffer;
    const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(passphrase), {name:'PBKDF2'}, false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({name:'PBKDF2', hash:'SHA-256', salt, iterations:250000}, keyMaterial, {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
    return { key, saltB64: bufToB64(salt) };
  }
  async function encryptJson(key, obj){
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = enc.encode(JSON.stringify(obj));
    const ct = await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, data);
    return { iv: bufToB64(iv.buffer), ct: bufToB64(ct) };
  }
  async function decryptJson(key, payload){
    const iv = b64ToBuf(payload.iv);
    const ct = b64ToBuf(payload.ct);
    const pt = await crypto.subtle.decrypt({name:'AES-GCM', iv:new Uint8Array(iv)}, key, ct);
    return JSON.parse(dec.decode(pt));
  }
  return { deriveKey, encryptJson, decryptJson };
})();