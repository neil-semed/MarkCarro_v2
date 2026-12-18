// ============================================================
// MARKCARRO | Edge Function: bora-la-solicitacoes
//
// Ponte para o Bora Lá consultar e criar solicitações de transporte DIRETO no
// MarkCarro (tabela solicitacoes). O Bora Lá não guarda nada na própria base e
// não gerencia corridas (status/condutor continuam só no MarkCarro).
//
// Segurança (mesmo modelo da km-bridge, no sentido inverso):
//   1) Toda chamada vem com "Authorization: Bearer <token>" da sessão do usuário
//      logado no Bora Lá.
//   2) O token é validado no auth server do Bora Lá (GET .../auth/v1/user) - o
//      e-mail usado aqui é o que o Bora Lá confirma, nunca um e-mail do corpo.
//   3) A permissão (abas "Solicitações Carro"/"Nova Solicitação Carro") também é
//      conferida no Bora Lá: Admin sempre; perfil administrativo pelo perfil de
//      acesso (has_access_permission); perfis nativos por role_screen_permissions.
//   O login é o mesmo e-mail nas duas aplicações: a lista traz só as solicitações
//   desse e-mail.
//
// Ações (POST, body JSON com "action"):
//   contexto  {}                      -> dados do usuário, unidades e locais
//   setores   { unidade }             -> setores da unidade (tabelas_apoio)
//   listar    {}                      -> solicitações do e-mail logado + condutores
//   criar     (envia e-mail "Recebemos seu pedido" a quem criou)
//             { datas[], hora_saida, hora_retorno, origem, destino, justificativa,
//               tipo_viagem, qtd_pessoas, unidade, setor }
//             Escola: unidade = unidade logada, setor = "ADM Escolar", nome e
//             telefone do solicitante = os do Bora Lá.
//   editar    { id, hora_saida, hora_retorno, origem, destino, qtd_pessoas, justificativa }
//   cancelar  { id }                  -> status "Desprezado" (mesma regra do MarkCarro:
//                                        até 30 min antes da saída)
//
// COMO PUBLICAR (no projeto MarkCarro):
//   1. supabase login
//   2. supabase link --project-ref gvtgtdhfciqegnjqcqlf
//   3. supabase functions deploy bora-la-solicitacoes --no-verify-jwt
//      (--no-verify-jwt: o token é do Bora Lá; a validação é feita aqui dentro)
// ============================================================

import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

// ============================================================
// SEGURANÇA (bloco igual em todas as funções do MarkCarro)
//  - CORS: só as origens do app respondem (GitHub Pages + APK). Para mudar,
//    crie o secret ALLOWED_ORIGINS (lista separada por vírgula).
//  - Cabeçalhos: nosniff, sem cache, sem referrer, sem iframe.
//  - Limite de requisições por usuário/IP (memória do servidor: segura contra
//    cliques repetidos e abuso simples; para algo mais forte use o rate limit
//    do próprio Supabase).
// ============================================================
const ORIGENS_PADRAO = ['*'];
function origensPermitidas(): string[] {
  const env = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map((s) => s.trim()).filter(Boolean);
  return env.length ? env : ORIGENS_PADRAO;
}
function corsPara(req: Request): Record<string, string> {
  const lista = origensPermitidas();
  const origem = req.headers.get('Origin') || '';
  const liberado = lista.includes('*') ? '*' : (lista.includes(origem) ? origem : lista[0]);
  return {
    'Access-Control-Allow-Origin': liberado,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '600',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  };
}
const _JANELAS = new Map<string, { n: number; ate: number }>();
function excedeuLimite(chave: string, max: number, janelaMs: number): boolean {
  const agora = Date.now();
  if (_JANELAS.size > 5000) for (const [k, v] of _JANELAS) if (v.ate < agora) _JANELAS.delete(k);
  const j = _JANELAS.get(chave);
  if (!j || j.ate < agora) { _JANELAS.set(chave, { n: 1, ate: agora + janelaMs }); return false; }
  j.n += 1;
  return j.n > max;
}
function ipDe(req: Request): string {
  return (req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'sem-ip').split(',')[0].trim();
}
function montarResposta(corpo: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });
}
const MSG_LIMITE = 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.';

// Projeto Bora Lá - chave pública (anon), a mesma que já está em config.js.
const BORA_LA_URL = 'https://rjuzhscynuleypaewgak.supabase.co';
const BORA_LA_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJqdXpoc2N5bnVsZXlwYWV3Z2FrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg2NTQwNDAsImV4cCI6MjEwNDIzMDA0MH0.enT2gJB4dy2xz_Z91tPY4ysoJ-GEEn2dpo_RHiy5jAs';

const TELA_LISTA = 'carrosolicitacoes';
const TELA_NOVA = 'carronova';

// Validação de entrada (feita aqui porque esta função usa a chave de serviço e ignora o RLS)
const limpar = (v: unknown, max: number) =>
  String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/[<>]/g, '').trim().slice(0, max);
const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
function hojeBrasilia(): string { return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); }
function somaDias(iso: string, dias: number): string { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); }
function dataValida(iso: string): boolean { const d = new Date(iso + 'T12:00:00Z'); return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso; }

async function boraGet(path: string, token: string) {
  const resp = await fetch(`${BORA_LA_URL}${path}`, { headers: { apikey: BORA_LA_ANON_KEY, Authorization: `Bearer ${token}` } });
  if (!resp.ok) return null;
  return await resp.json().catch(() => null);
}

async function boraRpc(fn: string, args: Record<string, unknown>, token: string) {
  const resp = await fetch(`${BORA_LA_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: BORA_LA_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!resp.ok) return null;
  return await resp.json().catch(() => null);
}

type UsuarioBora = { id: string; email: string; role: string; nome: string; telefone: string; escola: string | null; token: string };

async function usuarioDoBoraLa(token: string): Promise<UsuarioBora | null> {
  const user = await boraGet('/auth/v1/user', token);
  if (!user?.id || !user?.email) return null;
  const perfis = await boraGet(`/rest/v1/profiles?id=eq.${user.id}&select=*`, token);
  const p = Array.isArray(perfis) ? perfis[0] : null;
  if (!p || p.active === false) return null;
  let escola: string | null = null;
  if (p.role === 'escola' && p.school_id) {
    const escolas = await boraGet(`/rest/v1/schools?id=eq.${p.school_id}&select=name`, token);
    escola = Array.isArray(escolas) && escolas[0]?.name ? String(escolas[0].name) : null;
  }
  return {
    id: user.id,
    email: String(user.email).trim().toLowerCase(),
    role: String(p.role || ''),
    nome: String(p.full_name || user.user_metadata?.full_name || user.email),
    telefone: String(p.phone || ''),
    escola,
    token,
  };
}

async function podeVer(u: UsuarioBora, tela: string): Promise<boolean> {
  if (u.role === 'admin') return true;
  if (u.role === 'operacional') return (await boraRpc('has_access_permission', { p_screen_key: tela, p_requires_edit: false }, u.token)) === true;
  const linhas = await boraGet(`/rest/v1/role_screen_permissions?role=eq.${encodeURIComponent(u.role)}&screen_key=eq.${tela}&select=can_view`, u.token);
  return Array.isArray(linhas) && linhas[0]?.can_view === true;
}

// E-mail usado em ilike (sem diferenciar maiúsculas): "_" e "%" viram literais.
function emailLike(e: string) { return e.replace(/[\\%_]/g, (m) => '\\' + m); }

function dataBR(d: string) { const [y, m, dd] = String(d || '').slice(0, 10).split('-'); return y ? `${dd}/${m}/${y}` : '-'; }

// ------------------------------------------------------------
// E-mail "Recebemos seu pedido" (Brevo) - enviado ao e-mail de login de quem
// criou a solicitação (Escola ou Admin) assim que ela é gravada.
// Secrets (os mesmos da função enviar-agenda-email): BREVO_API_KEY,
// AGENDA_EMAIL_REMETENTE, AGENDA_EMAIL_REMETENTE_NOME (opcional).
// Nunca bloqueia a criação: qualquer falha só vai pro log.
// ------------------------------------------------------------
const FAVICON_URL = 'https://neil-semed.github.io/MarkCarro_v2/favicon.png';
const escHtml = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ZWSP = '​';
const semLinkHtml = (t: unknown) => `<span style="color:inherit;text-decoration:none;">${escHtml(String(t ?? '').split('').join(ZWSP))}</span>`;

function primeiroNomeFormatado(nome: string): string {
  if (!nome || nome.includes('@')) return '';
  const p = nome.trim().split(/\s+/)[0] || '';
  return p ? p.charAt(0).toLocaleUpperCase('pt-BR') + p.slice(1).toLocaleLowerCase('pt-BR') : '';
}

function listaDatasBR(datas: string[]): string {
  const f = datas.map(dataBR);
  if (f.length <= 1) return `no dia <strong>${escHtml(f[0] || '-')}</strong>`;
  return `nos dias <strong>${escHtml(f.slice(0, -1).join(', '))} e ${escHtml(f[f.length - 1])}</strong>`;
}

function htmlPedidoRecebido(nome: string, destino: string, datas: string[], pessoas: number): string {
  const primeiro = primeiroNomeFormatado(nome);
  const pessoasTxt = pessoas === 1 ? '1 pessoa' : `${pessoas} pessoas`;
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="Content-Language" content="pt-BR">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no"></head>
<body style="margin:0;padding:0;">
<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;color:#1e293b;">
<table role="presentation" style="width:100%;border-collapse:collapse;padding:12px 4px;border-bottom:2px solid #facc15;"><tr>
<td style="padding:0 10px 0 0;width:28px;"><img src="${FAVICON_URL}" alt="" width="28" height="28" style="width:28px;height:28px;border-radius:6px;display:block;"></td>
<td><h2 style="margin:0;font-size:15px;color:#1e293b;">MarkCarro | Pedido recebido</h2><p style="margin:1px 0 0;font-size:10px;color:#64748b;">SEMED Nova Lima</p></td></tr></table>
<div style="padding:18px 4px;font-size:13px;line-height:1.6;">
<p style="margin:0 0 12px;">Olá${primeiro ? ', <strong>' + escHtml(primeiro) + '</strong>' : ''}!</p>
<p style="margin:0 0 12px;">Recebemos o seu pedido de transporte para <strong>${semLinkHtml(destino)}</strong>, ${listaDatasBR(datas)}, para <strong>${escHtml(pessoasTxt)}</strong>.</p>
<p style="margin:0 0 12px;">Agora é só aguardar: vamos analisar com atenção e te damos uma resposta em breve. Pode ser que a gente precise ajustar algo, de acordo com a nossa agenda e a frota disponível.</p>
<p style="margin:0 0 12px;">Só um lembrete: os veículos podem ser compartilhados com outras solicitações, tá bom?</p>
<p style="margin:0 0 12px;">Se precisar cancelar ou alterar o pedido, é só acessar a aba <strong>Solicitações Carro</strong> no Bora Lá.</p>
<p style="margin:0;">Abraço,<br><strong>Equipe de Transporte - SEMED</strong></p>
<p style="font-size:10px;color:#64748b;margin-top:16px;">(Essa mensagem foi gerada automaticamente)</p>
</div></div></body></html>`;
}

async function enviarEmailPedidoRecebido(para: string, nome: string, destino: string, datas: string[], pessoas: number): Promise<void> {
  try {
    const chave = (Deno.env.get('BREVO_API_KEY') || '').trim();
    const remetente = (Deno.env.get('AGENDA_EMAIL_REMETENTE') || '').trim();
    const remetenteNome = (Deno.env.get('AGENDA_EMAIL_REMETENTE_NOME') || 'MarkCarro').trim();
    if (!chave || !remetente || !para || !datas.length) return;
    const ordenadas = [...datas].sort();
    const assunto = `[MarkCarro] Recebemos seu pedido de transporte - ${dataBR(ordenadas[0])}${ordenadas.length > 1 ? ` e mais ${ordenadas.length - 1} data(s)` : ''}`;
    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': chave, 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        sender: { name: remetenteNome, email: remetente },
        to: [{ email: para, name: nome || para }],
        subject: assunto,
        htmlContent: htmlPedidoRecebido(nome, destino, ordenadas, pessoas),
      }),
    });
    if (!resp.ok) console.error('bora-la-solicitacoes: Brevo recusou o e-mail de pedido recebido:', resp.status, await resp.text().catch(() => ''));
  } catch (err) {
    console.error('bora-la-solicitacoes: falha ao enviar e-mail de pedido recebido:', err);
  }
}

// Qualquer erro não previsto ainda volta com os cabeçalhos CORS (senão o navegador
// mostra só "NetworkError" e o motivo real se perde).
Deno.serve(async (req) => {
  const CORS_HEADERS = corsPara(req);
  const json = (body: unknown, status = 200) => montarResposta(body, status, CORS_HEADERS);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  try {
    return await atender(req);
  } catch (err) {
    console.error('bora-la-solicitacoes:', err);
    return json({ error: 'Erro no MarkCarro. Tente novamente em instantes.' }, 500);
  }
});

async function atender(req: Request): Promise<Response> {
  const CORS_HEADERS = corsPara(req);
  const json = (body: unknown, status = 200) => montarResposta(body, status, CORS_HEADERS);
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return json({ error: 'Sessão do Bora Lá não informada.' }, 401);
  const u = await usuarioDoBoraLa(token);
  if (!u) return json({ error: 'Sessão do Bora Lá inválida ou expirada. Entre novamente.' }, 401);

  if (excedeuLimite('bl:' + u.id, 150, 10 * 60 * 1000)) return json({ error: MSG_LIMITE }, 429);
  const body = await req.json().catch(() => ({}));
  const action = String(body?.action || '');
  if (['criar', 'editar', 'cancelar'].includes(action) && excedeuLimite('blw:' + u.id, 30, 10 * 60 * 1000)) return json({ error: MSG_LIMITE }, 429);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const [verLista, verNova] = await Promise.all([podeVer(u, TELA_LISTA), podeVer(u, TELA_NOVA)]);
  if (!verLista && !verNova) return json({ error: 'Seu perfil no Bora Lá não tem acesso às solicitações de carro.' }, 403);

  const { data: perfilMc } = await db.from('profiles').select('nome, unidade, setor, telefone').ilike('email', emailLike(u.email)).maybeSingle();

  async function responsavelSetor(unidade: string, setor: string): Promise<string | null> {
    const { data } = await db.from('tabelas_apoio').select('email').eq('unidade', unidade).eq('setor', setor).maybeSingle();
    return data?.email || null;
  }

  try {
    if (action === 'contexto') {
      const [{ data: apoio }, { data: locais }] = await Promise.all([
        db.from('tabelas_apoio').select('unidade').order('unidade'),
        db.from('locais').select('nome').order('nome'),
      ]);
      return json({
        usuario: { email: u.email, nome: u.nome, telefone: u.telefone, role: u.role, escola: u.escola },
        perfil_mc: perfilMc || null,
        unidades: [...new Set((apoio || []).map((r: { unidade: string }) => r.unidade).filter(Boolean))],
        locais: (locais || []).map((r: { nome: string }) => r.nome),
        pode_lista: verLista, pode_nova: verNova,
        pode_recorrencia: u.role === 'admin',
      });
    }

    if (action === 'setores') {
      const unidade = limpar(body.unidade, 150);
      const { data } = await db.from('tabelas_apoio').select('setor').eq('unidade', unidade).order('setor');
      return json({ setores: [...new Set((data || []).map((r: { setor: string }) => r.setor).filter(Boolean))] });
    }

    if (action === 'listar') {
      if (!verLista) return json({ error: 'Sem acesso à aba Solicitações Carro.' }, 403);
      const { data, error } = await db.from('solicitacoes').select('*').ilike('email_solicitante', emailLike(u.email)).order('data_solicitacao', { ascending: false }).limit(500);
      if (error) throw error;
      const emails = [...new Set((data || []).flatMap((s: Record<string, string>) => [s.condutor_ida, s.condutor_volta]).filter(Boolean))];
      let condutores: unknown[] = [];
      if (emails.length) {
        const { data: c } = await db.from('profiles').select('email, nome, telefone, capacidade').in('email', emails);
        condutores = c || [];
      }
      // Cards "Meu setor": só totais da mesma unidade + setor.
      // Usa a unidade/setor do cadastro no MarkCarro; sem cadastro, a última solicitação; senão Escola = unidade logada + ADM Escolar.
      // Sem unidade/setor no cadastro, usa os da solicitação mais recente do próprio usuário.
      const ultima = (data || []).find((x: Record<string, string>) => x.unidade && x.setor) as Record<string, string> | undefined;
      const unidadeSetor = perfilMc?.unidade || ultima?.unidade || u.escola || '';
      const setorSetor = perfilMc?.setor || ultima?.setor || (u.escola ? 'ADM Escolar' : '');
      let setor = null;
      if (unidadeSetor && setorSetor) {
        const { data: ds } = await db.from('solicitacoes').select('status').eq('unidade', unidadeSetor).eq('setor', setorSetor);
        const st = (ds || []).map((x: { status: string }) => x.status || 'Pendente');
        setor = {
          total: st.length,
          pendentes: st.filter((x: string) => ['Pendente', 'Em Análise'].includes(x)).length,
          aprovadas: st.filter((x: string) => x === 'Confirmada').length,
          ocupadas: st.filter((x: string) => x === 'Ocupado').length,
          canceladas: st.filter((x: string) => ['Cancelada', 'Desprezado'].includes(x)).length,
        };
      }
      const { data: locais } = await db.from('locais').select('nome').order('nome');
      return json({ email: u.email, perfil_mc: perfilMc || null, solicitacoes: data || [], condutores, setor, locais: (locais || []).map((l: { nome: string }) => l.nome) });
    }

    if (action === 'editar') {
      // Mesma regra do MarkCarro: sem motorista atribuído e até 12h antes da saída.
      if (!verLista) return json({ error: 'Sem acesso à aba Solicitações Carro.' }, 403);
      if (!ID_RE.test(String(body.id ?? ''))) return json({ error: 'Solicitação inválida.' }, 400);
      const { data: s, error } = await db.from('solicitacoes').select('*').eq('id', body.id).maybeSingle();
      if (error) throw error;
      if (!s || String(s.email_solicitante || '').trim().toLowerCase() !== u.email) return json({ error: 'Solicitação não encontrada.' }, 404);
      if (['Cancelada', 'Desprezado'].includes(s.status)) return json({ error: 'Esta solicitação já foi decidida.' }, 400);
      if (s.condutor_ida || s.condutor_volta) return json({ error: 'Já há motorista atribuído a esta viagem - não é possível editar.' }, 400);
      if (s.data_viagem && s.hora_saida) {
        const saida = new Date(`${s.data_viagem}T${String(s.hora_saida).slice(0, 5)}:00-03:00`);
        if (!isNaN(saida.getTime()) && saida.getTime() - Date.now() <= 12 * 60 * 60 * 1000) {
          return json({ error: 'Faltam menos de 12h para o horário de saída - não é mais possível editar.' }, 400);
        }
      }
      const t = (v: unknown, max = 300) => limpar(v, max);
      const patch = {
        hora_saida: t(body.hora_saida, 8), hora_retorno: t(body.hora_retorno, 8) || null,
        origem: t(body.origem, 200), destino: t(body.destino, 200), justificativa: t(body.justificativa, 1000),
        qtd_pessoas: Math.min(200, Math.max(1, parseInt(String(body.qtd_pessoas), 10) || 1)),
        editado_pelo_solicitante: true,
      };
      if (!patch.hora_saida || !patch.origem || !patch.destino || !patch.justificativa) return json({ error: 'Preencha hora de saída, origem, destino e justificativa.' }, 400);
      if (!HORA_RE.test(patch.hora_saida) || (patch.hora_retorno && !HORA_RE.test(patch.hora_retorno))) return json({ error: 'Horário inválido.' }, 400);
      const { error: errUp } = await db.from('solicitacoes').update(patch).eq('id', s.id);
      if (errUp) throw errUp;
      return json({ ok: true });
    }

    if (action === 'criar') {
      if (!verNova) return json({ error: 'Sem acesso à aba Nova Solicitação Carro.' }, 403);
      const txt = (v: unknown, max = 300) => limpar(v, max);
      const escola = !!u.escola;
      const unidade = escola ? u.escola! : txt(body.unidade, 150);
      const setor = escola ? 'ADM Escolar' : txt(body.setor, 150);
      const base = {
        email_solicitante: u.email,
        // Escola (ou quem não tem cadastro no MarkCarro): nome e telefone vêm do Bora Lá.
        nome_ext: escola || !perfilMc ? u.nome : null,
        telefone_ext: escola || !perfilMc ? (u.telefone || null) : null,
        unidade, setor,
        hora_saida: txt(body.hora_saida, 8), hora_retorno: txt(body.hora_retorno, 8),
        origem: txt(body.origem, 200), destino: txt(body.destino, 200), justificativa: txt(body.justificativa, 1000),
        tipo_viagem: ['Motorista', 'Motoboy'].includes(txt(body.tipo_viagem)) ? txt(body.tipo_viagem) : 'Motorista',
        qtd_pessoas: Math.min(200, Math.max(1, parseInt(String(body.qtd_pessoas), 10) || 1)),
      };
      let datas: string[] = Array.isArray(body.datas) ? body.datas.map(txt).filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)) : [];
      if (u.role !== 'admin') datas = datas.slice(0, 1); // recorrência só para Admin, como no MarkCarro
      datas = datas.slice(0, 200);
      if (!datas.length || !base.unidade || !base.setor || !base.hora_saida || !base.hora_retorno || !base.origem || !base.destino || !base.justificativa) {
        return json({ error: 'Preencha todos os campos obrigatórios.' }, 400);
      }
      // Validação de formato e de regra (o RLS não vale aqui: a função usa a chave de serviço).
      if (!HORA_RE.test(base.hora_saida) || !HORA_RE.test(base.hora_retorno)) return json({ error: 'Horário inválido.' }, 400);
      const hoje = hojeBrasilia();
      const minData = u.role === 'admin' ? somaDias(hoje, -1830) : hoje;
      const maxData = somaDias(hoje, u.role === 'admin' ? 730 : 400);
      if (datas.some((d) => !dataValida(d) || d < minData || d > maxData)) return json({ error: 'Data fora do período permitido.' }, 400);
      if (!escola) {
        const { data: ok } = await db.from('tabelas_apoio').select('setor').eq('unidade', unidade).eq('setor', setor).limit(1);
        if (!ok || !ok.length) return json({ error: 'Unidade ou setor não cadastrado.' }, 400);
      }
      const { data, error } = await db.from('solicitacoes').insert(datas.map((d) => ({ ...base, data_viagem: d }))).select('id');
      if (error) throw error;
      const resp = await responsavelSetor(unidade, setor);
      if (resp) {
        await db.from('notificacoes').insert({ email_destinatario: resp, tipo: 'nova_solicitacao_setor', mensagem: `${u.nome} criou uma nova solicitação de viagem (${base.origem} → ${base.destino}).`, lida: false });
      }
      // E-mail "Recebemos seu pedido" para quem criou (nunca bloqueia a criação).
      await enviarEmailPedidoRecebido(u.email, u.nome, base.destino, datas, base.qtd_pessoas);
      return json({ criadas: (data || []).length });
    }

    if (action === 'cancelar') {
      if (!verLista) return json({ error: 'Sem acesso à aba Solicitações Carro.' }, 403);
      if (!ID_RE.test(String(body.id ?? ''))) return json({ error: 'Solicitação inválida.' }, 400);
      const { data: s, error } = await db.from('solicitacoes').select('*').eq('id', body.id).maybeSingle();
      if (error) throw error;
      if (!s || String(s.email_solicitante || '').trim().toLowerCase() !== u.email) return json({ error: 'Solicitação não encontrada.' }, 404);
      if (['Cancelada', 'Desprezado'].includes(s.status)) return json({ error: 'Esta solicitação já está cancelada.' }, 400);
      if (s.data_viagem && s.hora_saida) {
        // Horário de Brasília (UTC-3).
        const saida = new Date(`${s.data_viagem}T${String(s.hora_saida).slice(0, 5)}:00-03:00`);
        if (!isNaN(saida.getTime()) && saida.getTime() - Date.now() <= 30 * 60 * 1000) {
          return json({ error: 'Não é mais possível cancelar: faltam menos de 30 minutos para a saída.' }, 400);
        }
      }
      const { error: errUp } = await db.from('solicitacoes').update({ status: 'Desprezado' }).eq('id', s.id);
      if (errUp) throw errUp;
      const mensagem = `${u.nome} cancelou a solicitação de ${dataBR(s.data_viagem)} às ${String(s.hora_saida || '').slice(0, 5)} (${s.origem} → ${s.destino}).`;
      const { data: gestores } = await db.from('profiles').select('email').eq('tipo', 'admin').eq('ativo', true);
      const avisos = (gestores || []).map((g: { email: string }) => ({ email_destinatario: g.email, tipo: 'cancelamento_solicitante', mensagem, lida: false }));
      const resp = s.unidade && s.setor ? await responsavelSetor(s.unidade, s.setor) : null;
      if (resp) avisos.push({ email_destinatario: resp, tipo: 'cancelamento_solicitante', mensagem, lida: false });
      if (avisos.length) await db.from('notificacoes').insert(avisos);
      return json({ ok: true });
    }

    return json({ error: 'Ação desconhecida.' }, 400);
  } catch (err) {
    console.error('bora-la-solicitacoes (ação ' + action + '):', err);
    return json({ error: 'Erro inesperado no MarkCarro. Tente novamente em instantes.' }, 500);
  }
}
