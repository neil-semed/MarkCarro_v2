# Segurança - MarkCarro (SEMED Nova Lima)

Regras para quem mexe neste repositório (ele é **público**):

1. **Nunca** commitar senhas, e-mails/telefones de pessoas, `service_role`, senha de banco, chave da Brevo, `BACKUP_PASSPHRASE`, keystore de release ou qualquer `.env`. Isso fica em *Supabase > Edge Functions > Secrets* e *GitHub > Settings > Secrets*.
2. A chave `anon` do Supabase em `config.js` é pública por natureza; a proteção real é a RLS e as funções do banco (`Supabase/*.sql`). Toda tabela nova precisa de `ENABLE ROW LEVEL SECURITY` e política.
3. Todo texto vindo do banco que entra em `innerHTML`/template deve passar por `escHtml()` (`utils.js`). Não use `eval`/`document.write`.
4. Ao mudar o `index.html`, mantenha a meta `Content-Security-Policy` e, se precisar de um domínio novo (CDN/API), inclua-o nela.
5. Edge Functions: origem permitida em `ALLOWED_ORIGINS` (secret), limite de requisições e mensagens de erro genéricas.
6. Vulnerabilidade encontrada: avise o responsável pelo sistema por canal privado (não abra issue pública com detalhes).
