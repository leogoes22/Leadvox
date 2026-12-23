// Gestor Auto: app global da nova LeadVox (ZPro). Abre por dentro do CRM, sem login: o ZPro assina quem abriu e de qual empresa,
// e este servidor guarda a configuração daquela empresa. Quem faz a rotina (follow-ups, envio do lead, avisos, resumos) é o motor no n8n,
// que lê a configuração pela chave da loja.
import crypto from 'node:crypto';
import {configuracaoZpro,conferirFicha,memoriaDeUso} from './integrations/zpro-ficha.mjs';
import {testAutoCerto,testRevendaMais,ConnectionError} from './integrations/connections.mjs';

const URL_BASE='https://dcucemuewipfnneqpgxk.supabase.co';
const SESSAO_H=8;                                   // horas que a tela fica aberta sem reabrir pelo menu
const EDITORES=new Set(['admin','administrador','super','superadmin','supervisor']);
const ALERTAS=['suporte','esperando','falhaDestino','whatsapp','estoque','semResposta'];
const RESUMOS=['manha','noite','semana'];
// lead sem resposta NUNCA fica parado com a IA: no prazo escolhido pela loja (5 min a 1h30) ele segue para o destino
export const PRAZOS=[5,10,15,20,30,45,60,75,90];
// toques de follow-up dentro do prazo: 2 toques (a 1/3 e 2/3) a partir de 15 min; 1 toque no meio abaixo disso
export const toquesDoPrazo=p=>p>=15?[Math.round(p/3),Math.round(p*2/3)]:[Math.max(2,Math.round(p/2))];
// chave pública (não é segredo) da ficha assinada do aplicativo global "Gestor Auto" no ZPro da LeadVox
const GESTOR_PEM='-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAi29fgHd9y/Rcq0scAa8w/fAJKrN8o8ueS8MeoPiFjag=\n-----END PUBLIC KEY-----';

// ── sessão curta da tela (assinada aqui; vai no cabeçalho, porque cookie de terceiro não funciona dentro do iframe) ──
export function assinarSessao(d,segredo){
 const p=Buffer.from(JSON.stringify(d)).toString('base64url');
 return p+'.'+crypto.createHmac('sha256',segredo).update(p).digest('base64url');
}
export function lerSessao(tok,segredo,agora=Date.now()){
 if(typeof tok!=='string'||tok.length>2000)return null;
 const [p,s]=tok.split('.');if(!p||!s)return null;
 const ok=crypto.createHmac('sha256',segredo).update(p).digest();
 let sig;try{sig=Buffer.from(s,'base64url');}catch{return null;}
 if(sig.length!==ok.length||!crypto.timingSafeEqual(sig,ok))return null;
 let d;try{d=JSON.parse(Buffer.from(p,'base64url').toString('utf8'));}catch{return null;}
 return d&&d.exp*1000>agora?d:null;
}

// ── o que a tela pode gravar: só campos conhecidos, com tamanho e formato conferidos ──
const txt=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const bool=(v,padrao=true)=>typeof v==='boolean'?v:padrao;
const UUID=/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
// aceita o ID puro ou o endereço inteiro da API (https://apicrm…/v2/api/external/<ID>)
export const idDaApi=v=>{const m=String(v??'').match(UUID);return m?m[0].toLowerCase():'';};
const fone=v=>{const s=String(v??'').replace(/\D/g,'');return s.length>=10&&s.length<=13?(s.length<=11?'55'+s:s):'';};
export function limparConfig(b={}){
 const r=b.rotina||{},a=b.avisos||{},e=b.estoque||{},d=b.destino||{},lv=b.leadvox||{};
 const prazo=PRAZOS.includes(Number(r.semResposta?.prazo))?Number(r.semResposta.prazo):60;
 const idFila=v=>String(v??'').replace(/\D/g,'').slice(0,9);
 // filas do comercial em rodízio (equipes): a 1ª também vai em filaId, para o motor antigo continuar funcionando
 const filasRod=[];for(const q of Array.isArray(d.filas)?d.filas:[]){const id=idFila(q?.id);if(id&&!filasRod.some(x=>x.id===id))filasRod.push({id,nome:txt(q?.nome,80)});if(filasRod.length>=10)break;}
 if(!filasRod.length&&idFila(d.filaId))filasRod.push({id:idFila(d.filaId),nome:txt(d.filaNome,80)});
 // gerentes: cada um com o WhatsApp e a fila (equipe) que acompanha; sem fila = todas
 const gerentes=[];for(const g of Array.isArray(a.gerentes)?a.gerentes:[]){const f=fone(g?.fone);if(f&&!gerentes.some(x=>x.fone===f))gerentes.push({nome:txt(g?.nome,60),fone:f,filaId:idFila(g?.filaId)});if(gerentes.length>=10)break;}
 if(!gerentes.length&&fone(a.gerente))gerentes.push({nome:'',fone:fone(a.gerente),filaId:''});
 return {
  rotina:{
   qualificou:{on:bool(r.qualificou?.on)},
   semResposta:{on:bool(r.semResposta?.on),prazo,toques:toquesDoPrazo(prazo),orientacao:txt(r.semResposta?.orientacao,600)},
   retorno:{on:bool(r.retorno?.on),orientacao:txt(r.retorno?.orientacao,600)}
  },
  avisos:{
   alertas:Object.fromEntries(ALERTAS.map(k=>[k,bool(a.alertas?.[k])])),
   resumos:Object.fromEntries(RESUMOS.map(k=>[k,bool(a.resumos?.[k])])),
   gerente:gerentes[0]?.fone||'',gerentes,dono:fone(a.dono),grupo:txt(a.grupo,80).replace(/[^\w@.\-]/g,'')
  },
  estoque:{
   fonte:['autocerto','revendamais','leadvox'].includes(e.fonte)?e.fonte:'autocerto',
   autocerto:{usuario:txt(e.autocerto?.usuario,120),unidade:String(e.autocerto?.unidade??'').replace(/\D/g,'').slice(0,8)},
   revendamais:{feedUrl:txt(e.revendamais?.feedUrl,500)}
  },
  destino:{
   modo:d.modo==='interna'?'interna':'externa',
   externo:['autocerto','revendamais'].includes(d.externo)?d.externo:'autocerto',
   filaId:filasRod[0]?.id||'',filaNome:filasRod[0]?.nome||'',
   filas:d.modo==='interna'?filasRod:filasRod.slice(0,1),
   midia:Number.isInteger(Number(d.midia))&&Number(d.midia)>0?Number(d.midia):12,
   interesse:Number.isInteger(Number(d.interesse))&&Number(d.interesse)>0?Number(d.interesse):2
  },
  leadvox:{apiId:idDaApi(txt(lv.apiId,300))}
 };
}

// filas da LeadVox pela API da própria loja (também serve de teste da conexão)
export async function filasLeadVox({apiId,token,base,fetchImpl=fetch}){
 if(!/^[0-9a-f-]{36}$/i.test(apiId||'')||!/^\S{10,500}$/.test(token||''))throw new ConnectionError('Cole o ID da API e o token da LeadVox.');
 let r;try{r=await fetchImpl(base+'/v2/api/external/'+apiId+'/listQueues',{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(12000)});}
 catch{throw new ConnectionError('Não deu para falar com a LeadVox agora. Tente de novo.');}
 if(r.status===401||r.status===403)throw new ConnectionError('A LeadVox recusou esse ID e token da API.');
 const d=await r.json().catch(()=>null);
 if(!r.ok||!d)throw new ConnectionError('A LeadVox respondeu com erro. Confira o ID da API.');
 const lista=Array.isArray(d)?d:(d.queues||d.data||d.filas||[]);
 return (Array.isArray(lista)?lista:[]).map(q=>({id:String(q.id??''),nome:String(q.queue??q.name??q.nome??'').slice(0,80)})).filter(q=>/^\d+$/.test(q.id)&&q.nome).slice(0,100);
}

export function createGestorApi({fetchImpl=fetch,zpro,chaveServico,segredo,leadvoxBase,n8nBase}={}){
 const ZPRO=zpro??configuracaoZpro(),PEMS=[...new Set([zpro?'':String(process.env.GESTOR_ZPRO_CHAVE_PUBLICA||GESTOR_PEM).replace(/\\n/g,'\n'),ZPRO.chavePem].filter(Boolean))],SERV=chaveServico??process.env.SUPABASE_SERVICE_KEY??'';
 const SEG=segredo??process.env.GESTOR_SEGREDO??(SERV?crypto.createHmac('sha256',SERV).update('gestor-auto').digest('hex'):'');
 const LV=(leadvoxBase??process.env.LEADVOX_API_BASE??'https://apicrm.leadvox.com.br').replace(/\/+$/,'');
 const N8N=(n8nBase??process.env.GESTOR_N8N??'https://n8n.leadvox.com.br/webhook/').replace(/\/?$/,'/');
 const usadas=memoriaDeUso(),tentativas=new Map();
 const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
 async function rpc(nome,args){
  let r;try{r=await fetchImpl(URL_BASE+'/rest/v1/rpc/'+nome,{method:'POST',headers:{apikey:SERV,Authorization:'Bearer '+SERV,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(12000),redirect:'error'});}
  catch{throw {status:503,message:'Serviço temporariamente indisponível.'};}
  if(!r.ok)throw {status:502,message:'Não foi possível salvar agora. Tente de novo.'};
  return r.json().catch(()=>null);
 }
 const enderecos=chave=>({estoque:N8N+'gestor-estoque?k='+chave,lead:N8N+'gestor-lead?k='+chave,eventos:N8N+'gestor-eventos?k='+chave});
 const resposta=(loja,s)=>({ok:true,loja:{...loja,enderecos:enderecos(loja.chave)},pessoa:{nome:s.n,podeEditar:s.ed}});

 return async function gestorApi(req,res,caminho){
  if(!caminho.startsWith('/api/gestor/'))return false;
  try{
   const acao=caminho.slice(12);
   if(req.method!=='POST')throw {status:405,message:'Método não permitido.'};
   const origem=req.headers.origin,host=req.headers.host;
   if(origem&&host&&origem!=='https://'+host&&origem!=='http://'+host)throw {status:403,message:'Origem não permitida.'};
   if(!SERV||!SEG)throw {status:503,message:'O Gestor Auto ainda não foi configurado no servidor.'};
   let raw='';for await(const c of req){raw+=c;if(raw.length>80000)throw {status:413,message:'Dados muito grandes.'};}
   let b;try{b=JSON.parse(raw||'{}');}catch{throw {status:400,message:'Dados inválidos.'};}

   if(acao==='entrar'){
    const agora=Date.now(),ip=String(req.headers['x-forwarded-for']||'').split(',').pop().trim()||req.socket.remoteAddress||'?';
    for(const [k,v] of tentativas)if(v.ate<agora)tentativas.delete(k);
    const t=tentativas.get(ip)||{n:0,ate:agora+900000};t.n++;tentativas.set(ip,t);
    if(t.n>60||tentativas.size>10000)throw {status:429,message:'Muitas tentativas. Aguarde alguns minutos.'};
    // o app pode estar cadastrado no ZPro com o endereço do painel ou com o endereço /gestor
    // e cada aplicativo global pode ter a própria chave: vale a que conferir
    let f,ultimo=PEMS.length?{status:401,message:'Ficha inválida.'}:{status:503,message:'A entrada pela nova LeadVox ainda não foi configurada.'};
    for(const chavePem of PEMS)for(const app of [ZPRO.app,ZPRO.app+'/gestor']){
     if(f)break;
     try{f=conferirFicha(b.ficha,{...ZPRO,chavePem,app,agora,uso:usadas});}catch(e){if(e.status!==401&&e.status!==503)throw e;if(e.message!=='Ficha inválida.')ultimo=e;}
    }
    if(!f)throw ultimo;
    const loja=await rpc('lv_gestor_abrir',{p_iss:f.iss,p_tenant:f.tenantId,p_empresa:f.empresa});
    if(!loja?.chave)throw {status:502,message:'Não foi possível abrir o Gestor Auto agora. Tente de novo.'};
    const s={iss:f.iss,t:f.tenantId,u:f.userId,n:f.nome,ed:EDITORES.has(f.perfil.toLowerCase()),exp:Math.floor(agora/1000)+SESSAO_H*3600};
    return send(res,200,{...resposta(loja,s),sessao:assinarSessao(s,SEG)}),true;
   }

   const s=lerSessao(String(req.headers.authorization||'').replace(/^Bearer /,''),SEG);
   if(!s)throw {status:401,message:'Abra o Gestor Auto de novo pelo menu da LeadVox.'};
   if(acao==='carregar'){const loja=await rpc('lv_gestor_abrir',{p_iss:s.iss,p_tenant:s.t,p_empresa:''});return send(res,200,resposta(loja,s)),true;}
   if(!s.ed)throw {status:403,message:'Só o administrador da loja pode mudar a configuração.'};

   if(acao==='salvar'){
    const loja=await rpc('lv_gestor_salvar',{p_iss:s.iss,p_tenant:s.t,p_config:limparConfig(b.config)});
    if(!loja)throw {status:404,message:'Loja não encontrada. Abra o Gestor Auto de novo pelo menu.'};
    return send(res,200,resposta(loja,s)),true;
   }
   if(acao==='testar'){
    // testa e, se deu certo, guarda o segredo (a senha nunca volta para a tela)
    try{
     if(b.tipo==='autocerto'){
      const usuario=txt(b.usuario,120),senha=typeof b.senha==='string'?b.senha.slice(0,200):'';
      if(!usuario||!/^\d{1,8}$/.test(String(b.unidade??'')))throw new ConnectionError('Preencha o login, a senha e o código da unidade.');
      if(senha){await testAutoCerto({usuario,senha,fetchImpl});await rpc('lv_gestor_segredo',{p_iss:s.iss,p_tenant:s.t,p_nome:'autocertoSenha',p_valor:senha});}
      else throw new ConnectionError('Digite a senha para testar.');
      return send(res,200,{ok:true,mensagem:'AutoCerto conectado.'}),true;
     }
     if(b.tipo==='revendamais'){await testRevendaMais({feedUrl:b.feedUrl,fetchImpl});return send(res,200,{ok:true,mensagem:'Feed do Revenda Mais conectado.'}),true;}
     if(b.tipo==='leadvox'){
      const apiId=idDaApi(txt(b.apiId,300));let token=typeof b.token==='string'?b.token.trim().slice(0,500):'';
      if(!token){const l=await rpc('lv_gestor_por_chave',{p_chave:txt(b.chave,40)});token=l&&l.iss===s.iss&&l.tenant_id===s.t?String(l.segredos?.leadvoxToken||''):'';}
      const filas=await filasLeadVox({apiId,token,base:LV,fetchImpl});
      if(b.token)await rpc('lv_gestor_segredo',{p_iss:s.iss,p_tenant:s.t,p_nome:'leadvoxToken',p_valor:token});
      return send(res,200,{ok:true,mensagem:'LeadVox conectada.',filas}),true;
     }
    }catch(e){if(e instanceof ConnectionError)throw {status:400,message:e.message};throw e;}
    throw {status:400,message:'Teste desconhecido.'};
   }
   throw {status:404,message:'Não encontrado.'};
  }catch(e){send(res,e.status||500,{ok:false,erro:e.status?e.message:'Erro inesperado.'});return true;}
 };
}
