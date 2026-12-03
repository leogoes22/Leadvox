import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {conferirFicha,memoriaDeUso} from '../integrations/zpro-ficha.mjs';
import {createApp} from '../server.mjs';
const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
const chavePem=publicKey.export({type:'spki',format:'pem'});
const APP='https://ia.leadvox.com.br',ISS='https://crm.leadvox.com.br';
const agora=Date.now(),s=Math.floor(agora/1000);
const dados=(o={})=>({typ:'app-launch',aud:APP,iss:ISS,exp:s+300,iat:s,jti:crypto.randomUUID(),user:{id:7,name:'Thamiris',email:'T@x.com',profile:'admin'},tenant:{id:3,name:'TopXcar'},placement:'menu',...o});
const assinar=(d,k=privateKey)=>{const p=Buffer.from(JSON.stringify(d)).toString('base64url');return p+'.'+crypto.sign(null,Buffer.from(p),k).toString('base64url');};
const cfg={chavePem,app:APP,paineis:[ISS],agora};
test('ficha válida devolve a identidade',()=>{
 const r=conferirFicha(assinar(dados()),cfg);
 assert.deepEqual([r.iss,r.userId,r.tenantId,r.email,r.perfil],[ISS,'7','3','t@x.com','admin']);
});
test('ficha recusada: assinatura, aud, iss, vencida, futura, adulterada, sem chave',()=>{
 const outra=crypto.generateKeyPairSync('ed25519').privateKey;
 for(const f of [assinar(dados(),outra),assinar(dados({aud:'https://x.com'})),assinar(dados({iss:'https://x.com'})),assinar(dados({exp:s-120})),assinar(dados({iat:s+500})),assinar(dados({typ:'x'})),assinar(dados({tenant:{}})),'abc.def',''])
  assert.throws(()=>conferirFicha(f,cfg),e=>e.status===401);
 const ok=assinar(dados());
 const [p,sig]=ok.split('.');const alterada=Buffer.from(JSON.stringify({...dados(),tenant:{id:99}})).toString('base64url')+'.'+sig;
 assert.throws(()=>conferirFicha(alterada,cfg),e=>e.status===401);
 assert.throws(()=>conferirFicha(ok,{...cfg,chavePem:''}),e=>e.status===503);
});
test('ficha com jti vale uma vez só',()=>{
 const uso=memoriaDeUso(),f=assinar(dados());
 conferirFicha(f,{...cfg,uso});
 assert.throws(()=>conferirFicha(f,{...cfg,uso}),e=>e.status===401);
});
test('endpoint zpro abre sessão da empresa ligada e recusa empresa sem vínculo',async t=>{
 const chamadas=[];let vinculada=true;
 const fetchImpl=async(url,o={})=>{chamadas.push(url);
  const r=d=>({ok:true,status:200,json:async()=>d});
  if(url.endsWith('/rpc/lv_zpro_resolver'))return r(vinculada?{email:'dono@loja.com',tipo:'empresa'}:null);
  if(url.endsWith('/admin/generate_link'))return r({hashed_token:'h1'});
  if(url.endsWith('/auth/v1/verify'))return r({access_token:'AT',refresh_token:'RT',expires_in:3600});
  return r({});};
 const srv=createApp({allowLocal:true,fetchImpl,zpro:{chavePem,app:APP,paineis:[ISS]},chaveServico:'svc'});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>srv.close(r)));
 const base='http://127.0.0.1:'+srv.address().port;
 const post=ficha=>fetch(base+'/api/account/zpro',{method:'POST',headers:{Origin:base},body:JSON.stringify({ficha})});
 const ok=await post(assinar({...dados(),exp:Math.floor(Date.now()/1000)+300,iat:Math.floor(Date.now()/1000)}));
 assert.equal(ok.status,200);assert.match(ok.headers.get('set-cookie'),/lv_session=AT/);
 assert.equal((await post('lixo.lixo')).status,401);
 vinculada=false;
 const sem=await post(assinar({...dados(),exp:Math.floor(Date.now()/1000)+300,iat:Math.floor(Date.now()/1000)}));
 assert.equal(sem.status,403);
});
