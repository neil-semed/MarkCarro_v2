// ============================================================
// MARKCARRO - Edge Function: enviar-agenda-email
// ============================================================
// Dispara por e-mail (via Brevo) a Agenda de Corridas de um período pra
// uma lista de destinatários cadastrados na tela Gerenciar Usuários
// (tabela destinatarios_relatorio). Chamada por enviarAgendaPorEmail()
// em api.js, a partir do botão "Enviar por E-mail" na Agenda de Corridas.
//
// Identidade: mesmo padrão do km-bridge (ver _chamarKmBridge em api.js) -
// quem autoriza a chamada é o PRÓPRIO usuário logado no MarkCarro. O token
// de sessão (Authorization: Bearer ...) é repassado pro cliente Supabase
// aqui dentro, então as consultas rodam com a MESMA identidade/RLS de quem
// clicou no botão - por isso também é checado explicitamente se quem
// chamou é admin (perfil.tipo === 'admin'), pra dar um erro claro em vez
// de simplesmente devolver uma lista vazia por causa do RLS.
//
// HISTÓRICO: chegou a usar Resend (secrets RESEND_API_KEY/RESEND_FROM) -
// voltou pro Brevo porque a conta do Resend estava em modo de teste (só
// manda pro próprio e-mail do dono da conta, sem domínio verificado) e o
// Brevo permite validar só um remetente avulso, sem precisar verificar um
// domínio inteiro.
//
// Variáveis de ambiente necessárias (configurar com "supabase secrets
// set", ver INSTRUCOES_EMAIL_AGENDA.txt):
//   BREVO_API_KEY               - chave de API da conta Brevo (aba
//                                 "API Keys" dentro de SMTP & API - NÃO é
//                                 a chave/senha da aba "SMTP")
//   AGENDA_EMAIL_REMETENTE      - e-mail remetente (precisa estar
//                                 validado/autenticado na conta Brevo)
//   AGENDA_EMAIL_REMETENTE_NOME - nome exibido do remetente (opcional,
//                                 padrão "MarkCarro")
// SUPABASE_URL e SUPABASE_ANON_KEY já vêm prontas por padrão em toda
// Edge Function do Supabase - não precisa configurar.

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


function formatarDataBR(iso: string | null | undefined): string {
  if (!iso) return '';
  const [ano, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${ano}`;
}

function formatarHoraBR(hora: string | null | undefined): string {
  if (!hora) return '';
  return hora.slice(0, 5);
}

interface Solicitacao {
  id: string;
  data_viagem: string;
  hora_saida: string | null;
  hora_retorno: string | null;
  origem: string | null;
  destino: string | null;
  nome_ext: string | null;
  email_solicitante: string;
  telefone_ext: string | null;
  qtd_pessoas: number | null;
  condutor_ida: string | null;
  condutor_volta: string | null;
  status: string | null;
}

interface Destinatario {
  email: string;
  nome: string | null;
}

Deno.serve(async (req: Request) => {
  const CORS_HEADERS = corsPara(req);
  const resposta = (corpo: unknown, status = 200): Response => montarResposta(corpo, status, CORS_HEADERS);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return resposta({ error: 'Método não permitido' }, 405);

  try {
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader) return resposta({ error: 'Sessão expirada. Faça login novamente.' }, 401);

    const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
    const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || '';
    // .trim() - defesa contra espaço/quebra de linha invisível grudado na
    // hora de colar a chave no campo de Secret (causa comum do Brevo
    // devolver "Key not found" mesmo com uma chave aparentemente certa).
    const BREVO_API_KEY = (Deno.env.get('BREVO_API_KEY') || '').trim();
    const REMETENTE_EMAIL = (Deno.env.get('AGENDA_EMAIL_REMETENTE') || '').trim();
    const REMETENTE_NOME = (Deno.env.get('AGENDA_EMAIL_REMETENTE_NOME') || 'MarkCarro').trim();

    if (!BREVO_API_KEY || !REMETENTE_EMAIL) {
      return resposta({ error: 'E-mail não configurado no servidor (faltam BREVO_API_KEY / AGENDA_EMAIL_REMETENTE). Veja INSTRUCOES_EMAIL_AGENDA.txt.' }, 500);
    }
    // (o diagnóstico que mostrava início/fim da chave da Brevo na resposta foi REMOVIDO:
    //  qualquer trecho da chave não deve sair do servidor. Detalhes vão só para o log.)

    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });

    // Confirma quem está chamando (mesmo servidor de autenticação do
    // MarkCarro) e se é admin - sem isso, um não-admin só receberia listas
    // vazias por causa do RLS, sem entender o motivo.
    const { data: userData, error: erroUser } = await supabase.auth.getUser();
    if (erroUser || !userData?.user) return resposta({ error: 'Sessão inválida.' }, 401);
    if (excedeuLimite('agenda:' + userData.user.id, 8, 10 * 60 * 1000)) return resposta({ error: MSG_LIMITE }, 429);

    const { data: perfil, error: erroPerfil } = await supabase
      .from('profiles')
      .select('tipo')
      .eq('id', userData.user.id)
      .single();
    if (erroPerfil || !perfil || perfil.tipo !== 'admin') {
      return resposta({ error: 'Só administradores podem enviar a Agenda por e-mail.' }, 403);
    }

    // Secretaria em que o Admin está trabalhando (nome/sigla/contato nos textos e filtro explícito).
    const { data: secInfo } = await supabase.rpc('minha_secretaria_info');
    const escHtml = (t: unknown) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const secId: number | null = secInfo?.id ?? null;
    const sigla = String(secInfo?.sigla || 'SEMED').trim();
    const nomeSec = String(secInfo?.nome || 'Secretaria Municipal de Educação').trim();
    let contato = String(secInfo?.email || '').trim();
    if (!contato) {
      const { data: cfg } = await supabase.from('config_sistema').select('valor').eq('chave', 'email_contato_mensagens').maybeSingle();
      contato = String(cfg?.valor || '').trim();
    }

    const corpoReq = await req.json().catch(() => ({}));
    const dataInicio: string | undefined = corpoReq.data_inicio;
    const dataFim: string = corpoReq.data_fim || dataInicio;
    if (!dataInicio) return resposta({ error: 'Informe ao menos a data inicial.' }, 400);

    let qSolic = supabase
      .from('solicitacoes')
      .select('*')
      .gte('data_viagem', dataInicio)
      .lte('data_viagem', dataFim);
    if (secId) qSolic = qSolic.eq('secretaria_id', secId);
    const { data: solicitacoes, error: erroSolic } = await qSolic
      .order('data_viagem')
      .order('hora_saida');
    if (erroSolic) { console.error('agenda:', erroSolic.message); return resposta({ error: 'Erro ao buscar a agenda.' }, 500); }

    const lista = (solicitacoes || []) as Solicitacao[];
    if (!lista.length) {
      return resposta({ error: 'Não há corridas no período selecionado.' }, 400);
    }

    // CORREÇÃO URGENTE ("não está mandando para todos os emails
    // cadastrados"): antes só ia pra quem estava "Ativo" (o botão
    // "Bloquear" em Gerenciar Usuários excluía silenciosamente do envio) -
    // agora manda pra TODOS os destinatários cadastrados, bloqueados ou
    // não (o botão Bloquear/Ativar continua existindo na tela, só não
    // afeta mais quem recebe o e-mail).
    let qDest = supabase
      .from('destinatarios_relatorio')
      .select('email, nome');
    if (secId) qDest = qDest.eq('secretaria_id', secId);
    const { data: destinatarios, error: erroDestin } = await qDest;
    if (erroDestin) { console.error('destinatarios:', erroDestin.message); return resposta({ error: 'Erro ao buscar destinatários.' }, 500); }

    const listaDestinatarios = (destinatarios || []) as Destinatario[];
    if (!listaDestinatarios.length) {
      return resposta({ error: 'Nenhum destinatário cadastrado. Cadastre em Gerenciar Usuários.' }, 400);
    }

    // Resolve os e-mails de condutor_ida/condutor_volta pro NOME - a Edge
    // Function não tem acesso ao cache do navegador (cacheCondutoresParaExibicao
    // em api.js/agenda.js), então busca os perfis de condutor direto aqui.
    // Mapa e-mail (minúsculo) -> nome, de todos os perfis: serve para condutor
    // (sem diferenciar maiúscula/minúscula) e para o Solicitante cadastrado pelo app.
    const mapaCondutores: Record<string, string> = {};
    const { data: perfisNomes } = await supabase.from('profiles').select('email, nome');
    (perfisNomes || []).forEach((c: { email: string | null; nome: string | null }) => {
      if (c.email && c.nome) mapaCondutores[c.email.trim().toLowerCase()] = c.nome;
    });

    // Solicitante: nome digitado pelo gestor (externo) -> nome do cadastro -> e-mail.
    function nomeSolicitante(s: Solicitacao): string {
      if (s.nome_ext) return s.nome_ext;
      const e = String(s.email_solicitante || '').trim();
      return mapaCondutores[e.toLowerCase()] || e;
    }

    function nomeCondutor(email: string | null): string {
      if (!email) return '';
      const chave = email.trim().toLowerCase();
      return mapaCondutores[chave] || email;
    }

    // PEDIDO DO USUÁRIO: quando o condutor de IDA é diferente do de VOLTA,
    // mostra os dois na mesma célula (em vez de só um deles).
    function celulaCondutor(s: Solicitacao): string {
      const ida = nomeCondutor(s.condutor_ida);
      const volta = nomeCondutor(s.condutor_volta);
      if (ida && volta && ida !== volta) return `${ida} (ida) / ${volta} (volta)`;
      return ida || volta || '-';
    }

    const periodoTitulo = dataInicio === dataFim
      ? formatarDataBR(dataInicio)
      : `${formatarDataBR(dataInicio)} a ${formatarDataBR(dataFim)}`;

    // PEDIDO DO USUÁRIO: sem hiperlink nenhum em endereço/telefone - vários
    // clientes de e-mail (Gmail no celular, Apple Mail) "detectam" texto que
    // parece endereço/telefone e sozinhos transformam em link azul sublinhado,
    // por conta própria, DEPOIS que o e-mail já chegou - isso não depende de
    // CSS nem do <meta name="format-detection">, que o Gmail simplesmente
    // ignora (só o Apple Mail respeita). A única forma que realmente engana
    // esse "detector automático" é quebrar o texto contínuo do telefone/
    // endereço com um caractere invisível (zero-width space) entre cada
    // letra/dígito - pro olho humano continua exatamente igual, mas o
    // detector do Gmail não reconhece mais o padrão de telefone/endereço.
    const ZWSP = '​';
    const semAutoDeteccao = (texto: string) => texto.split('').join(ZWSP);
    const semLink = (texto: string) => `<span style="color:inherit;text-decoration:none;">${escHtml(texto)}</span>`;

    // CORREÇÃO (pedido do usuário, "tirar todos os hiperlinks"): Solicitante
    // e Condutor não passavam por semLink()/semAutoDeteccao() como Origem/
    // Destino e Celular já passavam - quando caía no fallback pro e-mail cru
    // (s.email_solicitante, ou o e-mail de condutor sem perfil encontrado em
    // mapaCondutores), o Gmail auto-linkava (sublinhado azul, clicável) por
    // conta própria. Agora as 4 colunas com possível e-mail/telefone cru
    // passam pelo mesmo tratamento.
    const linhasHtml = lista.map((s) => `
      <tr>
        <td style="padding:4px 7px;border:1px solid #e2e8f0;">${formatarHoraBR(s.hora_saida)}${s.hora_retorno ? ' &rarr; ' + formatarHoraBR(s.hora_retorno) : ''}</td>
        <td style="padding:4px 7px;border:1px solid #e2e8f0;">${semLink(semAutoDeteccao(s.origem || '-'))} &rarr; ${semLink(semAutoDeteccao(s.destino || '-'))}</td>
        <td style="padding:4px 7px;border:1px solid #e2e8f0;">${semLink(semAutoDeteccao(nomeSolicitante(s)))}</td>
        <td style="padding:4px 7px;border:1px solid #e2e8f0;">${semLink(semAutoDeteccao(s.telefone_ext || '-'))}</td>
        <td style="padding:4px 7px;border:1px solid #e2e8f0;text-align:center;">${s.qtd_pessoas ?? '-'}</td>
        <td style="padding:4px 7px;border:1px solid #e2e8f0;">${semLink(semAutoDeteccao(celulaCondutor(s)))}</td>
        <td style="padding:4px 7px;border:1px solid #e2e8f0;">${escHtml(s.status || 'Pendente')}</td>
      </tr>`).join('');

    // Ícone do app (favicon.png, publicado no GitHub Pages junto do resto
    // do site) ao lado do título, no lugar do preenchimento azul de antes.
    const FAVICON_URL = 'https://neil-semed.github.io/MarkCarro_v2/favicon.png';

    // CORREÇÃO (pedido do usuário, "no título, coloque um espaço após o
    // favicon"): o cabeçalho usava flexbox (display:flex + gap) pra separar
    // logo e título - gap em flexbox não é suportado em vários clientes de
    // e-mail (ex: Outlook desktop não roda flexbox de jeito nenhum), então o
    // "espaço" podia simplesmente não aparecer. Trocado por uma <table>
    // (padrão de compatibilidade em e-mail) com padding-right explícito na
    // célula da logo - funciona em qualquer cliente.
    const htmlEmail = `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:900px;margin:0 auto;color:#1e293b;">
        <table role="presentation" style="width:100%;border-collapse:collapse;padding:12px 4px;border-bottom:2px solid #facc15;">
          <tr>
            <td style="padding:0 10px 0 0;width:28px;">
              <img src="${FAVICON_URL}" alt="" width="28" height="28" style="width:28px;height:28px;border-radius:6px;display:block;">
            </td>
            <td>
              <h2 style="margin:0;font-size:15px;color:#1e293b;">MarkCarro | Agenda de Corridas</h2>
              <p style="margin:1px 0 0;font-size:10px;color:#64748b;">${escHtml(sigla)} Nova Lima</p>
            </td>
          </tr>
        </table>
        <div style="padding:12px 4px;">
          <p style="font-size:12px;margin:0 0 10px;"><strong>Período:</strong> ${periodoTitulo} &nbsp;&middot;&nbsp; <strong>Corridas:</strong> ${lista.length}</p>
          <table style="border-collapse:collapse;width:100%;font-size:10px;">
            <thead>
              <tr style="background:#facc15;">
                <th style="padding:4px 7px;border:1px solid #e2e8f0;text-align:left;">Horário</th>
                <th style="padding:4px 7px;border:1px solid #e2e8f0;text-align:left;">Origem &rarr; Destino</th>
                <th style="padding:4px 7px;border:1px solid #e2e8f0;text-align:left;">Solicitante</th>
                <th style="padding:4px 7px;border:1px solid #e2e8f0;text-align:left;">Celular</th>
                <th style="padding:4px 7px;border:1px solid #e2e8f0;text-align:left;">Pass</th>
                <th style="padding:4px 7px;border:1px solid #e2e8f0;text-align:left;">Condutor</th>
                <th style="padding:4px 7px;border:1px solid #e2e8f0;text-align:left;">Status</th>
              </tr>
            </thead>
            <tbody>${linhasHtml}</tbody>
          </table>
          <p style="font-size:10px;color:#64748b;margin-top:14px;">${escHtml(nomeSec)} - Nova Lima${contato ? ' &middot; ' + escHtml(contato) : ''}.<br>(Mensagem automática do MarkCarro - modelo v20261207a)</p>
        </div>
      </div>`;

    // Meta de format-detection vai no <head> do e-mail - impede Apple
    // Mail/Gmail mobile de auto-linkar telefone/endereço/data/e-mail.
    // CORREÇÃO (pedido do usuário, "tratar essas mensagens de segurança ou
    // texto em inglês"): lang="pt-BR" + Content-Language ajudam o Gmail a
    // detectar o idioma certo do corpo do e-mail (o aviso "parece estar em
    // inglês" aparece quando o texto corrido é escasso - a maior parte do
    // e-mail é tabela/números/nomes próprios - e o detector de idioma do
    // Gmail erra por falta de texto pra analisar). O aviso de "mensagem
    // suspeita"/imagens ocultas, por outro lado, é do histórico de
    // reputação do domínio de envio do Brevo (SPF/DKIM/DMARC) com aquele
    // destinatário - não dá pra resolver só pelo HTML do e-mail; tende a
    // sumir conforme a caixa de entrada "aprende" a confiar no remetente.
    const htmlEmailCompleto = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Language" content="pt-BR">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no">
</head>
<body style="margin:0;padding:0;">
${htmlEmail}
</body>
</html>`;

    const tituloEmail = `[MarkCarro · ${sigla}] Agenda de Corridas - ${periodoTitulo}`;

    const respostaBrevo = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': BREVO_API_KEY,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: `${REMETENTE_NOME} · ${sigla}`, email: REMETENTE_EMAIL },
        to: listaDestinatarios.map((d) => ({ email: d.email, name: d.nome || d.email })),
        subject: tituloEmail,
        htmlContent: htmlEmailCompleto,
        ...(contato ? { replyTo: { email: contato } } : {}),
      }),
    });

    const textoBruto = await respostaBrevo.text();
    let corpoResp: Record<string, unknown> = {};
    try { corpoResp = JSON.parse(textoBruto); } catch (_e) { /* não era JSON */ }

    if (!respostaBrevo.ok) {
      const motivo = (corpoResp?.message as string) || textoBruto || `HTTP ${respostaBrevo.status}`;
      console.error('Brevo recusou o envio:', respostaBrevo.status, motivo);
      return resposta({ error: 'Não foi possível enviar o e-mail agora. Avise o administrador do sistema.' }, 502);
    }

    return resposta({ success: true, enviados: listaDestinatarios.length, corridas: lista.length });
  } catch (e) {
    console.error('Erro interno:', e);
    return resposta({ error: 'Erro interno. Tente novamente em instantes.' }, 500);
  }
});
