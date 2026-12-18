// ============================================================
// MARKCARRO - Edge Function: enviar-email-cadastro  (etapa 5)
// ============================================================
// Dois avisos por e-mail (Brevo) do fluxo de contas com aprovação:
//  - evento 'novo'    : a pessoa acabou de se cadastrar -> avisa os Admins ATIVOS da secretaria
//                       escolhida. Chamada SEM login (a pessoa ainda não pode entrar); por isso só envia
//                       se existir um cadastro PENDENTE criado há menos de 60 min e ainda não avisado
//                       (coluna profiles.aviso_cadastro_em) - no máximo 1 aviso por cadastro.
//  - evento 'decisao' : o Admin aprovou ou recusou -> avisa a pessoa. Exige login de Admin da mesma
//                       secretaria (ou superadmin), decisão feita por ele nos últimos 30 min, 1 aviso por decisão.
// A resposta nunca diz se um e-mail existe ou não (sempre { ok: true } no evento 'novo').
// Secrets (os mesmos das outras funções): BREVO_API_KEY, AGENDA_EMAIL_REMETENTE,
// AGENDA_EMAIL_REMETENTE_NOME (opcional) e APP_URL (opcional, link do botão).
// Publicar: supabase functions deploy enviar-email-cadastro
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
const ORIGENS_PADRAO = ['https://neil-semed.github.io', 'https://localhost', 'http://localhost', 'capacitor://localhost', 'ionic://localhost'];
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
const MODELO = 'v20261207a';
const esc = (t: unknown) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ZWSP = '​';
const semLink = (t: string) => `<span style="color:inherit;text-decoration:none;">${esc(String(t).split('').join(ZWSP))}</span>`;
const FAVICON_URL = 'https://neil-semed.github.io/MarkCarro_v2/favicon.png';

function agoraBR(): string {
  const p = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
  const g = (t: string) => p.find((x) => x.type === t)?.value || '';
  return `${g('day')}/${g('month')}/${g('year')} às ${g('hour')}:${g('minute')}`;
}

function montarHtml(titulo: string, sigla: string, nomeSec: string, corpo: string, rodape: string, botao?: { texto: string; url: string }): string {
  const b = botao
    ? `<p style="margin:14px 0 4px;"><a href="${esc(botao.url)}" style="display:inline-block;background:#1e40af;color:#fff;text-decoration:none;font-size:13px;font-weight:600;padding:9px 16px;border-radius:8px;">${esc(botao.texto)}</a></p>`
    : '';
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="Content-Language" content="pt-BR">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no"></head>
<body style="margin:0;padding:0;">
<div style="font-family:Arial,Helvetica,sans-serif;max-width:900px;margin:0 auto;color:#1e293b;">
  <table role="presentation" style="width:100%;border-collapse:collapse;padding:12px 4px;border-bottom:2px solid #facc15;"><tr>
    <td style="padding:0 10px 0 0;width:28px;"><img src="${FAVICON_URL}" alt="" width="28" height="28" style="width:28px;height:28px;border-radius:6px;display:block;"></td>
    <td><h2 style="margin:0;font-size:15px;color:#1e293b;">MarkCarro | ${esc(titulo)}</h2><p style="margin:1px 0 0;font-size:10px;color:#64748b;">${esc(sigla)} Nova Lima</p></td></tr></table>
  <div style="padding:12px 4px;">${corpo}${b}
    <p style="font-size:10px;color:#64748b;margin-top:14px;line-height:1.5;">${rodape}<br>${esc(nomeSec)} - Nova Lima.<br>(Mensagem automática do MarkCarro - modelo ${MODELO})</p>
  </div>
</div></body></html>`;
}
const L = (k: string, v: string) => `<p style="font-size:12px;margin:0 0 5px;"><strong>${k}:</strong> ${v}</p>`;

Deno.serve(async (req: Request) => {
  const CORS_HEADERS = corsPara(req);
  const resposta = (corpo: unknown, status = 200): Response => montarResposta(corpo, status, CORS_HEADERS);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return resposta({ error: 'Método não permitido' }, 405);
  try {
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
    const ANON = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const BREVO_API_KEY = (Deno.env.get('BREVO_API_KEY') || '').trim();
    const REMETENTE_EMAIL = (Deno.env.get('AGENDA_EMAIL_REMETENTE') || '').trim();
    const REMETENTE_NOME = (Deno.env.get('AGENDA_EMAIL_REMETENTE_NOME') || 'MarkCarro').trim();
    const APP_URL = (Deno.env.get('APP_URL') || 'https://neil-semed.github.io/MarkCarro_v2/').trim();
    if (!BREVO_API_KEY || !REMETENTE_EMAIL || !SERVICE) return resposta({ error: 'E-mail não configurado no servidor.' }, 500);

    const { evento, email, id } = await req.json().catch(() => ({}));
    // Aviso de novo cadastro é público (a pessoa ainda não tem sessão): limita por IP.
    if (evento === 'novo' && excedeuLimite('cad-novo:' + ipDe(req), 10, 10 * 60 * 1000)) return resposta({ error: MSG_LIMITE }, 429);
    const db = createClient(SUPABASE_URL, SERVICE);

    const enviar = async (sigla: string, para: { email: string; name: string }[], assunto: string, html: string, replyTo?: string) => {
      const payload: Record<string, unknown> = {
        sender: { name: `${REMETENTE_NOME} · ${sigla}`, email: REMETENTE_EMAIL },
        to: para, subject: assunto, htmlContent: html,
      };
      if (replyTo) payload.replyTo = { email: replyTo };
      const rb = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!rb.ok) throw new Error(`Brevo: ${(await rb.text()) || rb.status}`);
    };

    // ---------------- novo cadastro -> Admins da secretaria ----------------
    if (evento === 'novo') {
      const em = String(email || '').trim().toLowerCase();
      if (!em) return resposta({ ok: true });
      const { data: p } = await db.from('profiles')
        .select('id, nome, email, tipo, unidade, setor, secretaria_id, situacao_conta, created_at, aviso_cadastro_em')
        .ilike('email', em).maybeSingle();
      const recente = p?.created_at && Date.now() - new Date(p.created_at).getTime() < 60 * 60 * 1000;
      if (!p || p.situacao_conta !== 'pendente' || !recente || p.aviso_cadastro_em) return resposta({ ok: true });
      // marca ANTES de enviar (e só se ninguém marcou antes): evita duplicar por clique repetido
      const { data: marcou } = await db.from('profiles').update({ aviso_cadastro_em: new Date().toISOString() })
        .eq('id', p.id).is('aviso_cadastro_em', null).select('id');
      if (!marcou || !marcou.length) return resposta({ ok: true });

      const { data: sec } = await db.from('secretarias').select('nome, sigla').eq('id', p.secretaria_id).maybeSingle();
      const sigla = String(sec?.sigla || 'SEMED').trim();
      const { data: admins } = await db.from('profiles').select('email, nome')
        .eq('tipo', 'admin').eq('ativo', true).eq('secretaria_id', p.secretaria_id).not('email', 'is', null);
      const para = (admins || []).filter((a: { email: string | null }) => a.email).map((a: { email: string; nome: string | null }) => ({ email: a.email, name: a.nome || a.email }));
      if (!para.length) return resposta({ ok: true });

      const un = [p.unidade, p.setor].filter(Boolean).join(' / ');
      const corpo = L('Nome', semLink(p.nome || '-')) + L('E-mail', semLink(p.email)) +
        L('Perfil', p.tipo === 'condutor' ? 'Condutor' : 'Solicitante') + (un ? L('Unidade / Setor', semLink(un)) : '') +
        L('Pedido em', esc(agoraBR()));
      const rodape = `Você recebe este aviso por ser administrador da ${esc(sigla)}. Cada administrador só recebe os cadastros da própria secretaria.`;
      await enviar(sigla, para, `[MarkCarro · ${sigla}] Novo cadastro aguardando aprovação`,
        montarHtml('Novo cadastro aguardando aprovação', sigla, sec?.nome || sigla, corpo, rodape, { texto: 'Revisar cadastro', url: APP_URL }));
      return resposta({ ok: true });
    }

    // ---------------- decisão -> pessoa ----------------
    if (evento === 'decisao') {
      const authHeader = req.headers.get('Authorization') || '';
      if (!authHeader || !id) return resposta({ error: 'Parâmetros inválidos.' }, 400);
      const userClient = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: authHeader } } });
      const { data: ud, error: eu } = await userClient.auth.getUser();
      if (eu || !ud?.user) return resposta({ error: 'Sessão inválida.' }, 401);
      if (excedeuLimite('cad-decisao:' + ud.user.id, 60, 10 * 60 * 1000)) return resposta({ error: MSG_LIMITE }, 429);
      const { data: op } = await db.from('profiles').select('id, tipo, ativo, superadmin, secretaria_id').eq('id', ud.user.id).maybeSingle();
      if (!op || op.tipo !== 'admin' || op.ativo === false) return resposta({ error: 'Só administradores.' }, 403);
      const { data: alvo } = await db.from('profiles')
        .select('id, nome, email, secretaria_id, situacao_conta, situacao_em, situacao_por, aviso_decisao_em').eq('id', id).maybeSingle();
      if (!alvo || !alvo.email) return resposta({ ignorado: true, motivo: 'cadastro não encontrado' });
      const mesmaSec = alvo.secretaria_id === op.secretaria_id;
      if (!op.superadmin && !mesmaSec) return resposta({ error: 'Cadastro de outra secretaria.' }, 403);
      if (!['aprovado', 'recusado'].includes(alvo.situacao_conta) || alvo.situacao_por !== op.id || !alvo.situacao_em ||
          Date.now() - new Date(alvo.situacao_em).getTime() > 30 * 60 * 1000) {
        return resposta({ ignorado: true, motivo: 'sem decisão recente sua para este cadastro' });
      }
      if (alvo.aviso_decisao_em && new Date(alvo.aviso_decisao_em) >= new Date(alvo.situacao_em)) {
        return resposta({ ignorado: true, motivo: 'aviso já enviado' });
      }
      const { data: marcou } = await db.from('profiles').update({ aviso_decisao_em: new Date().toISOString() })
        .eq('id', alvo.id).eq('situacao_em', alvo.situacao_em).select('id');
      if (!marcou || !marcou.length) return resposta({ ignorado: true, motivo: 'aviso já enviado' });

      const { data: sec } = await db.from('secretarias').select('nome, sigla, email, telefone').eq('id', alvo.secretaria_id).maybeSingle();
      const sigla = String(sec?.sigla || 'SEMED').trim();
      const contato = String(sec?.email || '').trim();
      const aprovado = alvo.situacao_conta === 'aprovado';
      const primeiro = String(alvo.nome || '').trim().split(' ')[0] || '';
      const texto = aprovado
        ? `Seu cadastro no MarkCarro foi aprovado pela ${esc(sigla)}. Você já pode entrar com seu e-mail e senha.`
        : `Seu cadastro no MarkCarro não foi aprovado pela ${esc(sigla)}. Se acha que houve engano, responda este e-mail${contato ? ` ou fale com o Transporte da ${esc(sigla)}: ${esc(contato)}` : ''}.`;
      const corpo = `<p style="font-size:14px;margin:0 0 8px;">Olá${primeiro ? ', ' + esc(primeiro) : ''}.</p><p style="font-size:13px;margin:0;line-height:1.5;">${texto}</p>`;
      const rodape = `${esc(sec?.nome || sigla)}${contato ? ' &middot; ' + esc(contato) : ''}${sec?.telefone ? ' &middot; ' + esc(sec.telefone) : ''}`;
      const titulo = aprovado ? 'Cadastro aprovado' : 'Cadastro não aprovado';
      await enviar(sigla, [{ email: alvo.email, name: alvo.nome || alvo.email }], `[MarkCarro · ${sigla}] ${titulo}`,
        montarHtml(titulo, sigla, sec?.nome || sigla, corpo, rodape, aprovado ? { texto: 'Entrar no MarkCarro', url: APP_URL } : undefined), contato || undefined);
      return resposta({ success: true });
    }

    return resposta({ error: 'Parâmetros inválidos.' }, 400);
  } catch (e) {
    console.error('Erro interno:', e);
    return resposta({ error: 'Erro interno. Tente novamente em instantes.' }, 500);
  }
});
