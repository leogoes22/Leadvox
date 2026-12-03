// Ficha assinada do ZPro (nova LeadVox): o ZPro assina quem abriu o aplicativo e de qual empresa, e o painel só confere.
// Formato (conforme o cadastro do aplicativo global no ZPro): "<dados>.<assinatura>", as duas partes em base64url.
// A assinatura é Ed25519 sobre o TEXTO da 1ª parte, exatamente como chegou. Os dados são um JSON:
//   typ "app-launch" · aud (endereço desta ferramenta) · iss (endereço do painel) · exp/iat em segundos · jti opcional
//   user {id, nome, e-mail, perfil, restrito} · tenant {id, nome} · placement "menu"
// Para reconhecer a pessoa vale user.id + tenant.id + iss: nome e e-mail servem só para mostrar.
import crypto from 'node:crypto';

const FOLGA_S = 60;          // diferença de relógio aceita
const MAX_FICHA = 4000;      // uma ficha de verdade tem poucas centenas de bytes
const recusa = (message) => ({ status: 401, message });

export function configuracaoZpro(env = process.env) {
  const lista = (v, padrao) => String(v || padrao).split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
  const pem = String(env.ZPRO_CHAVE_PUBLICA || '').replace(/\\n/g, '\n').trim();
  return {
    chavePem: pem,
    app: lista(env.ZPRO_APP_ORIGEM, 'https://ia.leadvox.com.br')[0],
    paineis: lista(env.ZPRO_PAINEIS, 'https://crm.leadvox.com.br'),
  };
}

// Memória das fichas já usadas (jti), para uma ficha valer uma vez só.
export function memoriaDeUso() {
  const usadas = new Map();
  return {
    usar(jti, venceEm, agoraMs) {
      for (const [k, v] of usadas) if (v < agoraMs) usadas.delete(k);
      if (usadas.has(jti)) return false;
      if (usadas.size > 20000) return false;
      usadas.set(jti, venceEm * 1000 + FOLGA_S * 1000);
      return true;
    },
  };
}

const idTexto = (v) => (typeof v === 'string' || Number.isInteger(v)) && String(v).length > 0 && String(v).length <= 64 ? String(v) : '';
const texto = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

// Devolve só o que o painel precisa; qualquer problema vira 401 sem dizer qual regra falhou.
export function conferirFicha(ficha, { chavePem, app, paineis, agora = Date.now(), uso } = {}) {
  if (!chavePem) throw { status: 503, message: 'A entrada pela nova LeadVox ainda não foi configurada.' };
  if (typeof ficha !== 'string' || ficha.length < 20 || ficha.length > MAX_FICHA) throw recusa('Ficha inválida.');
  const partes = ficha.split('.');
  if (partes.length !== 2 || !partes.every((p) => /^[A-Za-z0-9_-]+$/.test(p))) throw recusa('Ficha inválida.');

  let chave;
  try { chave = crypto.createPublicKey(chavePem); } catch { throw { status: 503, message: 'A entrada pela nova LeadVox ainda não foi configurada.' }; }
  if (chave.asymmetricKeyType !== 'ed25519') throw { status: 503, message: 'A entrada pela nova LeadVox ainda não foi configurada.' };

  let assinaturaOk = false;
  try { assinaturaOk = crypto.verify(null, Buffer.from(partes[0], 'utf8'), chave, Buffer.from(partes[1], 'base64url')); } catch { assinaturaOk = false; }
  if (!assinaturaOk) throw recusa('Ficha inválida.');

  let d;
  try { d = JSON.parse(Buffer.from(partes[0], 'base64url').toString('utf8')); } catch { throw recusa('Ficha inválida.'); }
  if (!d || typeof d !== 'object') throw recusa('Ficha inválida.');

  const s = Math.floor(agora / 1000);
  if (d.typ !== 'app-launch') throw recusa('Ficha inválida.');
  if (String(d.aud || '').replace(/\/+$/, '') !== app) throw recusa('Ficha inválida.');
  if (!paineis.includes(String(d.iss || '').replace(/\/+$/, ''))) throw recusa('Ficha inválida.');
  if (!Number.isFinite(d.exp) || d.exp + FOLGA_S < s) throw recusa('A ficha venceu. Abra o aplicativo de novo pelo menu.');
  if (!Number.isFinite(d.iat) || d.iat - FOLGA_S > s) throw recusa('Ficha inválida.');

  const userId = idTexto(d.user?.id), tenantId = idTexto(d.tenant?.id);
  if (!userId || !tenantId) throw recusa('Ficha inválida.');

  if (d.jti !== undefined && d.jti !== null) {
    if (typeof d.jti !== 'string' || !d.jti || d.jti.length > 128) throw recusa('Ficha inválida.');
    if (uso && !uso.usar(d.jti, d.exp, agora)) throw recusa('Essa ficha já foi usada. Abra o aplicativo de novo pelo menu.');
  }

  return {
    iss: String(d.iss).replace(/\/+$/, ''),
    userId,
    tenantId,
    nome: texto(d.user?.nome ?? d.user?.name, 120),
    email: texto(d.user?.email, 254).toLowerCase(),
    perfil: texto(d.user?.perfil ?? d.user?.profile, 40),
    restrito: d.user?.restrito === true || d.user?.restricted === true,
    empresa: texto(d.tenant?.nome ?? d.tenant?.name, 120),
  };
}
