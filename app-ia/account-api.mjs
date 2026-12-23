import {configuracaoZpro,conferirFicha,memoriaDeUso} from './integrations/zpro-ficha.mjs';
import {randomBytes,createHash} from 'node:crypto';
import {estoqueParaSite,estoqueDoModelo,lojaDemoFiel,mostrarDo} from './site-fiel.mjs';
import {handleBilling} from './billing.mjs';
import {createChatClient,entrarUsuarioChat,parseChatUrl,chatUrlProblem,pickList,normalizeItems,normalizeTemplates,normalizeOpportunities,lerFunil,ehNovaLeadvox} from './integrations/chat-leadvox.mjs';
import {testAutoCerto,testRevendaMais,testAsaas,testOpenAI,elevenLabsVoices,ConnectionError} from './integrations/connections.mjs';
import {buscarEstoque,itemManual,itemProduto} from './integrations/estoque.mjs';
import {lerSiteLoja,baixarLogoSite,lerSiteTexto} from './integrations/site-loja.mjs';
import {conferirRespostas,pedidoN8n,limparRascunho} from './assistente-ia.mjs';
import {avaliacoesDoGoogle} from './integrations/google-avaliacoes.mjs';
import {DESTINO,normalizarDominio,registrosDns,principalDe,verificarDominio,assinarResultado,consultarDisponibilidade} from './integrations/dominio.mjs';
import {pedidoAssinatura} from './supabase/functions/cobranca/cobranca.mjs';
import {configRastreio,conferirMeta,conferirLeitura,buscarAnuncios,montarEvento,enviarMeta,sha256} from './supabase/functions/rastreio/rastreio.mjs';
const URL_BASE='https://dcucemuewipfnneqpgxk.supabase.co';
const KEY='sb_publishable_aoGk_UyAvuroF3asqpSDHg_cs5MIu89';
// Motor do painel: TODAS as contas do painel rodam no n8n novo (VPS). O n8n antigo não atende mais o painel.
// Webhook de eventos da LeadVox → Sentinela do Motor IA (caminho iag-sentinela-v3).
// Ambiente de teste (app "teste" no Coolify): LV_N8N_PREFIXO='hml-' leva o painel às cópias de homologação dos fluxos
// (hml-iag-simulador, hml-iag-sentinela-v3…), nunca aos fluxos dos clientes. Em produção a variável não existe.
const PREFIXO_N8N=/^[a-z0-9-]{1,20}$/.test(process.env.LV_N8N_PREFIXO||'')?process.env.LV_N8N_PREFIXO:'';
export const AMBIENTE=process.env.LV_AMBIENTE==='teste'?'teste':'producao';
export const N8N_NOVO='https://n8n.leadvox.com.br/webhook/'+PREFIXO_N8N,SENTINELA_PATH='iag-sentinela-v3';
export const n8nDaConta=()=>N8N_NOVO;
// Versão dos Termos de Uso e da Política de Privacidade (public/termos.html e privacidade.html). Trocar a data pede o aceite de novo.
export const TERMOS_VERSAO='2026-11-01';
// Error codes returned by the Motor IA functions (iag_*), in the client's words.
const MOTOR_ERROS={conflito:'Alguém salvou este agente depois de você abrir. Recarregue para ver a versão nova.',sem_vaga:'Sua conta já tem o máximo de agentes.',tipo:'Tipo de agente inválido.',
 conexao_em_uso_motor_ia:'Esse número da LeadVox já está ligado a outra conta do motor. Para não ter duas IAs respondendo o mesmo cliente, conecte em Credenciais a API de outro número.',conexao_em_uso_motor_sdr:'Esse número da LeadVox já está ligado a uma loja do SDR.',
 sem_credencial:'Conecte sua LeadVox em Credenciais de API primeiro.',token_sem_sessao:'O token da LeadVox não traz o número (sessão). Gere a URL da API a partir do canal de WhatsApp.',
 config_grande_demais:'A configuração ficou grande demais.',config_invalida:'Configuração inválida.',agente:'Agente não encontrado.'};
// Why the motor refuses to turn an agent on (iag__pendencias).
const MOTOR_PENDENCIAS={nao_configurado:'preencha nome e "como ele se apresenta" e salve',sem_departamento:'escolha o departamento deste agente',sem_conexao:'ligue o WhatsApp: conecte sua LeadVox em Credenciais de API',conta_suspensa:'a conta está suspensa',arquivado:'o agente está arquivado'};
function motorErro(r,msg){
 if(r.erro==='canal_desconhecido')return 'Não deu para descobrir de qual número é essa API da nova LeadVox. Ela respondeu: '+(String(r.detalhe||'').trim()||'sem detalhes')+'.';
 if(r.erro==='token_recusado')return 'A nova LeadVox recusou o token salvo. Conecte de novo em Credenciais de API.';
 if(r.erro==='pendencias'&&Array.isArray(r.pendencias))return 'Para ligar o agente: '+r.pendencias.map(p=>MOTOR_PENDENCIAS[p]||p).join('; ')+'.';
 return MOTOR_ERROS[r.erro]||msg;
}
// Último envio da IA (aceito ou recusado pela LeadVox), só com os campos que o painel mostra.
function envioDe(r){
 const e=r?.ultimoEnvio;if(!e||typeof e!=='object'||!Number(e.ts))return null;
 return {ok:e.ok===true,ts:Number(e.ts),status:Number(e.status)||0,erro:String(e.erro||'').slice(0,200)};
}
// Usuários do painel de cada empresa (database/usuarios.sql e a função "usuarios"): recusas em palavras do cliente.
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const PAPEIS_PAINEL=['owner','admin','member'];
export const DOMINIO_ERROS={tipo:'Escolha: domínio principal ou subdomínio.',dominio:'Confira o endereço: só o domínio, sem http e sem barra (ex.: sualoja.com.br).',
 subdominio:'Para subdomínio, use algo como estoque.sualoja.com.br.',em_uso:'Este endereço já está ligado a outra loja. Se ele é seu, fale com a LeadVox.',
 assinatura:'A verificação não foi aceita pelo banco. Tente de novo em instantes.',mudou:'O endereço mudou durante a verificação. Verifique de novo.',
 pedido_aberto:'Você já tem um pedido de domínio em andamento.',documento:'Informe o CPF (11 números) ou o CNPJ (14 números) do titular.',
 titular:'Informe o nome do titular do domínio.',pedido:'Este pedido não pode mais ser alterado.',cotacao:'Preencha disponibilidade, valores, renovação e o responsável.',
 hospedagem:'Escolha a hospedagem (LeadVox ou GitHub com o repositório dono/nome).'};
export const SITE_ERROS={avaliacoes:'São até 3 avaliações.',dados:'Dados inválidos.',tema:'Escolha um tema da lista.',agenda:'Confira as datas da agenda: o fim vem depois do início e cada tema dura até 2 meses.',
 campanha:'Confira os dados da campanha.',campanha_titulo:'Dê um título para a campanha.',campanha_validade:'Confira a data de validade da campanha.',
 campanha_arte:'Envie a arte de novo (JPG ou PNG de até 5 MB).',sem_conta:'Ligue a sua IA primeiro (menu Agentes): o site usa a conta da IA.',
 modelo:'Escolha um dos modelos.',logo:'Envie a logo de novo (JPG ou PNG de até 5 MB).',cor:'Escolha as cores do site.',fonte:'Escolha uma fonte da lista.',
 whatsapp:'Confira o WhatsApp: DDD e número.',instagram:'Confira o Instagram (só o nome, sem o link).',mapa:'O link do mapa precisa começar com https://.',
 nome:'Coloque o nome da loja.',publicar_sem_zap:'Para publicar, coloque o WhatsApp da loja: é para onde vão os clientes.'};
export const CONEXAO_ERROS={dados:()=>'Confira o nome, a URL e o token.',
 limite:r=>'Sua empresa pode ter até '+(Number(r.limite)||1)+' número(s) da LeadVox (um por IA liberada). Para ter mais, fale com a LeadVox.',
 repetida:()=>'Esse número já está cadastrado aqui.',principal:()=>'Esse já é o número principal da empresa (Chat da LeadVox, logo acima).',
 em_uso:()=>'Esse número já é usado por outra empresa na LeadVox IA.'};
export const CLIENTE_ERROS={nome:'Informe o nome da empresa (2 a 100 letras).',email:'Confira o e-mail do dono.',dias:'O teste grátis vai de 1 a 90 dias.',
 plataforma:'Esse é um login da equipe LeadVox: use o e-mail do cliente.',login:'Não deu para criar o login agora. Tente de novo em instantes.',
 proibido:'Só a LeadVox cria clientes por aqui.',banco:'O banco não respondeu. Tente de novo em instantes.'};
export const USUARIOS_ERROS={email:'Confira o e-mail.',papel:'Escolha a função: dono, admin ou membro.',
 so_dono:'Só o dono mexe em quem é dono ou dá a função de dono.',limite:'Hoje já entraram 30 pessoas novas nesta empresa. Tente amanhã ou fale com a LeadVox.',
 ja_membro:'Essa pessoa já entra no painel desta empresa.',principal:'O dono principal da conta não pode ser removido nem mudar de função.',
 proprio:'Você não pode mudar nem remover o seu próprio acesso.',nao_encontrado:'Essa pessoa não está mais nesta empresa. Atualize a lista.',
 email_em_uso:'Esse e-mail já é o login de outra pessoa na LeadVox IA.',mesmo_email:'Esse já é o e-mail de login dessa pessoa.',
 plataforma:'O login da equipe LeadVox não se troca por aqui.',nao_trocou:'O e-mail não foi trocado. Tente de novo.',
 login:'Não deu para criar ou trocar o login agora. Tente de novo em instantes.',proibido:'Só o dono ou um admin da empresa mexe nos usuários.',
 empresa:'Empresa inválida.',banco:'O banco não respondeu. Tente de novo em instantes.'};
export function jwtPayload(token){
 try{const part=String(token).split('.')[1];return JSON.parse(Buffer.from(part.replace(/-/g,'+').replace(/_/g,'/'),'base64').toString('utf8'));}catch{return null;}
}
// Nova LeadVox (Z-PRO): o Motor não fala direto com a API dela, e sim com a ponte do n8n, que traduz o envio do Motor
// (resposta, transferência, nota, grupo) em chamadas da API v2. O tenant e o número da nova LeadVox ganham um deslocamento
// para nunca colidirem com os do CRM antigo na mesma tabela do motor.
const PONTE_SAIDA=process.env.PONTE_NL_SAIDA||'https://n8n.leadvox.com.br/webhook/a6f0c0de-0b1e-4d6b-9a55-5d1d0e0a0003/nl-saida/v1';
export const DESLOCA_NL=100000;
// O que o banco do motor guarda para ligar a conta ao número: {tenant, sessao, url} ou null se não der para saber o número.
export async function ligacaoMotor({root,apiId,token,fetchImpl=fetch}){
 if(ehNovaLeadvox(root)){
  const c=await createChatClient({root,apiId,token,fetchImpl}).canal();
  return {tenant:DESLOCA_NL+c.tenantId,sessao:DESLOCA_NL+c.sessionId,url:PONTE_SAIDA+'/api/external/'+apiId+'/?token='+encodeURIComponent(token)};
 }
 const p=jwtPayload(token);
 if(!Number.isInteger(p?.tenantId)||!Number.isInteger(p?.sessionId))return null;
 return {tenant:p.tenantId,sessao:p.sessionId,url:root+'/api/external/'+apiId+'/?token='+encodeURIComponent(token)};
}
export const NICHES=['automotivo','imoveis','saude','advocacia','educacao','varejo','viagens','outro'];
const AI_ROLES=['SDR','Atendimento','Recepção','Suporte','Pós-venda','Cobrança'];
const AI_FLAGS=['aiActive','capAudioIn','capAudioOut','capImage','capDoc','capSheet'];
// Identidade da loja no convite em PDF: textos curtos, logo só da pasta pública do painel (lv-estoque), cor #rrggbb.
export function cleanLoja(v){
 if(!v||typeof v!=='object'||Array.isArray(v))throw Error('settings');
 const t=(x,n)=>typeof x==='string'?x.replace(/[\u0000-\u001f<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,n):'';
 const logo=t(v.logo,400);
 if(logo&&!logo.startsWith(URL_BASE+'/storage/v1/object/public/lv-estoque/'))throw Error('settings');
 const cnpj=t(v.cnpj,20);
 if(cnpj&&cnpj.replace(/\D/g,'').length!==14)throw Error('settings');
 const cor=t(v.cor,7);
 return {nome:t(v.nome,80),razao:t(v.razao,120),cnpj,telefone:t(v.telefone,20),whatsapp:t(v.whatsapp,20),email:t(v.email,120),
  endereco:t(v.endereco,160),site:t(v.site,120),instagram:t(v.instagram,40),cor:/^#[0-9a-f]{6}$/i.test(cor)?cor.toLowerCase():'',logo};
}
// Explicit allowlist; CRM tokens and passwords are never accepted as workspace settings.
export function cleanSettings(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('settings');
 const out={};
 for(const [k,v] of Object.entries(input)){
  if(k==='displayName'&&typeof v==='string')out[k]=v.trim().slice(0,100);
  else if(k==='aiName'&&typeof v==='string')out[k]=v.trim().slice(0,40);
  else if(k==='aiRole'&&AI_ROLES.includes(v))out[k]=v;
  else if(k==='aiDescription'&&typeof v==='string')out[k]=v.trim().slice(0,500);
  else if(AI_FLAGS.includes(k)&&typeof v==='boolean')out[k]=v;
  else if(k==='niche'&&NICHES.includes(v))out[k]=v;
  else if(k==='whatsapp'&&typeof v==='string'&&/^\d{10,13}$/.test(v.replace(/\D/g,'')))out[k]=v.replace(/\D/g,'');
  else if(k==='whatsapp'&&v==='')out[k]='';
  else if((k==='billingEnabled'||k==='onboarded')&&typeof v==='boolean')out[k]=v;
  else if(k==='loja')out[k]=cleanLoja(v);
  else throw Error('settings');
 }
 return out;
}
// Arquivos da IA: confere o conteúdo de verdade, não o nome. Vídeo em H.265 o WhatsApp não reproduz.
const MATERIAL_MAX=16777216,MATERIAL_PASTA=URL_BASE+'/storage/v1/object/public/lv-materiais/';
export function tipoDoArquivo(b){
 if(!b||b.length<500)return {erro:'Esse arquivo está vazio ou incompleto.'};
 if(b.subarray(0,5).toString('latin1')==='%PDF-')return {tipo:'pdf',mime:'application/pdf',ext:'pdf'};
 const foto=b[0]===0xff&&b[1]===0xd8&&b[2]===0xff?['image/jpeg','jpg']:b.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))?['image/png','png']:null;
 if(foto){if(b.length>5242880)return {erro:'A imagem pode ter até 5 MB.'};return {tipo:'imagem',mime:foto[0],ext:foto[1]};}
 if(b.subarray(4,8).toString('latin1')==='ftyp'){
  if(b.includes('hvc1')||b.includes('hev1'))return {erro:'Esse vídeo está em H.265, que o WhatsApp não reproduz. Exporte em MP4 H.264.'};
  return {tipo:'video',mime:'video/mp4',ext:'mp4'};
 }
 return {erro:'Envie um vídeo MP4, um PDF ou uma imagem JPG ou PNG.'};
}
export function createAccountApi({fetchImpl=fetch,allowLocal=false,dns,fetchSites,segredoDominio,chaveGoogle,esperaChave=3000,lookupSites,zpro,chaveServico}={}){
 const ZPRO=zpro??configuracaoZpro(),CHAVE_SERVICO=chaveServico??process.env.SUPABASE_SERVICE_KEY??'',fichasUsadas=memoriaDeUso();
 // avaliações do Google pelo link do Maps (Site da loja): chave da LeadVox na API do Google Places
 const CHAVE_GOOGLE=chaveGoogle??process.env.GOOGLE_PLACES_KEY??'',buscasGoogle=new Map();
 // domínio próprio do site: a verificação sai para a internet (DNS e HTTPS) e assina o resultado para o banco
 const SEGREDO_DOMINIO=segredoDominio??process.env.SITE_DOMINIO_SEGREDO??'',verificacoes=new Map(),hostsCache=new Map();
 const assistentes=new Map(); // assistente "Monte sua IA": uma montagem por empresa a cada 15 s
 const attempts=new Map(),testesGrupo=new Map(),simulacoes=new Map(); // testesGrupo: um teste de grupo a cada 20 s; simulacoes: uma mensagem de teste por vez
 const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
 async function upstream(route,{method='GET',body,token,prefer='return=representation'}={}){
  let r;try{r=await fetchImpl(URL_BASE+route,{method,headers:{apikey:KEY,Authorization:'Bearer '+(token||KEY),'Content-Type':'application/json',Prefer:prefer},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000),redirect:'error'});}catch{throw {status:503,message:'Serviço temporariamente indisponível.'};}
  const data=await r.json().catch(()=>null);
  // detalhe: o motivo do banco (ex.: forbidden, invalid), para as rotas traduzirem; não vai para a tela
  if(!r.ok)throw {status:r.status===429?429:400,message:r.status===429?'Muitas tentativas. Aguarde alguns minutos.':'Não foi possível concluir. Confira os dados e tente novamente.',detalhe:String(data?.message||data?.hint||'').slice(0,300)};
  return data;
 }
 // O painel faz várias chamadas juntas e o token de renovação só vale uma vez: todas usam a mesma renovação.
 const renovacoes=new Map();
 function renovarSessao(refresh){
  const agora=Date.now();
  for(const [k,v] of renovacoes)if(v.ate<agora)renovacoes.delete(k);
  let r=renovacoes.get(refresh);
  if(!r){
   r={ate:agora+30000,p:upstream('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:refresh}})};
   renovacoes.set(refresh,r);r.p.catch(()=>renovacoes.delete(refresh));
  }
  return r.p;
 }
 // False until database/platform_admin.sql has been applied.
 async function isPlatformAdmin(token){try{return (await upstream('/rest/v1/rpc/lv_is_platform_admin',{method:'POST',token,body:{}}))===true;}catch{return false;}}
 // Usuário da LeadVox da empresa (Credenciais de API): as rotas da tela da LeadVox só abrem com ele desde 17/11/2026.
 // Quem chega aqui já leu o token da conexão (dono, admin ou Super Admin); o login fica 10 min na memória, por empresa.
 const sessoesChat=new Map();
 async function sessaoChat(org,authToken,root){
  let s;try{s=(await upstream('/rest/v1/rpc/lv_integration_secret',{method:'POST',token:authToken,body:{org,prov:'leadvox_usuario'}}))?.[0];}catch{s=null;}
  const email=String(s?.settings?.email||''),senha=String(s?.secret||'');
  if(!email||!senha)return null;
  return async renovar=>{
   const c=sessoesChat.get(org);
   if(!renovar&&c&&c.ate>Date.now()&&c.email===email&&c.root===root)return c.jwt;
   const r=await entrarUsuarioChat({root,email,senha,fetchImpl});
   if(sessoesChat.size>2000)sessoesChat.clear();
   sessoesChat.set(org,{jwt:r.jwt,ate:Date.now()+10*60e3,email,root});
   return r.jwt;
  };
 }
 const clienteChat=async(org,authToken,row)=>createChatClient({root:row.api_root,apiId:row.api_id,token:row.token,fetchImpl,sessao:ehNovaLeadvox(row.api_root)?null:await sessaoChat(org,authToken,row.api_root)});
 const LOGIN_RECUSADO='A LeadVox não aceitou o usuário salvo em Credenciais de API. Confira o e-mail e a senha desse usuário.';
 const SEM_USUARIO='A LeadVox passou a pedir o login de um usuário para funis, oportunidades, departamentos e origens. Conecte um usuário da LeadVox em Credenciais de API.';
 // Tema do site da loja: público (o site chama de outro domínio), só leitura, guardado 60 s por loja.
 const temasCache=new Map();
 async function siteTema(req,res){
  const resp=(status,data,cache)=>{res.writeHead(status,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Cache-Control':cache||'no-store'});res.end(req.method==='HEAD'?undefined:JSON.stringify(data));};
  if(!['GET','HEAD'].includes(req.method))return resp(405,{tema:null});
  const loja=new URL(req.url,'https://localhost').searchParams.get('loja')||'';
  if(!/^[a-z0-9-]{3,60}$/.test(loja))return resp(400,{tema:null});
  const agora=Date.now(),guardado=temasCache.get(loja);
  if(guardado&&guardado.ate>agora)return resp(200,guardado.dados,'public, max-age=60');
  let dados;try{dados=await upstream('/rest/v1/rpc/lv_site_publico',{method:'POST',body:{p_conta:loja}});}catch{return resp(200,{tema:null},'no-store');}
  dados=dados&&typeof dados==='object'?dados:{tema:null};
  if(temasCache.size>2000)temasCache.clear();
  temasCache.set(loja,{ate:agora+60000,dados});
  resp(200,dados,'public, max-age=60');
 }
 // Dados do site da loja (modelo, identidade e estoque): públicos, guardados 60 s por loja.
 const dadosCache=new Map();
 // dados do site de uma loja, guardados 60 s; null quando o banco não responde
 async function obterDados(loja){
  const agora=Date.now(),guardado=dadosCache.get(loja);
  if(guardado&&guardado.ate>agora)return guardado.dados;
  let dados;try{dados=await upstream('/rest/v1/rpc/lv_site_dados',{method:'POST',body:{p_conta:loja}});}catch{return null;}
  dados=dados&&typeof dados==='object'?dados:{ativo:false};
  if(dadosCache.size>500)dadosCache.clear();
  dadosCache.set(loja,{ate:agora+60000,dados});
  return dados;
 }
 async function siteDados(req,res,soEstoque){
  const resp=(status,data,cache)=>{res.writeHead(status,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Cache-Control':cache||'no-store'});res.end(req.method==='HEAD'?undefined:JSON.stringify(data));};
  if(!['GET','HEAD'].includes(req.method))return resp(405,{ativo:false});
  const q=new URL(req.url,'https://localhost').searchParams,loja=q.get('loja')||'',formato=q.get('modelo')||'';
  if(!/^[a-z0-9-]{3,60}$/.test(loja))return resp(400,{ativo:false});
  const dados=/^demo(-|$)/.test(loja)&&soEstoque?{ativo:true,itens:lojaDemoFiel(formato).itens}:await obterDados(loja);
  if(!dados)return resp(503,{ativo:false,erro:'indisponivel'});
  // estoque no formato que os sites originais leem (modelos fiéis)
  if(soEstoque)return resp(200,dados.ativo?estoqueDoModelo(formato,estoqueParaSite(dados.itens,mostrarDo(dados.identidade))):estoqueDoModelo(formato,[]),'public, max-age=60');
  resp(200,dados,'public, max-age=60');
 }
 const api=async(req,res,pathname)=>{
  if(pathname==='/api/site/tema'){await siteTema(req,res);return true;}
  if(pathname==='/api/site/dados'){await siteDados(req,res,false);return true;}
  if(pathname==='/api/site/estoque'){await siteDados(req,res,true);return true;}
  if(!pathname.startsWith('/api/account/'))return false;
  const host=req.headers.host||'';
  const local=allowLocal&&/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host);
  // Only the TLS proxy may supply this header in production.
  const secure=req.socket.encrypted||req.headers['x-forwarded-proto']==='https';
  if(!secure&&!local){send(res,426,{error:'Use o endereço HTTPS para entrar na sua conta.'});return true;}
  if(!['GET','POST'].includes(req.method)){send(res,405,{error:'Método não permitido'});return true;}
  if(req.method==='POST'){
   const expected=(secure?'https://':'http://')+host;
   if(req.headers.origin!==expected){send(res,403,{error:'Origem inválida'});return true;}
  }
  const lerCookie=nome=>{
   const c=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(nome+'='));
   try{return c?decodeURIComponent(c.slice(nome.length+1)):'';}catch{return '';}
  };
  const token=lerCookie('__Host-lv_session'),renova=lerCookie('__Host-lv_renova');
  const COOKIE='; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=';
  // O acesso vale 1 hora; a renovação (30 dias no mesmo aparelho) só existe neste cookie e nunca chega à página.
  const setSession=(session)=>res.setHeader('Set-Cookie',[
   '__Host-lv_session='+encodeURIComponent(session.access_token)+COOKIE+Math.min(Number(session.expires_in)||3600,3600),
   ...(session.refresh_token?['__Host-lv_renova='+encodeURIComponent(session.refresh_token)+COOKIE+2592000]:[])]);
  const limparSessao=()=>res.setHeader('Set-Cookie',['__Host-lv_session=','__Host-lv_renova='].map(c=>c+COOKIE+'0'));
  try{
   let body={},arquivo=null;
   const action=pathname.slice('/api/account/'.length);
   if(req.method==='POST'&&action==='material-arquivo'){
    // arquivo da IA: vem cru (vídeo de até 16 MB), não em JSON
    const partes=[];let total=0;
    for await(const chunk of req){total+=chunk.length;if(total>MATERIAL_MAX)throw {status:413,message:'O arquivo pode ter até 16 MB, o limite do WhatsApp para vídeo.'};partes.push(chunk);}
    arquivo=Buffer.concat(partes);
   }else if(req.method==='POST'){
    // foto do estoque vem em base64 (já reduzida no aparelho): só essa ação aceita corpo maior
    const limite=action==='estoque-foto'?2900000:110000;
    let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>limite)throw {status:413,message:action==='estoque-foto'?'A foto é grande demais (até 2 MB).':'Dados muito grandes.'};}
    try{body=JSON.parse(raw||'{}');}catch{throw {status:400,message:'Dados inválidos.'};}
   }
   if(action==='zpro'&&req.method==='POST'){
    // Entrada pela nova LeadVox: o ZPro assina quem abriu o aplicativo; aqui só se confere e se abre a sessão da empresa ligada a ele.
    const agora=Date.now(),ipz=String(req.headers['x-forwarded-for']||'').split(',').pop().trim()||req.socket.remoteAddress||'unknown';
    for(const [k,v] of attempts)if(v.until<agora)attempts.delete(k);
    const az=attempts.get('z'+ipz)||{count:0,until:agora+900000};az.count++;attempts.set('z'+ipz,az);
    if(az.count>40||attempts.size>10000)throw {status:429,message:'Muitas tentativas. Aguarde alguns minutos.'};
    if(!CHAVE_SERVICO)throw {status:503,message:'A entrada pela nova LeadVox ainda não foi configurada.'};
    const f=conferirFicha(body.ficha,{...ZPRO,agora,uso:fichasUsadas});
    const quem=await fetchImpl(URL_BASE+'/rest/v1/rpc/lv_zpro_resolver',{method:'POST',headers:{apikey:CHAVE_SERVICO,Authorization:'Bearer '+CHAVE_SERVICO,'Content-Type':'application/json'},body:JSON.stringify({p_iss:f.iss,p_tenant:f.tenantId,p_user:f.userId}),signal:AbortSignal.timeout(12000),redirect:'error'}).then(r=>r.ok?r.json():null).catch(()=>null);
    if(!quem?.email)throw {status:403,message:'Esta empresa ainda não está ligada à LeadVox IA. Fale com o suporte da LeadVox.'};
    const cab={apikey:CHAVE_SERVICO,Authorization:'Bearer '+CHAVE_SERVICO,'Content-Type':'application/json'};
    const link=await fetchImpl(URL_BASE+'/auth/v1/admin/generate_link',{method:'POST',headers:cab,body:JSON.stringify({type:'magiclink',email:quem.email}),signal:AbortSignal.timeout(12000),redirect:'error'}).then(r=>r.ok?r.json():null).catch(()=>null);
    const hash=link?.hashed_token||link?.properties?.hashed_token;
    if(!hash)throw {status:502,message:'Não foi possível abrir a sua conta agora. Tente de novo.'};
    const sessao=await fetchImpl(URL_BASE+'/auth/v1/verify',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({type:'magiclink',token_hash:hash}),signal:AbortSignal.timeout(12000),redirect:'error'}).then(r=>r.ok?r.json():null).catch(()=>null);
    if(!sessao?.access_token)throw {status:502,message:'Não foi possível abrir a sua conta agora. Tente de novo.'};
    setSession(sessao);
    send(res,200,{ok:true,embutido:true,tipo:quem.tipo,nome:f.nome});
    return true;
   }
   const publicActions=['login','signup','verify','recover'];
   if(publicActions.includes(action)){
    if(req.method!=='POST')throw {status:405,message:'Método não permitido.'};
    // Atrás do proxy, o endereço da conexão é o do proxy (todos os clientes juntos): vale o último salto, que o próprio proxy escreve.
    const now=Date.now(),ip=String(req.headers['x-forwarded-for']||'').split(',').pop().trim()||req.socket.remoteAddress||'unknown';
    for(const [key,v] of attempts)if(v.until<now)attempts.delete(key);
    const a=attempts.get(ip)||{count:0,until:now+900000};a.count++;attempts.set(ip,a);
    if(a.count>20||attempts.size>10000)throw {status:429,message:'Muitas tentativas. Aguarde alguns minutos.'};
    if(typeof body.email!=='string'||body.email.length>254||!/^\S+@\S+\.\S+$/.test(body.email))throw {status:400,message:'Informe um e-mail válido.'};
    const email=body.email.trim().toLowerCase();
    if(action==='signup'||action==='login'){
     if(typeof body.password!=='string'||body.password.length<(action==='signup'?12:1)||body.password.length>128)throw {status:400,message:'Use uma senha de 12 a 128 caracteres.'};
     if(action==='signup'&&body.aceite!==true)throw {status:400,message:'Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.'};
     // O aceite fica no próprio login (versão e data), sem tabela nova.
     const data=await upstream(action==='login'?'/auth/v1/token?grant_type=password':'/auth/v1/signup',{method:'POST',
      body:action==='signup'?{email,password:body.password,data:{termos_versao:TERMOS_VERSAO,termos_aceite_em:new Date().toISOString()}}:{email,password:body.password}});
     if(data?.access_token){setSession(data);send(res,200,{authenticated:true});}else send(res,200,{confirmationRequired:true,message:'Confira seu e-mail para confirmar o cadastro.'});
    }else if(action==='verify'){
     if(!['signup','recovery'].includes(body.type)||!/^\d{6,10}$/.test(body.code||''))throw {status:400,message:'Confira o código recebido por e-mail.'};
     const data=await upstream('/auth/v1/verify',{method:'POST',body:{email,token:body.code,type:body.type}});
     if(!data?.access_token)throw {status:400,message:'Código inválido ou expirado.'};setSession(data);send(res,200,{authenticated:true});
    }else{
     await upstream('/auth/v1/recover',{method:'POST',body:{email}});
     send(res,200,{message:'Se houver uma conta, você receberá instruções por e-mail.'});
    }
    return true;
   }
   if(!token&&!renova)throw {status:401,message:'Entre na sua conta.'};
   let authToken=token,user=null;
   // Serviço fora do ar não é sessão vencida: não derruba ninguém nem gasta a renovação.
   if(token){try{user=await upstream('/auth/v1/user',{token});}catch(e){if(e.status===503)throw e;}}
   if(!user&&renova){
    let s;try{s=await renovarSessao(renova);}catch(e){if(e.status===503||e.status===429)throw e;}
    if(!s?.access_token){limparSessao();throw {status:401,message:'Sessão expirada. Entre novamente.'};}
    setSession(s);authToken=s.access_token;
    user=await upstream('/auth/v1/user',{token:authToken}).catch(e=>{if(e.status===503)throw e;return null;});
   }
   if(!user)throw {status:401,message:'Sessão expirada. Entre novamente.'};
   if(!user?.id||!user.email_confirmed_at)throw {status:401,message:'Confirme seu e-mail antes de continuar.'};
   if(action==='billing'){await handleBilling({req,body,user,authToken,upstream,send,res});}
   else if(action==='logout'&&req.method==='POST'){
    // Sair limpa este aparelho mesmo se o serviço de login não responder agora.
    await upstream('/auth/v1/logout',{method:'POST',token:authToken,body:{}}).catch(()=>{});
    limparSessao();send(res,200,{ok:true});
   }else if(action==='password'&&req.method==='POST'){
    if(typeof body.password!=='string'||body.password.length<12||body.password.length>128)throw {status:400,message:'Use uma senha de 12 a 128 caracteres.'};
    await upstream('/auth/v1/user',{method:'PUT',token:authToken,body:{password:body.password}});send(res,200,{ok:true});
   }else if(action==='me'&&req.method==='GET'){
    // Through memberships: the platform owner can read every organization, but "me" lists only their own.
    const rows=await upstream('/rest/v1/lv_memberships?select=role,lv_organizations(id,name,trial_ends_at,created_at)&user_id=eq.'+user.id,{token:authToken});
    const organizations=(rows||[]).filter(r=>r.lv_organizations).map(r=>({...r.lv_organizations,role:r.role}));
    send(res,200,{user:{id:user.id,email:user.email},organizations,platformAdmin:await isPlatformAdmin(authToken),
     termos:{atual:TERMOS_VERSAO,aceito:user.user_metadata?.termos_versao||null}});
   }else if(action==='aceite'&&req.method==='POST'){
    if(body.versao!==TERMOS_VERSAO)throw {status:400,message:'Recarregue a página para ver a versão atual dos termos.'};
    await upstream('/auth/v1/user',{method:'PUT',token:authToken,body:{data:{termos_versao:TERMOS_VERSAO,termos_aceite_em:new Date().toISOString()}}});
    send(res,200,{ok:true,aceito:TERMOS_VERSAO});
   }else if(action==='admin'&&req.method==='GET'){
    if(!await isPlatformAdmin(authToken))throw {status:403,message:'Área exclusiva da LeadVox.'};
    const organizations=await upstream('/rest/v1/lv_organizations?select=id,name,trial_ends_at,created_at&order=created_at.desc&limit=500',{token:authToken});
    const workspaces=await upstream('/rest/v1/lv_workspace?select=organization_id,settings,updated_at&limit=500',{token:authToken});
    send(res,200,{organizations,workspaces});
   }else if(action==='assinatura'){
    // Assinatura da LeadVox: situação (aviso do topo, faturas) e abrir/trocar a assinatura pela função "cobranca".
    const org=req.method==='GET'?new URL(req.url,'https://localhost').searchParams.get('organization'):body.organization;
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    if(req.method==='GET'){send(res,200,await upstream('/rest/v1/rpc/lv_assinatura',{method:'POST',token:authToken,body:{org}}));return true;}
    let pedido;try{pedido=pedidoAssinatura({organization:org,plano:body.plano,forma:body.forma,documento:body.documento,email:body.email,telefone:body.telefone});}
    catch(e){throw {status:400,message:e.message};}
    pedido={organization:pedido.org,plano:pedido.plano,forma:pedido.forma,documento:pedido.documento,email:pedido.email,telefone:pedido.telefone};
    let r;try{r=await fetchImpl(URL_BASE+'/functions/v1/cobranca/assinar',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+authToken,'Content-Type':'application/json'},
     body:JSON.stringify(pedido),signal:AbortSignal.timeout(45000),redirect:'error'});}catch{throw {status:502,message:'A cobrança não respondeu. Tente de novo em instantes.'};}
    const j=await r.json().catch(()=>null);
    if(!r.ok||!j?.ok)throw {status:r.status===401?401:400,message:j?.erro||'Não deu para abrir a assinatura agora.'};
    send(res,200,{ok:true,link:j.link,vencimento:j.vencimento});
   }else if(action==='site-temas'){
    // Temas do site (Natal, Black Friday…) e a campanha em pop-up. Dono, admin e Super Admin; o banco confere tudo.
    const q=new URL(req.url,'https://localhost').searchParams;
    const org=req.method==='GET'?q.get('organization'):body.organization;
    if(!UUID_RE.test(org||''))throw {status:400,message:'Empresa inválida.'};
    const rpc=async(fn,args)=>{try{return await upstream('/rest/v1/rpc/'+fn,{method:'POST',token:authToken,body:{org,...args}});}
     catch(e){if(e.status===503||e.status===429)throw e;throw {status:403,message:'Só o dono ou um admin da empresa mexe no site.'};}};
    if(req.method==='GET')send(res,200,await rpc('lv_site_config',{}));
    else{
     const r=await rpc('lv_site_salvar',{cfg:body.config&&typeof body.config==='object'?body.config:{}});
     if(!r||r.ok!==true)throw {status:400,message:SITE_ERROS[r?.erro]||'Não deu para salvar. Confira os campos.'};
     if(typeof body.conta==='string')temasCache.delete(body.conta);
     send(res,200,{ok:true});
    }
   }else if(action==='site-google-avaliacoes'&&req.method==='POST'){
    // Puxa as avaliações de 4 e 5 estrelas do Google pelo link do Maps; o lojista confere e salva no site.
    const org=body.organization;if(!UUID_RE.test(org||''))throw {status:400,message:'Empresa inválida.'};
    try{await upstream('/rest/v1/rpc/lv_site_config',{method:'POST',token:authToken,body:{org}});}
    catch(e){if(e.status===503||e.status===429)throw e;throw {status:403,message:'Só o dono ou um admin da empresa mexe no site.'};}
    if(!CHAVE_GOOGLE)throw {status:503,message:'A busca de avaliações no Google ainda não foi ligada pela LeadVox. Por enquanto, copie as avaliações à mão.'};
    const agora=Date.now();if(agora-(buscasGoogle.get(org)||0)<10000)throw {status:429,message:'Espere alguns segundos antes de buscar de novo.'};
    buscasGoogle.set(org,agora);if(buscasGoogle.size>5000)buscasGoogle.clear();
    const r=await avaliacoesDoGoogle(String(body.link||'').slice(0,2000),{chave:CHAVE_GOOGLE,fetchImpl:fetchSites||fetch});
    if(!r.ok)throw {status:r.erro==='google'?502:400,message:{link:'Cole o link da loja no Google Maps (no Maps: Compartilhar → Copiar link).',lugar:'Não achei a loja no Google com esse link. Confira se é o link da página da loja no Maps.',
     chave:'A busca de avaliações no Google está com problema na chave da LeadVox. Avise o suporte.',google:'O Google não respondeu agora. Tente de novo em instantes.'}[r.erro]||'Não deu para buscar as avaliações.'};
    send(res,200,r);
   }else if(action==='site-dominio'){
    // Domínio próprio do site (Site da loja → Domínio). Dono, admin e Super Admin; o banco confere quem pode e guarda o resultado só com a assinatura do servidor.
    const q=new URL(req.url,'https://localhost').searchParams;
    const org=req.method==='GET'?q.get('organization'):body.organization;
    if(!UUID_RE.test(org||''))throw {status:400,message:'Empresa inválida.'};
    const rpc=async(fn,args={})=>{try{return await upstream('/rest/v1/rpc/'+fn,{method:'POST',token:authToken,body:{org,...args}});}
     catch(e){if(e.status===503||e.status===429)throw e;throw {status:403,message:'Só o dono ou um admin da empresa mexe no domínio do site.'};}};
    const confere=r=>{if(!r||r.ok!==true)throw {status:400,message:DOMINIO_ERROS[r?.erro]||'Não deu para salvar. Confira os campos.'};return r;};
    const montar=d=>({...d,destino:DESTINO,verificacaoLigada:!!SEGREDO_DOMINIO,
     principal:d?.dominio?principalDe(d.dominio):'',registros:d?.dominio?registrosDns({...d.dominio,hospedagem:d.hospedagem||{}}):[]});
    if(req.method==='GET'){send(res,200,montar(await rpc('lv_site_dominio')));return true;}
    const acao=String(body.acao||'');
    if(acao==='salvar'){
     const tipo=body.tipo==='subdominio'?'subdominio':'principal',d=normalizarDominio(body.dominio);
     if(!d)throw {status:400,message:DOMINIO_ERROS.dominio};
     confere(await rpc('lv_site_dominio_salvar',{p_dominio:d,p_tipo:tipo,p_preferido:body.preferido==='raiz'?'raiz':'www'}));
    }else if(acao==='remover'){confere(await rpc('lv_site_dominio_remover'));hostsCache.clear();}
    else if(acao==='verificar'){
     if(!SEGREDO_DOMINIO)throw {status:503,message:'A verificação de domínio ainda não foi ligada na hospedagem da LeadVox. A equipe já foi avisada pelo Super Admin.'};
     const agora=Date.now();if(agora-(verificacoes.get(org)||0)<10000)throw {status:429,message:'Espere alguns segundos antes de verificar de novo.'};
     verificacoes.set(org,agora);if(verificacoes.size>5000)verificacoes.clear();
     const d=await rpc('lv_site_dominio');if(!d?.dominio)throw {status:400,message:'Salve o endereço antes de verificar.'};
     const r=await verificarDominio({...d.dominio,conta:d.conta,hospedagem:d.hospedagem||{}},{...(dns?{dns}:{}),fetchImpl:fetchSites||fetch});
     const ts=Date.now();
     const g=await rpc('lv_site_dominio_resultado',{p_dominio:d.dominio.dominio,p_status:r.status,p_checagem:r,p_ts:ts,p_assinatura:assinarResultado(SEGREDO_DOMINIO,org,d.dominio.dominio,r.status,ts)});
     hostsCache.clear();confere(g);
    }else if(acao==='pedir'){confere(await rpc('lv_site_dominio_pedir',{p_nome:String(body.nome||'').slice(0,253)}));}
    else if(acao==='aceitar'){confere(await rpc('lv_site_dominio_pedido_aceitar',{p_id:Number(body.id)||0,p_titular:String(body.titular||'').slice(0,120),p_documento:String(body.documento||'').slice(0,20)}));}
    else if(acao==='cancelar'){confere(await rpc('lv_site_dominio_pedido_cancelar',{p_id:Number(body.id)||0}));}
    else throw {status:400,message:'Ação inválida.'};
    send(res,200,montar(await rpc('lv_site_dominio')));
   }else if(action==='site-modelo'&&req.method==='POST'){
    // Modelo do site, identidade (logo, cores, fonte), textos e contatos. O banco confere quem pode e cada campo.
    if(!UUID_RE.test(body.organization||''))throw {status:400,message:'Empresa inválida.'};
    let r;try{r=await upstream('/rest/v1/rpc/lv_site_modelo_salvar',{method:'POST',token:authToken,body:{org:body.organization,
     p_modelo:typeof body.modelo==='string'?body.modelo:null,ident:body.identidade&&typeof body.identidade==='object'?body.identidade:{},p_publicado:body.publicado===true}});}
    catch(e){if(e.status===503||e.status===429)throw e;throw {status:403,message:'Só o dono ou um admin da empresa mexe no site.'};}
    if(!r||r.ok!==true)throw {status:400,message:SITE_ERROS[r?.erro]||'Não deu para salvar o site. Confira os campos.'};
    if(typeof body.conta==='string'){dadosCache.delete(body.conta);temasCache.delete(body.conta);}
    send(res,200,{ok:true});
   }else if(action==='usuarios-painel'){
    // Quem entra no painel da empresa: ver, cadastrar, trocar a função, remover e mandar a redefinição de senha.
    // Dono, admin e Super Admin; o banco confere quem pode o quê. Criar login e trocar e-mail passam pela função "usuarios",
    // a única com a chave de serviço. Nenhuma senha passa por aqui: a pessoa cria a dela pelo código de "Esqueci minha senha".
    const q=new URL(req.url,'https://localhost').searchParams;
    const org=req.method==='GET'?q.get('organization'):body.organization;
    if(!UUID_RE.test(org||''))throw {status:400,message:'Empresa inválida.'};
    const rpc=async(fn,args)=>{try{return await upstream('/rest/v1/rpc/'+fn,{method:'POST',token:authToken,body:{org,...args}});}
     catch(e){if(e.status===503||e.status===429)throw e;throw {status:403,message:'Só o dono ou um admin da empresa mexe nos usuários.'};}};
    const falha=r=>{if(!r||r.ok!==true)throw {status:400,message:USUARIOS_ERROS[r?.erro]||'Não deu para concluir. Atualize a lista e tente de novo.'};return r;};
    if(req.method==='GET')send(res,200,await rpc('lv_usuarios',{}));
    else{
     const acao=body.acao,alvo=String(body.alvo||'');
     if(acao==='convidar'||acao==='email'){
      if(acao==='convidar'&&!PAPEIS_PAINEL.includes(body.papel))throw {status:400,message:USUARIOS_ERROS.papel};
      if(acao==='email'&&(!UUID_RE.test(alvo)||!await isPlatformAdmin(authToken)))throw {status:403,message:'Só a LeadVox troca o e-mail de login.'};
      const email=String(body.email||'').trim().toLowerCase().slice(0,254);
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw {status:400,message:USUARIOS_ERROS.email};
      const corpo=acao==='convidar'?{organization:org,email,papel:body.papel}:{organization:org,alvo,email,avisar:body.avisar===true};
      let r;try{r=await fetchImpl(URL_BASE+'/functions/v1/usuarios/'+acao,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+authToken,'Content-Type':'application/json'},
       body:JSON.stringify(corpo),signal:AbortSignal.timeout(30000),redirect:'error'});}catch{throw {status:502,message:'O cadastro de usuários não respondeu. Tente de novo em instantes.'};}
      const j=await r.json().catch(()=>null);
      if(!j||typeof j.ok!=='boolean')throw {status:502,message:'O cadastro de usuários ainda não está ligado (função "usuarios"). Fale com a LeadVox.'};
      if(!j.ok)throw {status:r.status===401?401:r.status===403?403:400,message:USUARIOS_ERROS[j.erro]||'Não deu para concluir. Tente de novo em instantes.'};
      send(res,200,{ok:true,novo:j.novo===true,email:String(j.email||email),emailEnviado:j.emailEnviado===true});
     }else if(acao==='papel'||acao==='remover'||acao==='senha'){
      if(!UUID_RE.test(alvo))throw {status:400,message:USUARIOS_ERROS.nao_encontrado};
      if(acao==='papel'){
       if(!PAPEIS_PAINEL.includes(body.papel))throw {status:400,message:USUARIOS_ERROS.papel};
       send(res,200,falha(await rpc('lv_usuarios_papel',{alvo,papel:body.papel})));
      }else if(acao==='remover')send(res,200,falha(await rpc('lv_usuarios_remover',{alvo})));
      else{
       const r=falha(await rpc('lv_usuarios_senha',{alvo}));
       await upstream('/auth/v1/recover',{method:'POST',body:{email:r.email}});
       send(res,200,{ok:true,email:r.email});
      }
     }else throw {status:400,message:'Ação inválida.'};
    }
   }else if(action.startsWith('admin-')){
    // Super Admin: só o dono da plataforma (as funções do banco conferem de novo).
    if(!await isPlatformAdmin(authToken))throw {status:403,message:'Área exclusiva da LeadVox.'};
    const rpc=(fn,args={})=>upstream('/rest/v1/rpc/'+fn,{method:'POST',token:authToken,body:args});
    const q=new URL(req.url,'https://localhost').searchParams;
    const uuidOk=v=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v||'');
    if(action==='admin-empresas'&&req.method==='GET')send(res,200,{empresas:await rpc('lv_admin_empresas'),asaas:await rpc('lv_admin_asaas_status').catch(()=>({conectado:false}))});
    else if(action==='admin-consumo'&&req.method==='GET'){
     const ini=q.get('ini'),fim=q.get('fim');
     if(!/^\d{4}-\d{2}-\d{2}$/.test(ini||'')||!/^\d{4}-\d{2}-\d{2}$/.test(fim||'')||fim<ini||Date.parse(fim)-Date.parse(ini)>366*864e5)throw {status:400,message:'Escolha um período de até 366 dias.'};
     send(res,200,{dias:await rpc('lv_admin_consumo',{ini,fim})});
    }else if(action==='admin-relatorio'&&req.method==='GET'){
     // Relatórios do Painel LeadVox: os números de cada cliente no período. Sem relatorio_admin.sql no banco, devolve só o básico (conversas, respostas e custo).
     const ini=q.get('ini'),fim=q.get('fim');
     if(!/^\d{4}-\d{2}-\d{2}$/.test(ini||'')||!/^\d{4}-\d{2}-\d{2}$/.test(fim||'')||fim<ini||Date.parse(fim)-Date.parse(ini)>366*864e5)throw {status:400,message:'Escolha um período de até 366 dias.'};
     let r=null;try{r=await rpc('lv_admin_relatorio',{ini,fim});}catch{}
     if(r&&Array.isArray(r.dias))send(res,200,{dias:r.dias,anuncios:Array.isArray(r.anuncios)?r.anuncios:[],completo:true});
     else send(res,200,{dias:await rpc('lv_admin_consumo',{ini,fim}),anuncios:[],completo:false});
    }else if(action==='admin-acao'&&req.method==='POST'){
     if(!uuidOk(body.organization)||!['estender','plano','cortesia','suspender','reativar','obs','lembrete'].includes(body.acao))throw {status:400,message:'Ação inválida.'};
     const dados=body.dados&&typeof body.dados==='object'&&!Array.isArray(body.dados)?body.dados:{};
     send(res,200,await rpc('lv_admin_acao',{org:body.organization,acao:body.acao,dados}));
    }else if(action==='admin-cliente-novo'&&req.method==='POST'){
     // Novo cliente sem autocadastro: a função "usuarios" cria o login do dono (se faltar) e o banco cria a empresa com ele como dono.
     const nome=String(body.nome||'').trim().slice(0,100),email=String(body.email||'').trim().toLowerCase().slice(0,254),dias=body.dias===undefined?7:Number(body.dias);
     if(nome.length<2)throw {status:400,message:CLIENTE_ERROS.nome};
     if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw {status:400,message:CLIENTE_ERROS.email};
     if(!Number.isInteger(dias)||dias<1||dias>90)throw {status:400,message:CLIENTE_ERROS.dias};
     let r;try{r=await fetchImpl(URL_BASE+'/functions/v1/usuarios/cliente',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+authToken,'Content-Type':'application/json'},
      body:JSON.stringify({nome,email,dias}),signal:AbortSignal.timeout(30000),redirect:'error'});}catch{throw {status:502,message:'O cadastro de clientes não respondeu. Tente de novo em instantes.'};}
     const j=await r.json().catch(()=>null);
     if(!j||typeof j.ok!=='boolean')throw {status:502,message:'O cadastro de clientes ainda não está ligado (função "usuarios"). Fale com o suporte técnico.'};
     if(!j.ok)throw {status:r.status===401?401:r.status===403?403:400,message:j.erro==='ja_tem_empresa'?'Esse e-mail já é dono da empresa "'+String(j.empresa||'').slice(0,100)+'". Use outro e-mail ou abra essa empresa na lista.':CLIENTE_ERROS[j.erro]||'Não deu para criar o cliente. Tente de novo em instantes.'};
     send(res,200,{ok:true,id:String(j.id||''),nome:String(j.nome||nome),email:String(j.email||email),novo:j.novo===true,emailEnviado:j.emailEnviado===true});
    }else if(action==='admin-excluir'&&req.method==='POST'){
     // Excluir o cliente de vez: só o Super Admin, digitando o nome da empresa. O banco confere de novo.
     if(!uuidOk(body.organization)||typeof body.confirma!=='string'||!body.confirma.trim())throw {status:400,message:'Digite o nome da empresa para confirmar.'};
     const r=await rpc('lv_admin_excluir_empresa',{org:body.organization,confirma:body.confirma.slice(0,120)});
     const erros={confirmacao:'O nome digitado não confere com o da empresa.',propria_conta:'Esta é a sua própria empresa: ela não pode ser excluída por aqui.',assinatura_ativa:'Esta empresa ainda tem assinatura no Asaas. Cancele a assinatura antes de excluir.',nao_encontrada:'Empresa não encontrada. Atualize a lista.'};
     if(!r||r.ok!==true)throw {status:400,message:erros[r?.erro]||'Não deu para excluir a empresa.'};
     send(res,200,{ok:true,nome:r.nome});
    }else if(action==='admin-robos'&&req.method==='GET'){
     // Robôs da empresa: o que está ligado, em teste e o que falta configurar (sem segredos).
     if(!uuidOk(q.get('organization')))throw {status:400,message:'Empresa inválida.'};
     const robosAdm=await rpc('lv_admin_robos',{org:q.get('organization')});
     // IAs liberadas (limite de agentes e de números da LeadVox); sem o SQL das conexões, segue sem o número
     let limite=null;try{limite=(await rpc('lv_chat_conexoes',{org:q.get('organization')}))?.limite??null;}catch{}
     send(res,200,{...robosAdm,limite});
    }else if(action==='admin-limite-ias'&&req.method==='POST'){
     // Super Admin: quantas IAs o cliente pode criar; o mesmo número limita quantos números da LeadVox ele conecta.
     const limite=Number(body.limite);
     if(!uuidOk(body.organization)||!Number.isInteger(limite)||limite<1||limite>20)throw {status:400,message:'Escolha de 1 a 20 IAs.'};
     const r=await rpc('lv_admin_limite_ias',{org:body.organization,limite});
     if(!r?.ok)throw {status:400,message:r?.erro==='abaixo_do_uso'?'O cliente já tem '+r.agentes+' IA(s) criada(s). Arquive alguma antes de baixar o limite.':r?.erro==='sem_motor'?'O cliente ainda não ligou a IA (sem conta no motor).':'Não deu para mudar o limite.'};
     send(res,200,{ok:true,limite:r.limite});
    }else if(action==='admin-robo-ativo'&&req.method==='POST'){
     if(!uuidOk(body.organization)||!/^[a-z0-9-]{3,120}$/.test(body.agente||''))throw {status:400,message:'Robô inválido.'};
     const r=await rpc('lv_admin_robo_ativo',{org:body.organization,agente:body.agente,ativo:body.ativo===true});
     if(r&&r.ok===false)throw {status:400,message:motorErro(r,'Não deu para mudar o robô.')};
     send(res,200,await rpc('lv_admin_robos',{org:body.organization}));
    }else if(action==='admin-suporte'&&req.method==='POST'){
     if(!uuidOk(body.organization))throw {status:400,message:'Empresa inválida.'};
     if(body.encerrar===true)send(res,200,await rpc('lv_admin_suporte_encerrar',{org:body.organization}));
     else{const horas=Number(body.horas);if(![1,2,4,8].includes(horas))throw {status:400,message:'Escolha por quanto tempo.'};
      send(res,200,await rpc('lv_admin_suporte',{org:body.organization,horas,motivo:String(body.motivo||'').slice(0,200)}));}
    }else if(action==='admin-asaas'&&req.method==='POST'){
     // Conecta o Asaas da LeadVox: testa a chave, cria (ou atualiza) o retorno de pagamentos no Asaas e guarda tudo no Vault.
     const ambiente=body.ambiente==='production'?'production':body.ambiente==='sandbox'?'sandbox':'';
     const chave=typeof body.chave==='string'?body.chave.trim():'';
     try{await testAsaas({environment:ambiente,apiKey:chave,fetchImpl});}catch(e){if(e instanceof ConnectionError)throw {status:400,message:e.message};throw e;}
     const base=ambiente==='production'?'https://api.asaas.com/v3':'https://api-sandbox.asaas.com/v3';
     const asaas=async(metodo,caminho,dados)=>{let r;try{r=await fetchImpl(base+caminho,{method:metodo,headers:{access_token:chave,Accept:'application/json','Content-Type':'application/json','User-Agent':'LeadVoxIA/1.0'},
      body:dados?JSON.stringify(dados):undefined,signal:AbortSignal.timeout(15000),redirect:'error'});}catch{throw {status:502,message:'Não deu para falar com o Asaas agora.'};}
      const j=await r.json().catch(()=>({}));if(!r.ok)throw {status:400,message:'O Asaas recusou o retorno de pagamentos: '+String(j.errors?.[0]?.description||r.status).slice(0,160)};return j;};
     const url=URL_BASE+'/functions/v1/cobranca/asaas',token=randomBytes(24).toString('hex');
     const retorno={name:'LeadVox IA · assinaturas',url,email:user.email,enabled:true,interrupted:false,apiVersion:3,authToken:token,sendType:'SEQUENTIALLY',
      events:['PAYMENT_CREATED','PAYMENT_UPDATED','PAYMENT_CONFIRMED','PAYMENT_RECEIVED','PAYMENT_OVERDUE','PAYMENT_DELETED','PAYMENT_REFUNDED','PAYMENT_CHARGEBACK_REQUESTED','SUBSCRIPTION_DELETED']};
     const existentes=(await asaas('GET','/webhooks?limit=100')).data||[];
     const ja=existentes.find(w=>w.url===url);
     await asaas('POST',ja?'/webhooks/'+encodeURIComponent(ja.id):'/webhooks',retorno);
     await rpc('lv_admin_asaas_gravar',{ambiente,chave,token_retorno:token});
     send(res,200,await rpc('lv_admin_asaas_status'));
    }else if(action==='admin-rastreio'){
     // Módulo extra "Rastreamento de anúncios": o Super Admin libera ou tira por empresa (registrado no histórico).
     const org=req.method==='GET'?q.get('organization'):body.organization;
     if(!uuidOk(org))throw {status:400,message:'Empresa inválida.'};
     if(req.method==='POST'&&typeof body.liberar!=='boolean')throw {status:400,message:'Ação inválida.'};
     try{send(res,200,await rpc('lv_admin_rastreio',{org,liberar:req.method==='POST'?body.liberar:null}));}
     catch{throw {status:409,message:'O módulo de rastreamento ainda não foi instalado no banco (rastreio.sql).'};}
    }else if(action==='admin-dominios'&&req.method==='GET'){
     // domínios das lojas, pedidos de registro e hospedagem (GitHub Pages ou LeadVox)
     try{send(res,200,{...await rpc('lv_admin_dominios'),destino:DESTINO,verificacaoLigada:!!SEGREDO_DOMINIO});}
     catch{throw {status:409,message:'Rode site_dominio.sql para ver os domínios.'};}
    }else if(action==='admin-dominio-chave'&&req.method==='GET'){send(res,200,{chave:await rpc('lv_admin_dominio_chave'),ligada:!!SEGREDO_DOMINIO});}
    else if(action==='admin-dominio-disponivel'&&req.method==='POST'){send(res,200,await consultarDisponibilidade(body.nome,{fetchImpl:fetchSites||fetch}));}
    else if(action==='admin-dominio-cotar'&&req.method==='POST'){
     const n=v=>v===''||v==null?null:Number(String(v).replace(',','.'));
     const r=await rpc('lv_admin_dominio_cotar',{p_id:Number(body.id)||0,p_disponivel:body.disponivel===true,p_valor_registro:n(body.valorRegistro),p_valor_renovacao:n(body.valorRenovacao),
      p_inclusa:typeof body.inclusa==='boolean'?body.inclusa:null,p_responsavel:body.responsavel==='leadvox'?'leadvox':body.responsavel==='loja'?'loja':null,p_obs:String(body.observacao||'').slice(0,400)});
     if(!r||r.ok!==true)throw {status:400,message:DOMINIO_ERROS[r?.erro]||'Não deu para salvar a cotação.'};
     send(res,200,await rpc('lv_admin_dominios'));
    }else if(action==='admin-dominio-registrado'&&req.method==='POST'){
     const r=await rpc('lv_admin_dominio_registrado',{p_id:Number(body.id)||0});
     if(!r||r.ok!==true)throw {status:400,message:DOMINIO_ERROS[r?.erro]||'Não deu para marcar como registrado.'};
     send(res,200,await rpc('lv_admin_dominios'));
    }else if(action==='admin-site-hospedagem'&&req.method==='POST'){
     if(!uuidOk(body.organization))throw {status:400,message:'Empresa inválida.'};
     const r=await rpc('lv_admin_site_hospedagem',{org:body.organization,p_tipo:body.tipo==='github'?'github':'leadvox',p_repo:String(body.repo||'').trim().slice(0,140)});
     if(!r||r.ok!==true)throw {status:400,message:DOMINIO_ERROS[r?.erro]||'Não deu para salvar a hospedagem.'};
     send(res,200,await rpc('lv_admin_dominios'));
    }else if(action==='admin-fichas'&&req.method==='GET'){
     // Fichas de cadastro (Ficha de Implantação): a lista com o cliente ligado a cada uma.
     try{send(res,200,{fichas:await rpc('lv_admin_fichas')});}
     catch{throw {status:409,message:'Rode fichas_painel.sql para ver as fichas no painel.'};}
    }else if(action==='admin-ficha'&&req.method==='GET'){
     if(!/^[a-z0-9-]{3,60}$/.test(q.get('id')||''))throw {status:400,message:'Ficha inválida.'};
     const ficha=await rpc('lv_admin_ficha',{p_id:q.get('id')});
     if(!ficha)throw {status:404,message:'Ficha não encontrada. Atualize a lista.'};
     send(res,200,{ficha});
    }else if(action==='admin-ficha-vincular'&&req.method==='POST'){
     // liga a ficha a um cliente; organization vazio desliga
     const org=body.organization||null;
     if(!/^[a-z0-9-]{3,60}$/.test(body.id||'')||(org!==null&&!uuidOk(org)))throw {status:400,message:'Ficha ou empresa inválida.'};
     const r=await rpc('lv_admin_ficha_vincular',{p_id:body.id,org});
     if(!r||r.ok!==true)throw {status:400,message:r?.erro==='empresa'?'Empresa não encontrada. Atualize a lista.':'Ficha não encontrada. Atualize a lista.'};
     send(res,200,{fichas:await rpc('lv_admin_fichas')});
    }else if(action==='admin-rastreio-lista'&&req.method==='GET'){
     try{send(res,200,{empresas:await rpc('lv_admin_rastreio_lista')});}
     catch{throw {status:409,message:'Rode rastreio_contas.sql para ver a lista do rastreamento.'};}
    }else throw {status:404,message:'Não encontrado.'};
   }else if(action==='motor'){
    const q=new URL(req.url,'https://localhost').searchParams;
    const org=req.method==='GET'?q.get('organization'):body.organization;
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    const rpc=async(fn,args)=>upstream('/rest/v1/rpc/'+fn,{method:'POST',token:authToken,body:{org,...args}});
    const falha=(r,msg)=>{if(r&&r.ok===false)throw {status:400,message:motorErro(r,msg)};return r;};
    if(req.method==='GET'){
     const agente=q.get('agente');
     if(agente){if(!/^[a-z0-9-]{3,120}$/.test(agente))throw {status:400,message:'Agente inválido.'};const r=await rpc('lv_motor_agente',{agente});if(!r)throw {status:404,message:'Agente não encontrado.'};return send(res,200,r),true;}
     let st;try{st=await rpc('lv_motor_status',{});}catch{return send(res,200,{setupPending:true}),true;}
     return send(res,200,st),true;
    }
    const acao=body.acao;
    // Uses the LeadVox connection saved in Credenciais: tenant and session come from the token itself.
    const conectar=async()=>{
     let rows;try{rows=await upstream('/rest/v1/rpc/lv_chat_secret',{method:'POST',token:authToken,body:{org}});}catch{rows=[];}
     const c=rows?.[0];if(!c)return {ok:false,erro:'sem_credencial'};
     let lig;try{lig=await ligacaoMotor({root:c.api_root,apiId:c.api_id,token:c.token,fetchImpl});}
     catch(e){return e?.code==='CHAT_SESSION_UNKNOWN'?{ok:false,erro:'canal_desconhecido',detalhe:(e.tentativas||[]).join('; ').slice(0,400)}:e?.code==='CHAT_UNAUTHORIZED'?{ok:false,erro:'token_recusado'}:{ok:false,erro:'token_sem_sessao'};}
     if(!lig)return {ok:false,erro:'token_sem_sessao'};
     return rpc('lv_motor_conectar',{tenant:lig.tenant,sessao:lig.sessao,url:lig.url});
    };
    try{
     if(acao==='vincular'){await rpc('lv_motor_vincular',{});const r=await conectar();if(r?.ok===false&&r.erro!=='sem_credencial')falha(r,'Conta criada, mas não deu para ligar a LeadVox.');}
     else if(acao==='conectar')falha(await conectar(),'Não deu para ligar a LeadVox ao motor.');
     else if(acao==='criar'){
      if(!/^[a-z]{2,30}$/.test(body.tipo||''))throw {status:400,message:'Escolha o tipo de agente.'};
      falha(await rpc('lv_motor_criar_agente',{tipo:body.tipo,config:{}}),'Não deu para criar o agente.');
     }else if(acao==='salvar'){
      if(!/^[a-z0-9-]{3,120}$/.test(body.agente||'')||!body.config||typeof body.config!=='object'||Array.isArray(body.config)||JSON.stringify(body.config).length>300000)throw {status:400,message:'Configuração inválida.'};
      const r=await rpc('lv_motor_salvar_agente',{agente:body.agente,config:body.config,versao_base:Number.isInteger(body.versaoBase)?body.versaoBase:null,concluir:body.concluir===true});
      falha(r,'Não deu para salvar o agente.');return send(res,200,r),true;
     }else if(acao==='lugar'){
      // departamento da LeadVox onde o agente atende e se ele é a porta de entrada
      if(!/^[a-z0-9-]{3,120}$/.test(body.agente||''))throw {status:400,message:'Agente inválido.'};
      const dep=body.departamento===null||body.departamento===''?null:Number(body.departamento);
      if(dep!==null&&(!Number.isInteger(dep)||dep<1))throw {status:400,message:'Escolha o departamento.'};
      let r;try{r=await rpc('lv_motor_lugar',{agente:body.agente,departamento:dep,entrada:body.entrada===true});}
      catch{throw {status:400,message:'Não deu para salvar onde o agente atende. Falta liberar no banco (lugar.sql) ou só o dono pode mudar.'};}
      falha(r,'Não deu para salvar onde o agente atende.');
     }else if(acao==='ativo'){
      if(!/^[a-z0-9-]{3,120}$/.test(body.agente||''))throw {status:400,message:'Agente inválido.'};
      let r=await rpc('lv_motor_ativo',{agente:body.agente,ativo:body.ativo===true});
      // A IA foi criada antes de conectar a LeadVox: com a LeadVox já em Credenciais, liga o número ao motor e tenta de novo.
      if(body.ativo===true&&r?.ok===false&&r.erro==='pendencias'&&Array.isArray(r.pendencias)&&r.pendencias.includes('sem_conexao')){
       const cx=await conectar();
       // sem LeadVox em Credenciais: vale a lista de pendências; outro motivo (ex.: número já de outra conta): diz qual
       if(cx?.ok===false&&cx.erro!=='sem_credencial')falha(cx,'Não deu para ligar a LeadVox ao motor.');
       if(cx?.ok!==false)r=await rpc('lv_motor_ativo',{agente:body.agente,ativo:true});
      }
      falha(r,'Não deu para mudar o agente.');
     }else throw {status:400,message:'Ação inválida.'};
    }catch(e){
     // recusa do banco: diz o motivo em vez do "Não foi possível concluir" genérico
     const d=String(e?.detalhe||'');
     if(/forbidden/i.test(d))throw {status:403,message:'Só o dono ou um administrador desta empresa pode mexer na IA. Entre com a conta do cliente (o acesso da LeadVox de fora não basta).'};
     if(acao==='conectar'||acao==='vincular'){
      if(/invalid/i.test(d))throw {status:400,message:'O endereço da LeadVox salvo em Credenciais não é aceito pelo motor (precisa ser https://chat…api.leadvox.com.br/v1/api/external/…). Conecte de novo em Credenciais de API.'};
      if(/duplicate|unique|already|exists|outra conta/i.test(d))throw {status:409,message:'Esse número da LeadVox já está ligado a outra conta da IA. Fale com o suporte da LeadVox para soltar o número antes.'};
     }
     if(e.status&&e.message)throw {status:e.status,message:e.message};throw {status:400,message:'Não deu para concluir. Só o dono da empresa pode mexer na IA.'};}
    send(res,200,await rpc('lv_motor_status',{}));
   }else if(action==='eventos'&&req.method==='GET'){
    // Endereço do Webhook de eventos (Sentinela) da empresa e quando chegou o último evento.
    const org=new URL(req.url,'https://localhost').searchParams.get('organization');
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    let r;try{r=await upstream('/rest/v1/rpc/lv_motor_eventos',{method:'POST',token:authToken,body:{org}});}catch{return send(res,200,{setupPending:true}),true;}
    if(!r?.vinculado)return send(res,200,{vinculado:false}),true;
    if(!/^[0-9a-f]{24}$/.test(r.token||'')){
     // o n8n calcula o token (o segredo do motor fica só lá); pede para gerar agora em vez de esperar a rodada de 2 min
     try{await fetchImpl(n8nDaConta(r.conta)+'iag-painel-endereco',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(4000),redirect:'error'});}catch{}
     return send(res,200,{vinculado:true,pendente:true,ultimoEvento:r.ultimoEvento||null,ultimoEnvio:envioDe(r)}),true;
    }
    send(res,200,{vinculado:true,url:n8nDaConta(r.conta)+SENTINELA_PATH+'?k='+encodeURIComponent(r.conta)+'&t='+r.token,ultimoEvento:r.ultimoEvento||null,ultimoEnvio:envioDe(r),
     // Plugin do Vendedor: o painel monta o link com o próprio endereço (/vendedor?k=&t=)
     plugin:/^[0-9a-f]{24}$/.test(r.tokenPlugin||'')?{conta:r.conta,t:r.tokenPlugin}:null});
   }else if(action==='simular'&&req.method==='POST'){
    // "Testar a IA": manda a mensagem para o motor de simulação (mesma IA, sem enviar nada para a LeadVox) e devolve o que ela responderia e faria.
    const org=body.organization,agente=String(body.agente||''),mensagem=typeof body.mensagem==='string'?body.mensagem.trim().slice(0,2000):'',sessao=String(body.sessao||'');
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    if(!/^[a-z0-9-]{3,120}$/.test(agente)||!mensagem||!/^[a-z0-9]{6,24}$/.test(sessao))throw {status:400,message:'Escreva a mensagem do teste.'};
    const agora=Date.now();if(agora-(simulacoes.get(org)||0)<1500)throw {status:429,message:'Calma: espere a resposta da IA.'};
    simulacoes.set(org,agora);if(simulacoes.size>5000)simulacoes.clear();
    let ev,st;try{[ev,st]=await Promise.all([upstream('/rest/v1/rpc/lv_motor_eventos',{method:'POST',token:authToken,body:{org}}),upstream('/rest/v1/rpc/lv_motor_status',{method:'POST',token:authToken,body:{org}})]);}
    catch{throw {status:400,message:'Só o dono da empresa pode testar a IA (ou falta liberar no banco).'};}
    // Super Admin olhando a empresa de fora não é dono: o banco não entrega a chave do teste.
    if(ev?.vinculado===false&&st?.vinculado!==false)throw {status:403,message:'Só quem é da empresa pode testar a IA. Entre com a conta do cliente para usar o Testar a IA.'};
    if(!/^[0-9a-f]{24}$/.test(ev?.token||'')){try{await fetchImpl(n8nDaConta(ev?.conta)+'iag-painel-endereco',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(4000)});}catch{}
     throw {status:400,message:'A sua IA ainda está sendo preparada. Tente de novo em 1 minuto.'};}
    const ag=(st?.agentes||[]).find(a=>a.chave===agente);if(!ag)throw {status:400,message:'Agente não encontrado.'};
    // IA de outro número (Credenciais → Outros números): o simulador escolhe a porta de entrada daquele número
    let sessaoIA=null;try{const cx=await upstream('/rest/v1/rpc/lv_chat_conexoes',{method:'POST',token:authToken,body:{org}});
     const id=(cx?.agentes||[]).find(a=>a.chave===agente)?.conexaoId;sessaoIA=id?((cx.conexoes||[]).find(c=>c.id===id)?.sessao??null):null;}catch{}
    // telefone de mentira e fixo por teste: a conversa tem memória própria e nunca cai no WhatsApp de ninguém
    const tel='55000'+String(parseInt(createHash('sha256').update(org+':'+sessao).digest('hex').slice(0,12),16)).slice(0,8).padStart(8,'0');
    let r;try{r=await fetchImpl(n8nDaConta(ev.conta)+'iag-simulador?k='+encodeURIComponent(ev.conta)+'&t='+ev.token,{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),headers:{'Content-Type':'application/json'},
     body:JSON.stringify({sessionId:tel,chatInput:mensagem,Departamento:ag.departamentoId||null,ticketId:'',nomeContato:'Teste do painel',simulacao:true,...(sessaoIA?{sessaoIA}:{})})});}
    catch{throw {status:502,message:'A IA demorou demais para responder. Tente de novo.'};}
    const d=await r.json().catch(()=>null);
    if(!d||!r.ok)return send(res,200,{ok:false,envios:[],aviso:'A IA não respondeu. Confira se o agente está ligado e em qual departamento ele atende (aba Identidade).'}),true;
    send(res,200,{ok:d.ok!==false,agente:String(d.agente||'').slice(0,60),envios:(Array.isArray(d.envios)?d.envios:[]).slice(0,10).map(e=>({texto:String(e.texto||'').slice(0,4000),midia:/^https:\/\//.test(e.midia||'')?String(e.midia):'',fila:e.fila||null,vendedor:e.vendedor||null})),
     transf:d.transf||null,nota:String(d.nota||'').slice(0,3000),acoes:d.acoes||{},etiquetas:Array.isArray(d.etiquetas)?d.etiquetas.slice(0,20):[],aviso:d.aviso?String(d.aviso).slice(0,300):''});
   }else if(action==='assistente-ia'&&req.method==='POST'){
    // Assistente "Monte sua IA": lê o site da empresa, manda as respostas para o fluxo iag-montar-ia do n8n novo
    // (a mesma chave de eventos da conta protege o fluxo) e devolve o rascunho para o dono conferir. Não grava nada.
    const org=body.organization;
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    const c=conferirRespostas(body);
    const agora=Date.now();if(agora-(assistentes.get(org)||0)<15000)throw {status:429,message:'Calma: a sua IA ainda está sendo montada.'};
    assistentes.set(org,agora);if(assistentes.size>5000)assistentes.clear();
    const eventos=()=>upstream('/rest/v1/rpc/lv_motor_eventos',{method:'POST',token:authToken,body:{org}});
    let ev;try{ev=await eventos();}catch{throw {status:400,message:'Só o dono da empresa pode montar a IA.'};}
    if(!ev?.vinculado)throw {status:400,message:'Ligue a sua IA ao motor antes de montar (botão Ligar minha IA).'};
    if(!/^[0-9a-f]{24}$/.test(ev.token||'')){
     // conta recém-ligada: pede a chave agora em vez de esperar a rodada de 2 min do n8n
     try{await fetchImpl(n8nDaConta(ev.conta)+'iag-painel-endereco',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(4000),redirect:'error'});}catch{}
     await new Promise(r=>setTimeout(r,esperaChave));try{ev=await eventos();}catch{}
     if(!/^[0-9a-f]{24}$/.test(ev?.token||'')){assistentes.delete(org);throw {status:400,message:'A sua IA ainda está sendo preparada. Tente de novo em 1 minuto.'};}
    }
    let lido=null,aviso='';
    if(c.fontes.site){try{lido=await lerSiteTexto(c.fontes.site,{fetchImpl:fetchSites||fetchImpl,...(lookupSites?{lookup:lookupSites}:{})});}catch(e){aviso='Não deu para ler o site ('+(e?.message||'erro')+'). A IA foi montada só com as suas respostas.';}}
    let r;try{r=await fetchImpl(n8nDaConta(ev.conta)+'iag-montar-ia?k='+encodeURIComponent(ev.conta)+'&t='+ev.token,{method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),
     headers:{'Content-Type':'application/json'},body:JSON.stringify(pedidoN8n(c,lido))});}
    catch{assistentes.delete(org);throw {status:502,message:'A montagem demorou demais. Tente de novo.'};}
    if(r.status===404){assistentes.delete(org);throw {status:503,message:'O assistente ainda não está disponível. Avise o suporte da LeadVox.'};}
    const d=await r.json().catch(()=>null);
    if(!r.ok||!d||d.ok===false){assistentes.delete(org);throw {status:502,message:'Não deu para montar a IA agora. Tente de novo em instantes.'};}
    send(res,200,{ok:true,tipo:c.respostas.tipo,respostas:c.respostas,fontes:{...c.fontes,paginas:(lido?.paginas||[]).map(p=>({url:p.url,titulo:p.titulo}))},
     rascunho:limparRascunho(d,c,lido),aviso});
   }else if(action==='grupo-teste'&&req.method==='POST'){
    // Manda uma mensagem de teste para o grupo do WhatsApp pela conexão LeadVox da empresa (grupo = id + @g.us).
    const org=body.organization,grupo=String(body.grupo??'').replace(/@.*/,'').replace(/\D/g,'');
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    if(!/^\d{10,30}$/.test(grupo))throw {status:400,message:'Cole o número do grupo (começa com 120363).'};
    const agora=Date.now(),ult=testesGrupo.get(org)||0;
    if(agora-ult<20000)throw {status:429,message:'Espere alguns segundos para testar de novo.'};
    testesGrupo.set(org,agora);if(testesGrupo.size>5000)testesGrupo.clear();
    let rows;try{rows=await upstream('/rest/v1/rpc/lv_chat_secret',{method:'POST',token:authToken,body:{org}});}catch{rows=[];}
    const c=rows?.[0];if(!c)throw {status:400,message:'Conecte sua LeadVox em Credenciais de API primeiro.'};
    let parsed;try{parsed=parseChatUrl(c.api_root+'/api/external/'+c.api_id+'/?token='+encodeURIComponent(c.token));}catch{throw {status:400,message:'A conexão da LeadVox salva está inválida. Conecte de novo em Credenciais de API.'};}
    const nome=String(body.ia||'').replace(/[^\p{L}\p{N} .-]/gu,'').slice(0,40)||'IA';
    let r;try{r=await fetchImpl(parsed.root+'/api/external/'+parsed.apiId+'/?token='+encodeURIComponent(parsed.token),{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
     headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:'Bearer '+parsed.token},
     body:JSON.stringify({number:grupo+'@g.us',externalKey:'iag-teste-grupo',body:'✅ *Teste da LeadVox IA*\nEste grupo vai receber os avisos de '+nome+' quando ela passar um cliente para a equipe.'})});}
    catch{throw {status:502,message:'Não deu para falar com a LeadVox agora. Tente de novo em instantes.'};}
    if(r.status===404)throw {status:400,message:'A LeadVox não achou esse grupo. Confira se o número do grupo está certo e se o WhatsApp da empresa está no grupo.'};
    if(r.status===401||r.status===403)throw {status:400,message:'A LeadVox recusou o token salvo. Conecte de novo em Credenciais de API.'};
    if(!r.ok)throw {status:400,message:'A LeadVox não aceitou a mensagem (erro '+r.status+'). Confira o número do grupo.'};
    send(res,200,{ok:true});
   }else if(action==='oportunidades'&&req.method==='GET'){
    // Funil da LeadVox (espelho da tela Oportunidades do chat): as etapas em colunas e as oportunidades de cada uma. Só leitura.
    const q=new URL(req.url,'https://localhost').searchParams,org=q.get('organization'),status=q.get('status')||'open',funil=q.get('funil')||'';
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    if(!['open','won','lost','all'].includes(status)||!/^[0-9]{0,12}$/.test(funil))throw {status:400,message:'Filtro inválido.'};
    let rows;try{rows=await upstream('/rest/v1/rpc/lv_chat_secret',{method:'POST',token:authToken,body:{org}});}catch{rows=[];}
    if(!rows?.[0])throw {status:409,message:'Conecte sua LeadVox em Credenciais de API.'};
    let f;
    const cli=await clienteChat(org,authToken,rows[0]);
    try{f=await lerFunil(cli,{funil,status});}
    catch(e){throw e.code==='CHAT_LOGIN_RECUSADO'?{status:400,message:LOGIN_RECUSADO}:!cli.temSessao&&/funis (401|403)/.test(String(e.http||''))?{status:409,message:SEM_USUARIO}:e.code==='CHAT_UNAUTHORIZED'?{status:400,message:'A LeadVox recusou o token salvo. Conecte de novo em Credenciais de API.'}
     :{status:502,message:'Não deu para buscar as oportunidades na LeadVox agora'+(e.http?' (a LeadVox respondeu '+e.http+')':'')+'. Tente de novo em instantes.'};}
    const lista=normalizeOpportunities(f.lista),totais={};
    for(const [k,v] of Object.entries(f.totais))if(/^[0-9]{1,12}$/.test(k))totais[k]={count:v.count,valor:v.valor};
    send(res,200,{funis:normalizeItems(f.funis),funil:f.funil,etapas:normalizeItems(f.etapas),totais,
     oportunidades:status==='all'?lista:lista.filter(o=>o.status===status),incompleto:f.incompleto});
   }else if(action==='oportunidade-mover'&&req.method==='POST'){
    // Arrastar o cartão no painel: muda a etapa (ou marca ganha/perdida) lá na LeadVox, como a tela Pipeline do chat.
    const org=body.organization,opp=String(body.id??''),etapa=String(body.etapa??''),status=String(body.status||'open');
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    if(!/^[0-9]{1,12}$/.test(opp)||!/^[0-9]{1,12}$/.test(etapa)||!['open','won','lost'].includes(status))throw {status:400,message:'Oportunidade ou etapa inválida.'};
    let rows;try{rows=await upstream('/rest/v1/rpc/lv_chat_secret',{method:'POST',token:authToken,body:{org}});}catch{rows=[];}
    if(!rows?.[0])throw {status:409,message:'Conecte sua LeadVox em Credenciais de API.'};
    const cli=await clienteChat(org,authToken,rows[0]);
    try{await cli.moveOpportunity(opp,etapa,status);}
    catch(e){throw e.code==='CHAT_LOGIN_RECUSADO'?{status:400,message:LOGIN_RECUSADO}:!cli.temSessao&&e.code==='CHAT_UNAUTHORIZED'?{status:409,message:SEM_USUARIO}:e.code==='CHAT_UNAUTHORIZED'?{status:400,message:'A LeadVox não deixou mover com o token salvo. Conecte de novo em Credenciais de API.'}
     :{status:502,message:'A LeadVox não moveu a oportunidade'+(e.leadvox?': '+e.leadvox.replace(/[.\s]+$/,''):e.http?' (respondeu '+e.http+')':'')+'.'};}
    send(res,200,{ok:true});
   }else if(action==='openai'){
    const org=req.method==='GET'?new URL(req.url,'https://localhost').searchParams.get('organization'):body.organization;
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    if(req.method==='POST'){
     const key=typeof body.apiKey==='string'?body.apiKey.trim():'';
     try{await testOpenAI({apiKey:key,fetchImpl});}catch(e){if(e instanceof ConnectionError)throw {status:400,message:e.message};throw e;}
     await upstream('/rest/v1/rpc/lv_set_openai',{method:'POST',token:authToken,body:{org,sec:key},prefer:'return=minimal'});
    }
    send(res,200,await upstream('/rest/v1/rpc/lv_openai_status',{method:'POST',token:authToken,body:{org}}));
   }else if(action==='openai-usage'&&req.method==='GET'){
    const q=new URL(req.url,'https://localhost').searchParams,org=q.get('organization'),ini=q.get('ini'),fim=q.get('fim');
    if(!/^[0-9a-f-]{36}$/.test(org||'')||!/^\d{4}-\d{2}-\d{2}$/.test(ini||'')||!/^\d{4}-\d{2}-\d{2}$/.test(fim||'')||fim<ini||Date.parse(fim)-Date.parse(ini)>366*864e5)throw {status:400,message:'Escolha um período de até 366 dias.'};
    send(res,200,await upstream('/rest/v1/rpc/lv_openai_usage',{method:'POST',token:authToken,body:{org,ini,fim}}));
   }else if(action==='relatorio'&&req.method==='GET'){
    // Dashboard: números por dia da conta do motor (só totais, sem dados de cliente).
    const q=new URL(req.url,'https://localhost').searchParams,org=q.get('organization'),ini=q.get('ini'),fim=q.get('fim');
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    if(!/^\d{4}-\d{2}-\d{2}$/.test(ini||'')||!/^\d{4}-\d{2}-\d{2}$/.test(fim||''))throw {status:400,message:'Escolha o período.'};
    let r;try{r=await upstream('/rest/v1/rpc/lv_motor_relatorio',{method:'POST',token:authToken,body:{org,ini,fim}});}catch{return send(res,200,{setupPending:true}),true;}
    if(r?.erro==='periodo')throw {status:400,message:'Escolha um período de até 1 ano.'};
    send(res,200,r);
   }else if(action==='materiais'&&req.method==='GET'){
    // Arquivos que a IA pode enviar (aba Arquivos do agente).
    const org=new URL(req.url,'https://localhost').searchParams.get('organization');
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    let r;try{r=await upstream('/rest/v1/rpc/lv_motor_materiais',{method:'POST',token:authToken,body:{org}});}catch{return send(res,200,{setupPending:true,materiais:[]}),true;}
    send(res,200,r);
   }else if(action==='material-arquivo'&&req.method==='POST'){
    const org=new URL(req.url,'https://localhost').searchParams.get('organization');
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    const a=tipoDoArquivo(arquivo);
    if(a.erro)throw {status:400,message:a.erro};
    let st;try{st=await upstream('/rest/v1/rpc/lv_motor_status',{method:'POST',token:authToken,body:{org}});}catch{st=null;}
    if(!st?.vinculado||!/^[a-z0-9-]{3,60}$/.test(st.conta||''))throw {status:400,message:'Ligue a sua IA antes de enviar arquivos.'};
    const caminho=st.conta+'/'+Date.now().toString(36)+'-'+randomBytes(6).toString('hex')+'.'+a.ext;
    let r;try{r=await fetchImpl(URL_BASE+'/storage/v1/object/lv-materiais/'+caminho,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+authToken,'Content-Type':a.mime,'x-upsert':'false','Cache-Control':'max-age=31536000'},
     body:arquivo,signal:AbortSignal.timeout(120000),redirect:'error'});}catch{throw {status:503,message:'Não deu para enviar o arquivo agora. Tente de novo.'};}
    if(!r.ok)throw {status:r.status===403?403:400,message:r.status===403?'Só o dono ou um admin da empresa envia arquivos.':'O arquivo não foi aceito. Confira o formato e o tamanho.'};
    send(res,200,{url:MATERIAL_PASTA+caminho,tipo:a.tipo});
   }else if(action==='material-salvar'&&req.method==='POST'){
    if(!/^[0-9a-f-]{36}$/.test(body.organization||''))throw {status:400,message:'Empresa inválida.'};
    const m=body.material&&typeof body.material==='object'?body.material:{};
    const r=await upstream('/rest/v1/rpc/lv_motor_material_salvar',{method:'POST',token:authToken,body:{org:body.organization,item:{id:Number.isInteger(m.id)?m.id:null,titulo:String(m.titulo||''),tipo:String(m.tipo||''),url:String(m.url||''),descricao:String(m.descricao||'')}}});
    const erros={titulo:'Dê um título para o arquivo.',tipo:'Tipo de arquivo inválido.',url:'Envie um arquivo ou cole um link que comece com https://.',limite:'Esta conta chegou ao limite de 50 arquivos.',nao_encontrado:'Arquivo não encontrado. Atualize a lista.'};
    if(!r||r.ok!==true)throw {status:400,message:erros[r?.erro]||'Não deu para salvar o arquivo.'};
    send(res,200,r);
   }else if(action==='material-excluir'&&req.method==='POST'){
    if(!/^[0-9a-f-]{36}$/.test(body.organization||'')||!Number.isInteger(body.id))throw {status:400,message:'Arquivo inválido.'};
    const r=await upstream('/rest/v1/rpc/lv_motor_material_excluir',{method:'POST',token:authToken,body:{org:body.organization,material:body.id}});
    if(!r||r.ok!==true)throw {status:400,message:'Arquivo não encontrado. Atualize a lista.'};
    // apaga o arquivo da pasta da empresa; link ou arquivo antigo fica só fora da lista
    if(String(r.url||'').startsWith(MATERIAL_PASTA)){try{await fetchImpl(URL_BASE+'/storage/v1/object/lv-materiais/'+r.url.slice(MATERIAL_PASTA.length),{method:'DELETE',headers:{apikey:KEY,Authorization:'Bearer '+authToken},signal:AbortSignal.timeout(20000),redirect:'error'});}catch{}}
    send(res,200,{ok:true});
   }else if(action==='estoque-foto'&&req.method==='POST'){
    // Foto do veículo: confere que é imagem de verdade e grava na pasta da conta (lv-estoque/<conta>/...), com o login de quem enviou.
    if(!/^[0-9a-f-]{36}$/.test(body.organization||''))throw {status:400,message:'Empresa inválida.'};
    const m=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(typeof body.imagem==='string'?body.imagem:'');
    if(!m)throw {status:400,message:'Envie uma foto em JPG, PNG ou WebP.'};
    const bin=Buffer.from(m[2],'base64');
    const tipo=bin[0]===0xff&&bin[1]===0xd8&&bin[2]===0xff?'jpeg':bin.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))?'png'
     :bin.subarray(0,4).toString('latin1')==='RIFF'&&bin.subarray(8,12).toString('latin1')==='WEBP'?'webp':null;
    if(!tipo||tipo!==m[1])throw {status:400,message:'Esse arquivo não é uma foto válida.'};
    if(bin.length<500||bin.length>2097152)throw {status:400,message:'A foto precisa ter até 2 MB.'};
    let st;try{st=await upstream('/rest/v1/rpc/lv_motor_status',{method:'POST',token:authToken,body:{org:body.organization}});}catch{st=null;}
    if(!st?.vinculado||!/^[a-z0-9-]{3,60}$/.test(st.conta||''))throw {status:400,message:'Ligue a sua IA antes de enviar fotos.'};
    const caminho=st.conta+'/'+Date.now().toString(36)+'-'+randomBytes(6).toString('hex')+'.'+(tipo==='jpeg'?'jpg':tipo);
    let r;try{r=await fetchImpl(URL_BASE+'/storage/v1/object/lv-estoque/'+caminho,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+authToken,'Content-Type':'image/'+tipo,'x-upsert':'false','Cache-Control':'max-age=31536000'},
     body:bin,signal:AbortSignal.timeout(20000),redirect:'error'});}catch{throw {status:503,message:'Não deu para enviar a foto agora. Tente de novo.'};}
    if(!r.ok)throw {status:400,message:r.status===403||r.status===401?'Só o dono da empresa pode enviar fotos do estoque.':'Não deu para guardar a foto. Tente de novo.'};
    send(res,200,{url:URL_BASE+'/storage/v1/object/public/lv-estoque/'+caminho});
   }else if(action==='estoque'){
    // Veículos do catálogo do motor: cadastro à mão (Estoque LeadVox) ou cópia do AutoCerto / Revenda Mais.
    const org=req.method==='GET'?new URL(req.url,'https://localhost').searchParams.get('organization'):body.organization;
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    const rpc=async(fn,args)=>upstream('/rest/v1/rpc/'+fn,{method:'POST',token:authToken,body:{org,...args}});
    if(req.method==='GET'){
     let r;try{r=await rpc('lv_motor_itens',{});}catch{return send(res,200,{setupPending:true}),true;}
     return send(res,200,r),true;
    }
    try{
     if(body.acao==='salvar'){
      // veículo (automotivo) ou produto / serviço (outros segmentos), conforme o formulário que o painel mostrou
      const r=await rpc('lv_motor_item_salvar',{item:['produto','servico'].includes(body.item?.tipo)?itemProduto(body.item):itemManual(body.item)});
      if(r?.ok===false)throw {status:400,message:{nome:'Informe o modelo do veículo.',limite_itens:'O estoque chegou ao limite de 2.000 veículos.'}[r.erro]||'Não deu para salvar o veículo.'};
     }else if(body.acao==='excluir'){
      if(!Number.isInteger(body.id)||body.id<1)throw {status:400,message:'Veículo inválido.'};
      await rpc('lv_motor_item_excluir',{item_id:body.id});
     }else if(body.acao==='sincronizar'){
      let s;try{s=(await upstream('/rest/v1/rpc/lv_integration_secret',{method:'POST',token:authToken,body:{org,prov:'estoque'}}))?.[0];}catch{s=null;}
      if(!s?.settings?.source)throw {status:400,message:'Escolha a fonte do estoque em Credenciais de API.'};
      const itens=await buscarEstoque({source:s.settings.source,settings:s.settings,secret:s.secret,fetchImpl});
      // lista vazia quase sempre é falha de leitura: não apaga o estoque que já está na IA
      if(!itens.length)throw {status:400,message:'A fonte devolveu o estoque vazio. Nada foi apagado; tente de novo daqui a pouco.'};
      const r=await rpc('lv_motor_estoque_importar',{fonte:s.settings.source,itens});
      const lista=await rpc('lv_motor_itens',{});
      return send(res,200,{...lista,sincronizado:r}),true;
     }else throw {status:400,message:'Ação inválida.'};
    }catch(e){if(e instanceof ConnectionError)throw {status:400,message:e.message};if(e.status&&e.message)throw e;throw {status:400,message:'Não deu para concluir. Só o dono da empresa pode mexer no estoque.'};}
    send(res,200,await rpc('lv_motor_itens',{}));
   }else if(action==='integrations'){
    const org=req.method==='GET'?new URL(req.url,'https://localhost').searchParams.get('organization'):body.organization;
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    if(req.method==='GET'){
     let rows;try{rows=await upstream('/rest/v1/rpc/lv_integrations',{method:'POST',token:authToken,body:{org}});}catch{return send(res,200,{setupPending:true}),true;}
     const out={};for(const r of rows||[])out[r.provider]={...(r.settings||{}),connected:true,hasSecret:!!r.has_secret,updatedAt:r.updated_at};
     return send(res,200,out),true;
    }
    const prov=body.provider;
    let stored=null;const salvo=async()=>{if(stored===null){try{stored=(await upstream('/rest/v1/rpc/lv_integration_secret',{method:'POST',token:authToken,body:{org,prov}}))?.[0]||{};}catch{stored={};}}return stored;};
    const str=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
    let conf,sec='';
    try{
     if(prov==='estoque'){
      const source=body.source;
      if(source==='autocerto'){
       const unidade=str(body.unidade,12),usuario=str(body.usuario,160);let senha=str(body.senha,500);
       if(!/^\d{1,12}$/.test(unidade))throw {status:400,message:'Informe o código de unidade do AutoCerto (só números).'};
       if(!usuario)throw {status:400,message:'Informe o usuário da API do AutoCerto.'};
       if(!senha){const s=await salvo();if(s.settings?.source==='autocerto'&&s.secret)senha=s.secret;else throw {status:400,message:'Informe a senha da API do AutoCerto.'};}
       await testAutoCerto({usuario,senha,fetchImpl});
       conf={source,unidade,usuario,testedAt:new Date().toISOString()};sec=senha;
      }else if(source==='revendamais'){
       let feed=str(body.feedUrl,2000);
       if(!feed){const s=await salvo();if(s.settings?.source==='revendamais'&&s.secret)feed=s.secret;else throw {status:400,message:'Cole a URL do feed JSON do Revenda Mais.'};}
       const t=await testRevendaMais({feedUrl:feed,fetchImpl});
       conf={source,feedHost:new URL(feed).hostname,vehicles:t.count,testedAt:new Date().toISOString()};sec=feed;
      }else if(source==='leadvox')conf={source};
      else throw {status:400,message:'Escolha de onde vem o estoque.'};
     }else if(prov==='asaas'){
      const environment=body.environment;let key=str(body.apiKey,500);
      if(!key){const s=await salvo();if(s.settings?.environment===environment&&s.secret)key=s.secret;else throw {status:400,message:'Cole a chave de API do Asaas.'};}
      await testAsaas({environment,apiKey:key,fetchImpl});
      conf={environment,testedAt:new Date().toISOString()};sec=key;
     }else if(prov==='elevenlabs'){
      // Voz da IA: a chave vai para o Vault; só o motor a lê (iag_voz_elevenlabs), o painel nunca devolve a chave.
      let key=str(body.apiKey,200);
      if(!key){const s=await salvo();if(s.secret)key=s.secret;else throw {status:400,message:'Cole a chave de API da ElevenLabs.'};}
      const vozes=await elevenLabsVoices({apiKey:key,fetchImpl});
      conf={vozes:vozes.length,testedAt:new Date().toISOString()};sec=key;
     }else if(prov==='leadvox_usuario'){
      // Usuário da LeadVox: só salva se o login entrar e abrir o funil (a rota da tela que o token da API não abre mais).
      const email=str(body.email,200).toLowerCase();let senha=typeof body.senha==='string'?body.senha.slice(0,200):'';
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw {status:400,message:'Informe o e-mail do usuário da LeadVox.'};
      if(!senha){const s=await salvo();if(s.settings?.email===email&&s.secret)senha=s.secret;else throw {status:400,message:'Informe a senha do usuário da LeadVox.'};}
      let rows;try{rows=await upstream('/rest/v1/rpc/lv_chat_secret',{method:'POST',token:authToken,body:{org}});}catch{rows=[];}
      if(!rows?.[0])throw {status:409,message:'Conecte primeiro a API da LeadVox (logo acima).'};
      let u;
      try{u=await entrarUsuarioChat({root:rows[0].api_root,email,senha,fetchImpl});
       await createChatClient({root:rows[0].api_root,apiId:rows[0].api_id,token:rows[0].token,fetchImpl,sessao:async()=>u.jwt}).pipelines();}
      catch(e){throw e.code==='CHAT_LOGIN_RECUSADO'?{status:400,message:'A LeadVox não aceitou esse e-mail e senha. Confira com o login da tela da LeadVox.'}
       :e.code==='CHAT_UNAUTHORIZED'?{status:400,message:'O login entrou, mas esse usuário não abre o funil na LeadVox. Use um usuário administrador.'}
       :{status:502,message:'Não deu para falar com a LeadVox agora. Tente de novo em instantes.'};}
      sessoesChat.delete(org);
      conf={email,perfil:u.perfil,usuario:u.usuario,testedAt:new Date().toISOString()};sec=senha;
     }else throw {status:400,message:'Conexão inválida.'};
    }catch(e){if(e instanceof ConnectionError)throw {status:400,message:e.message};throw e;}
    try{await upstream('/rest/v1/rpc/lv_set_integration',{method:'POST',token:authToken,body:{org,prov,conf,sec},prefer:'return=minimal'});}
    catch{throw {status:400,message:'Não deu para salvar. Só o dono da empresa pode mudar as conexões.'};}
    send(res,200,{...conf,connected:true});
   }else if(action==='elevenlabs-vozes'&&req.method==='GET'){
    // Vozes da conta ElevenLabs da empresa, para escolher na aba Multimodal (só nome e id; a chave fica no servidor).
    const org=new URL(req.url,'https://localhost').searchParams.get('organization');
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    let s;try{s=(await upstream('/rest/v1/rpc/lv_integration_secret',{method:'POST',token:authToken,body:{org,prov:'elevenlabs'}}))?.[0];}catch{s=null;}
    if(!s?.secret)throw {status:409,message:'Conecte a ElevenLabs em Credenciais de API.'};
    try{send(res,200,{vozes:await elevenLabsVoices({apiKey:s.secret,fetchImpl})});}
    catch(e){if(e instanceof ConnectionError)throw {status:400,message:e.message};throw e;}
   }else if(action==='chat-conexoes'){
    // Números extras da LeadVox (uma conexão por número) e por qual número cada IA atende.
    // O total (principal + extras) vai até o número de IAs liberadas pelo Super Admin; o banco confere tudo de novo.
    const org=req.method==='GET'?new URL(req.url,'https://localhost').searchParams.get('organization'):body.organization;
    if(!UUID_RE.test(org||''))throw {status:400,message:'Empresa inválida.'};
    const rpc=async(fn,args)=>{try{return await upstream('/rest/v1/rpc/'+fn,{method:'POST',token:authToken,body:{org,...args}});}
     catch(e){if(e.status===503||e.status===429)throw e;throw {status:403,message:'Só o dono ou um admin da empresa mexe nos números da LeadVox.'};}};
    if(req.method==='GET'){send(res,200,await rpc('lv_chat_conexoes',{}));return true;}
    const acao=String(body.acao||'');
    if(acao==='salvar'){
     const problem=chatUrlProblem(body.url,body.token);
     if(problem)throw {status:400,message:problem==='host'?'A URL precisa ser da API da LeadVox (chatapi, chat2api ou apicrm.leadvox.com.br).':problem==='path'?'Faltou o ID da conta na URL: ela tem /api/external/ seguido de um código.':'Faltou o token: cole no campo Token ou deixe na URL.'};
     const nome=String(body.nome||'').trim().slice(0,60);
     if(nome.length<2)throw {status:400,message:'Dê um nome para este número (ex.: Investidor).'};
     let parsed;try{parsed=parseChatUrl(body.url,body.token);}catch{throw {status:400,message:'Não entendi essa URL. Confira se copiou a URL inteira da API da LeadVox.'};}
     if(ehNovaLeadvox(parsed.root))throw {status:400,message:'Números extras ainda não funcionam com a nova LeadVox. Use a conexão principal em Credenciais de API.'};
     try{await createChatClient({...parsed,fetchImpl}).users();}
     catch(e){throw e.code==='CHAT_UNAUTHORIZED'?{status:400,message:'A LeadVox não aceitou esse token. Confira a URL e tente de novo.'}:{status:502,message:'Não deu para falar com a LeadVox agora. Tente de novo em instantes.'};}
     const jp=jwtPayload(parsed.token);
     if(!Number.isInteger(jp?.tenantId)||!Number.isInteger(jp?.sessionId))throw {status:400,message:'Esse token não diz de qual número ele é. Gere a API na LeadVox escolhendo a conexão (o número) dela.'};
     const r=await rpc('lv_chat_conexao_salvar',{p_nome:nome,root:parsed.root,api:parsed.apiId,tok:parsed.token,tenant:jp.tenantId,sessao:jp.sessionId});
     if(!r?.ok)throw {status:400,message:CONEXAO_ERROS[r?.erro]?.(r)||'Não deu para salvar o número.'};
     send(res,200,await rpc('lv_chat_conexoes',{}));
    }else if(acao==='excluir'){
     if(!UUID_RE.test(String(body.id||'')))throw {status:400,message:'Número inválido.'};
     const r=await rpc('lv_chat_conexao_excluir',{p_id:body.id});
     if(!r?.ok)throw {status:400,message:'Esse número já não está mais aqui. Atualize a página.'};
     send(res,200,await rpc('lv_chat_conexoes',{}));
    }else if(acao==='agente'){
     const agente=String(body.agente||'');const conexao=body.conexao?String(body.conexao):null;
     if(!/^[a-z0-9-]{3,120}$/.test(agente)||(conexao&&!UUID_RE.test(conexao)))throw {status:400,message:'Agente ou número inválido.'};
     const r=await rpc('lv_motor_agente_numero',{agente,p_conexao:conexao});
     if(!r?.ok)throw {status:400,message:r?.erro==='nao_encontrada'?'Esse número não está mais na empresa. Atualize a página.':'Não deu para trocar o número desta IA.'};
     send(res,200,{ok:true});
    }else throw {status:400,message:'Ação inválida.'};
   }else if(action==='chat-credentials'||action==='chat'){
    const org=req.method==='GET'?new URL(req.url,'https://localhost').searchParams.get('organization'):body.organization;
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    if(action==='chat-credentials'&&req.method==='GET'){
     let rows;try{rows=await upstream('/rest/v1/rpc/lv_chat_status',{method:'POST',token:authToken,body:{org}});}catch{rows=null;}
     send(res,200,rows===null?{connected:false,setupPending:true}:{connected:!!rows[0],apiId:rows[0]?.api_id||null,updatedAt:rows[0]?.updated_at||null});
    }else if(action==='chat-credentials'&&req.method==='POST'){
     const problem=chatUrlProblem(body.url,body.token);
     if(problem)throw {status:400,message:{host:'A URL precisa ser da API da LeadVox (chatapi, chat2api ou apicrm.leadvox.com.br).',path:'Faltou o ID da conta na URL: ela tem /api/external/ seguido de um código.',token:'Faltou o token: cole no campo Token ou deixe no fim da URL, depois de ?token=.'}[problem]};
     let parsed;try{parsed=parseChatUrl(body.url,body.token);}catch{throw {status:400,message:'Não entendi essa URL. Confira se copiou a URL inteira da API da LeadVox.'};}
     // Test before saving: a token the LeadVox rejects is never stored.
     try{await createChatClient({...parsed,fetchImpl}).users();}
     catch(e){throw e.code==='CHAT_UNAUTHORIZED'?{status:400,message:'A LeadVox não aceitou esse token. Confira a URL e tente de novo.'}:{status:502,message:'Não deu para falar com a LeadVox agora. Tente de novo em instantes.'};}
     try{await upstream('/rest/v1/rpc/lv_set_chat_credentials',{method:'POST',token:authToken,body:{org,root:parsed.root,api:parsed.apiId,tok:parsed.token},prefer:'return=minimal'});}
     catch{throw {status:400,message:'Não deu para salvar a conexão. Só o dono da empresa pode conectar.'};}
     // "Trocar conexão": o motor guarda a própria cópia da URL com o token. Sem isto ele seguia com o token velho
     // e a LeadVox recusava todo envio (403 Invalid token). Empresa sem motor: o banco recusa e segue igual.
     let lig=null;try{lig=await ligacaoMotor({...parsed,fetchImpl});}catch{}
     if(lig){try{await upstream('/rest/v1/rpc/lv_motor_conectar',{method:'POST',token:authToken,body:{org,tenant:lig.tenant,sessao:lig.sessao,url:lig.url}});}catch{}}
     send(res,200,{connected:true,apiId:parsed.apiId});
    }else if(action==='chat'&&req.method==='GET'){
     const kind=new URL(req.url,'https://localhost').searchParams.get('kind');
     const call={etiquetas:'tags',status:'allPipelineSteps',usuarios:'usuariosAtivos',departamentos:'departments',origens:'leadOrigins',motivos:'closingReasons',templates:'templates'}[kind];
     if(!call)throw {status:400,message:'Lista inválida.'};
     let rows;try{rows=await upstream('/rest/v1/rpc/lv_chat_secret',{method:'POST',token:authToken,body:{org}});}catch{rows=[];}
     if(!rows?.[0])throw {status:409,message:'Conecte sua LeadVox em Credenciais de API.'};
     let list;
     const c=await clienteChat(org,authToken,rows[0]);
     try{list=['departments','leadOrigins','closingReasons','allPipelineSteps','usuariosAtivos'].includes(call)?await c[call]():pickList(await c[call]());}
     catch(e){
      // Super Admin (suporte): junta o que cada rota respondeu, para achar a rota certa dessa LeadVox
      const diag=Array.isArray(e.tentativas)&&e.tentativas.length&&await isPlatformAdmin(authToken)?' Rotas testadas (só a LeadVox vê): '+e.tentativas.join(' · '):'';
      const semUsu=c.temSessao?'':' '+SEM_USUARIO;
      throw e.code==='CHAT_LOGIN_RECUSADO'?{status:400,message:LOGIN_RECUSADO}:e.code==='CHAT_UNAUTHORIZED'?{status:400,message:'A LeadVox recusou o token salvo. Conecte de novo em Credenciais de API.'}
      :e.code==='CHAT_DEPARTMENTS_UNAVAILABLE'?{status:502,message:'A LeadVox não devolveu os departamentos por esta conexão.'+semUsu+diag}
      :e.code==='CHAT_ORIGINS_UNAVAILABLE'?{status:502,message:'A LeadVox não devolveu as origens do lead por esta conexão.'+semUsu+diag}
      :e.code==='CHAT_REASONS_UNAVAILABLE'?{status:502,message:'A LeadVox não devolveu os motivos de fechamento por esta conexão.'+semUsu+diag}:{status:502,message:'Não deu para falar com a LeadVox agora. Tente de novo em instantes.'};}
     // soAtivos: a lista de usuários veio da tela da LeadVox, que diz quem está ativo (o painel tira os inativos do rodízio)
     send(res,200,{items:call==='templates'?normalizeTemplates(list):normalizeItems(list),...(call==='usuariosAtivos'?{soAtivos:c.temSessao}:{})});
    }else throw {status:405,message:'Método não permitido.'};
   }else if(action==='rastreio'||action==='rastreio-relatorio'||action==='rastreio-teste'){
    // Rastreamento de anúncios (módulo extra). O webhook e o envio à Meta ficam na função "rastreio" do Supabase;
    // aqui o dono configura, confere o token na Meta antes de salvar e manda um evento de teste.
    const q=new URL(req.url,'https://localhost').searchParams;
    const org=req.method==='GET'?q.get('organization'):body.organization;
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    const rpc=(fn,args)=>upstream('/rest/v1/rpc/'+fn,{method:'POST',token:authToken,body:args});
    const comEndereco=r=>{const {token,...resto}=r||{};return /^[0-9a-f]{32}$/.test(token||'')?{...resto,url:URL_BASE+'/functions/v1/rastreio?t='+token}:resto;};
    const atual=async()=>{try{return await rpc('lv_rastreio',{org});}catch{return null;}};
    if(action==='rastreio'&&req.method==='GET'){
     const r=await atual();send(res,200,r?comEndereco(r):{setupPending:true});
    }else if(action==='rastreio'&&req.method==='POST'){
     let conf;try{conf=configRastreio(body);}catch(e){throw {status:400,message:e.message};}
     const agora=await atual();
     if(!agora?.liberado)throw {status:403,message:'O Rastreamento de anúncios é um módulo extra. Fale com a LeadVox para liberar.'};
     if(!agora.podeEditar)throw {status:403,message:'Só o dono ou um admin da empresa pode mexer no rastreamento.'};
     const tokenMeta=typeof body.tokenMeta==='string'?body.tokenMeta.trim():'';
     let aviso='';
     if(tokenMeta){
      if(!/^[A-Za-z0-9_|.-]{20,1000}$/.test(tokenMeta))throw {status:400,message:'Esse token não parece da Meta. Copie de novo o token gerado no Gerenciador de Eventos.'};
      if(!conf.pixelId)throw {status:400,message:'Informe o ID do pixel antes do token.'};
      // Token inválido não é guardado. Se a Meta só não deixar ler o pixel, guarda e avisa: o envio de eventos pode funcionar mesmo assim.
      try{await conferirMeta({id:conf.pixelId,token:tokenMeta,fetchImpl});}
      catch(e){if(e.codigo===190||!e.codigo)throw {status:400,message:e.message};aviso='O token foi salvo, mas a Meta não deixou ler o pixel com ele. Use "Enviar teste" para confirmar.';}
      try{await upstream('/rest/v1/rpc/lv_set_integration',{method:'POST',token:authToken,body:{org,prov:'meta',conf:{pixelId:conf.pixelId,testedAt:new Date().toISOString()},sec:tokenMeta},prefer:'return=minimal'});}
      catch{throw {status:400,message:'Não deu para guardar o token. Só o dono ou um admin da empresa pode conectar.'};}
     }
     const tokenAnuncios=typeof body.tokenAnuncios==='string'?body.tokenAnuncios.trim():'';
     if(tokenAnuncios){
      // Token de leitura de anúncios (ads_read): mostra a conta, a campanha e o conjunto de cada lead. Token inválido não é guardado.
      if(!/^[A-Za-z0-9_|.-]{20,1000}$/.test(tokenAnuncios))throw {status:400,message:'Esse token de leitura de anúncios não parece da Meta. Copie de novo.'};
      try{await conferirLeitura({token:tokenAnuncios,fetchImpl});}catch(e){throw {status:400,message:e.message};}
      try{await upstream('/rest/v1/rpc/lv_set_integration',{method:'POST',token:authToken,body:{org,prov:'meta_ads',conf:{testedAt:new Date().toISOString()},sec:tokenAnuncios},prefer:'return=minimal'});}
      catch{throw {status:400,message:'Não deu para guardar o token de leitura de anúncios. Tente de novo.'};}
      await rpc('lv_rastreio_anuncios_reset',{org}).catch(()=>null);
     }
     if(conf.ativo){
      if(!conf.pixelId)throw {status:400,message:'Para ligar, informe o ID do pixel.'};
      if(!tokenMeta&&!agora.temToken)throw {status:400,message:'Para ligar, cole o token da Meta e salve.'};
      if(conf.modo==='whatsapp'&&(!conf.wabaId||!conf.pageId))throw {status:400,message:'No modo WhatsApp oficial, informe a conta do WhatsApp Business e a página.'};
     }
     let r;try{r=await rpc('lv_rastreio_salvar',{org,conf});}catch{throw {status:400,message:'Não deu para salvar o rastreamento. Tente de novo.'};}
     send(res,200,{...comEndereco(r),...(aviso?{aviso}:{})});
    }else if(action==='rastreio-relatorio'&&req.method==='GET'){
     const ini=q.get('ini'),fim=q.get('fim');
     if(!/^\d{4}-\d{2}-\d{2}$/.test(ini||'')||!/^\d{4}-\d{2}-\d{2}$/.test(fim||'')||fim<ini||Date.parse(fim)-Date.parse(ini)>366*864e5)throw {status:400,message:'Escolha um período de até 366 dias.'};
     const conta=q.get('conta')||null;
     if(conta&&!/^([0-9]{1,30}|sem)$/.test(conta))throw {status:400,message:'Conta de anúncio inválida.'};
     // Anúncios novos: busca na Meta a conta, a campanha e o conjunto. Só dono ou admin lê o token; falha aqui não impede o relatório.
     try{
      const ids=await rpc('lv_rastreio_anuncios_pendentes',{org});
      if(Array.isArray(ids)&&ids.length){
       const segredo=async prov=>{try{return (await rpc('lv_integration_secret',{org,prov}))?.[0]?.secret||'';}catch{return '';}};
       const s=await segredo('meta_ads')||await segredo('meta');
       if(s){const itens=await buscarAnuncios({ids,token:s,fetchImpl});if(itens.length)await rpc('lv_rastreio_anuncios_salvar',{org,itens});}
      }
     }catch{}
     let r;try{r=await rpc('lv_rastreio_relatorio',conta?{org,ini,fim,conta}:{org,ini,fim});}catch{throw {status:400,message:'Não deu para montar o relatório agora.'};}
     send(res,200,r);
    }else if(action==='rastreio-teste'&&req.method==='POST'){
     // Evento de teste: aparece só na aba "Eventos de teste" do Gerenciador de Eventos (com o código de teste), não conta como venda.
     const a=await atual();
     if(!a?.liberado||!a.podeEditar)throw {status:403,message:'Só o dono ou um admin da empresa pode testar.'};
     if(!a.pixelId)throw {status:400,message:'Informe e salve o ID do pixel.'};
     if(!a.testeCodigo)throw {status:400,message:'Cole o código de teste (Gerenciador de Eventos → Eventos de teste) e salve antes de testar.'};
     let s;try{s=(await rpc('lv_integration_secret',{org,prov:'meta'}))?.[0];}catch{s=null;}
     if(!s?.secret)throw {status:409,message:'Cole o token da Meta e salve antes de testar.'};
     const ev=await montarEvento({modo:a.modo,pixel:a.pixelId,waba:a.wabaId,page:a.pageId,teste:a.testeCodigo},
      {id:'teste-'+Date.now(),tipo:'compra',evento:'Purchase',valor:1,hash:await sha256('5500000000000'),clid:null,contato:0});
     const r=await enviarMeta({...ev,token:s.secret,fetchImpl});
     if(!r.ok)throw {status:400,message:'A Meta recusou o teste: '+r.detalhe};
     send(res,200,{ok:true,detalhe:r.detalhe});
    }else throw {status:405,message:'Método não permitido.'};
   }else if(action==='organization'&&req.method==='POST'){
    if(typeof body.name!=='string'||body.name.trim().length<2||body.name.trim().length>100)throw {status:400,message:'Informe o nome da empresa.'};
    // return=minimal: the read policy depends on the owner membership, which the AFTER INSERT trigger creates only after RETURNING is checked.
    await upstream('/rest/v1/lv_organizations',{method:'POST',token:authToken,body:{name:body.name.trim()},prefer:'return=minimal'});
    const organizations=await upstream('/rest/v1/lv_organizations?select=id,name,trial_ends_at,created_at&owner_id=eq.'+user.id,{token:authToken});
    send(res,201,{organizations});
   }else if((action==='loja-site'||action==='loja-site-logo')&&req.method==='GET'){
    // "Puxar do site": sugere a identidade da loja (o dono confere e salva). Leitura protegida contra endereços internos.
    const url=String(new URL(req.url,'https://localhost').searchParams.get('url')||'').trim().slice(0,300);
    if(!url)throw {status:400,message:'Informe o endereço do site da loja.'};
    if(action==='loja-site')send(res,200,await lerSiteLoja(url,{fetchImpl}));
    else send(res,200,{imagem:await baixarLogoSite(url,{fetchImpl})});
   }else if(action==='workspace'){
    const org=req.method==='GET'?new URL(req.url,'https://localhost').searchParams.get('organization'):body.organization;
    if(!/^[0-9a-f-]{36}$/.test(org||''))throw {status:400,message:'Empresa inválida.'};
    // Membership is checked by RLS and by a fresh explicit read. No service-role key.
    const memberships=await upstream('/rest/v1/lv_memberships?select=role&organization_id=eq.'+org+'&user_id=eq.'+user.id,{token:authToken});
    if(!Array.isArray(memberships)||!memberships.length)throw {status:403,message:'Você não tem acesso a esta empresa.'};
    if(req.method==='GET')send(res,200,{workspace:await upstream('/rest/v1/lv_workspace?select=settings,updated_at&organization_id=eq.'+org,{token:authToken})});
    else{
     if(!['owner','admin'].includes(memberships[0].role))throw {status:403,message:'Você não tem permissão para editar.'};
     let changes;try{changes=cleanSettings(body.settings);}catch{throw {status:400,message:'Configurações inválidas.'};}
     const existing=await upstream('/rest/v1/lv_workspace?select=organization_id,settings&organization_id=eq.'+org,{token:authToken});
     const settings={...(existing[0]?.settings||{}),...changes,timezone:'America/Sao_Paulo'};
     await upstream('/rest/v1/lv_workspace'+(existing.length?'?organization_id=eq.'+org:''),{method:existing.length?'PATCH':'POST',token:authToken,body:existing.length?{settings}:{organization_id:org,settings}});
     send(res,200,{ok:true});
    }
   }else send(res,404,{error:'Recurso não encontrado.'});
  }catch(e){send(res,e.status||500,{error:e.message||'Não foi possível concluir a solicitação.'});}
  return true;
 };
 api.dadosDoSite=obterDados;
 // de qual loja é um endereço próprio (só com controle provado); 1 minuto de memória, inclusive para "não é de ninguém"
 api.dominioDoHost=async host=>{
  const h=String(host||'').toLowerCase().replace(/:\d+$/,'');if(!normalizarDominio(h))return null;
  const c=hostsCache.get(h);if(c&&Date.now()-c.em<60000)return c.dados;
  let dados=null;try{dados=await upstream('/rest/v1/rpc/lv_site_dominio_host',{method:'POST',body:{p_host:h}});}catch{return c?c.dados:null;}
  if(hostsCache.size>2000)hostsCache.clear();hostsCache.set(h,{dados:dados||null,em:Date.now()});return dados||null;
 };
 return api;
}

