import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {limparConfig,assinarSessao,lerSessao,filasLeadVox} from '../gestor-api.mjs';
import {createApp} from '../server.mjs';

const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
const chavePem=publicKey.export({type:'spki',format:'pem'});
const APP='https://ia.leadvox.com.br',ISS='https://crm.leadvox.com.br';
const ficha=(o={})=>{const s=Math.floor(Date.now()/1000);const d={typ:'app-launch',aud:APP,iss:ISS,exp:s+300,iat:s,jti:crypto.randomUUID(),user:{id:7,name:'Thiago',profile:'admin'},tenant:{id:3,name:'Bela Automóveis'},...o};
 const p=Buffer.from(JSON.stringify(d)).toString('base64url');return p+'.'+crypto.sign(null,Buffer.from(p),privateKey).toString('base64url');};

test('limparConfig: só campos conhecidos, telefone com 55, toques válidos',()=>{
 const c=limparConfig({rotina:{semResposta:{prazo:'45'}},avisos:{gerente:'(21) 98765-4321',grupo:'<x>12036@g.us'},destino:{modo:'interna',filaId:'12a'},estoque:{fonte:'outra'},lixo:1});
 assert.equal(c.rotina.semResposta.prazo,45);assert.deepEqual(c.rotina.semResposta.toques,[15,30]);
 assert.equal(limparConfig({rotina:{semResposta:{prazo:200}}}).rotina.semResposta.prazo,60);
 assert.deepEqual(limparConfig({rotina:{semResposta:{prazo:5}}}).rotina.semResposta.toques,[3]);
 assert.equal(c.avisos.gerente,'5521987654321');assert.equal(c.avisos.grupo,'x12036@g.us');
 assert.equal(c.destino.modo,'interna');assert.equal(c.destino.filaId,'12');assert.equal(c.estoque.fonte,'autocerto');
 assert.equal(c.lixo,undefined);assert.equal(c.rotina.qualificou.on,true);
});
test('sessão assinada: vale, vence e não aceita adulteração',()=>{
 const t=assinarSessao({t:'3',exp:Math.floor(Date.now()/1000)+60},'seg');
 assert.equal(lerSessao(t,'seg').t,'3');assert.equal(lerSessao(t,'outro'),null);
 assert.equal(lerSessao(assinarSessao({t:'3',exp:1},'seg'),'seg'),null);
 const [,sig]=t.split('.');assert.equal(lerSessao(Buffer.from('{"t":"9","exp":9999999999}').toString('base64url')+'.'+sig,'seg'),null);
});
test('filas da LeadVox: lê a lista e recusa token errado',async()=>{
 const ok=await filasLeadVox({apiId:'be1ff4fa-21ca-4169-b0f6-b4363261b3b6',token:'tokentoken12',base:'https://x',fetchImpl:async()=>({ok:true,status:200,json:async()=>[{id:5,queue:'Comercial'},{id:'a',queue:'x'}]})});
 assert.deepEqual(ok,[{id:'5',nome:'Comercial'}]);
 await assert.rejects(filasLeadVox({apiId:'be1ff4fa-21ca-4169-b0f6-b4363261b3b6',token:'tokentoken12',base:'https://x',fetchImpl:async()=>({ok:false,status:401,json:async()=>({})})}),/recusou/);
});
test('entrar pela ficha, carregar, salvar; perfil comum não salva',async t=>{
 const banco={config:{}};const chamadas=[];
 const fetchImpl=async(url,o={})=>{const b=o.body?JSON.parse(o.body):{};chamadas.push(url);
  const r=d=>({ok:true,status:200,json:async()=>d});
  if(url.endsWith('/rpc/lv_gestor_abrir'))return r({chave:'bela-automoveis-1a2b3c4d',empresa:'Bela Automóveis',ativo:true,config:banco.config,salvos:[]});
  if(url.endsWith('/rpc/lv_gestor_salvar')){banco.config=b.p_config;return r({chave:'bela-automoveis-1a2b3c4d',empresa:'Bela',ativo:true,config:b.p_config,salvos:[]});}
  return r(null);};
 const srv=createApp({allowLocal:true,fetchImpl,zpro:{chavePem,app:APP,paineis:[ISS]},chaveServico:'svc',segredoGestor:'seg'});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>srv.close(r)));
 const base='http://127.0.0.1:'+srv.address().port;
 const post=(acao,corpo,tok)=>fetch(base+'/api/gestor/'+acao,{method:'POST',headers:{Origin:base,...(tok?{Authorization:'Bearer '+tok}:{})},body:JSON.stringify(corpo)});
 const e=await post('entrar',{ficha:ficha()});assert.equal(e.status,200);
 const d=await e.json();assert.ok(d.sessao);assert.equal(d.pessoa.podeEditar,true);
 assert.match(d.loja.enderecos.estoque,/gestor-estoque\?k=bela-automoveis-1a2b3c4d$/);
 assert.equal((await post('carregar',{},d.sessao)).status,200);
 assert.equal((await post('carregar',{},'lixo')).status,401);
 const s=await post('salvar',{config:{destino:{modo:'interna'}}},d.sessao);assert.equal(s.status,200);assert.equal(banco.config.destino.modo,'interna');
 // app cadastrado com o endereço /gestor também entra
 assert.equal((await post('entrar',{ficha:ficha({aud:APP+'/gestor'})})).status,200);
 const comum=await (await post('entrar',{ficha:ficha({user:{id:8,name:'Vendedor',profile:'user'}})})).json();
 assert.equal(comum.pessoa.podeEditar,false);
 assert.equal((await post('salvar',{config:{}},comum.sessao)).status,403);
 assert.equal((await post('entrar',{ficha:'a.b'})).status,401);
});
test('página /gestor pode abrir dentro do CRM',async t=>{
 const srv=createApp({allowLocal:true});await new Promise(r=>srv.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>srv.close(r)));
 const r=await fetch('http://127.0.0.1:'+srv.address().port+'/gestor');
 assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/frame-ancestors https:\/\/crm\.leadvox\.com\.br/);
 assert.match(await r.text(),/Gestor Auto/);
});
test('ID da API: aceita o endereço inteiro colado',async()=>{
 const {idDaApi}=await import('../gestor-api.mjs');
 assert.equal(idDaApi('https://apicrm.leadvox.com.br/v2/api/external/BE1FF4FA-21ca-4169-b0f6-b4363261b3b6/sendMessage'),'be1ff4fa-21ca-4169-b0f6-b4363261b3b6');
 assert.equal(limparConfig({leadvox:{apiId:'https://apicrm.leadvox.com.br/v2/api/external/be1ff4fa-21ca-4169-b0f6-b4363261b3b6'}}).leadvox.apiId,'be1ff4fa-21ca-4169-b0f6-b4363261b3b6');
 assert.equal(idDaApi('lixo'),'');
});
test('limparConfig: várias filas em rodízio e um gerente por equipe',()=>{
 const c=limparConfig({destino:{modo:'interna',filas:[{id:'18',nome:'Vendas Natália'},{id:'19x',nome:'Vendas Cristopher'},{id:'18',nome:'repetida'},{id:'',nome:'vazia'},{id:'23',nome:'Vendas Guilherme'}]},
  avisos:{gerentes:[{nome:'Natália',fone:'(21) 98888-7777',filaId:'18'},{nome:'Sem número',fone:'12'},{nome:'Thamiris',fone:'21977776666',filaId:''}]}});
 assert.deepEqual(c.destino.filas.map(q=>q.id),['18','19','23']);
 assert.equal(c.destino.filaId,'18');assert.equal(c.destino.filaNome,'Vendas Natália');
 assert.deepEqual(c.avisos.gerentes,[{nome:'Natália',fone:'5521988887777',filaId:'18'},{nome:'Thamiris',fone:'5521977776666',filaId:''}]);
 assert.equal(c.avisos.gerente,'5521988887777');
 // config antiga (uma fila, um gerente) continua valendo
 const v=limparConfig({destino:{modo:'interna',filaId:'7',filaNome:'Comercial'},avisos:{gerente:'21988887777'}});
 assert.deepEqual(v.destino.filas,[{id:'7',nome:'Comercial'}]);assert.deepEqual(v.avisos.gerentes,[{nome:'',fone:'5521988887777',filaId:''}]);
 // ambiente externo: só uma fila (a de suporte)
 assert.equal(limparConfig({destino:{modo:'externa',filas:[{id:'1'},{id:'2'}]}}).destino.filas.length,1);
});
