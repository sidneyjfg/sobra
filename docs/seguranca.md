# Segurança da API

Este app guarda dinheiro de verdade, então a API foi feita pensando em "e se alguém roubar um token?". Nenhum sistema é 100% imune, mas cada ameaça comum abaixo tem uma defesa **testada** (`api/src/seguranca.test.ts`).

## Login: não existe senha para vazar

O acesso é só pelo Google. A API não guarda senha de ninguém. Ela recebe o `idToken` do Google, confere a assinatura e o ID de cliente (audience), exige e-mail verificado e só deixa entrar os e-mails de `ALLOWED_EMAILS`. Um e-mail fora da lista é barrado e vai para o log de auditoria.

## Tokens: curtos, que giram e que dá para derrubar

| Item | Regra |
| --- | --- |
| Access token (JWT) | vale **15 minutos**; só HS256; confere emissor e audiência; token sem assinatura ou adulterado é recusado |
| Sessão | todo request confere no banco se a sessão ainda está viva. Logout ou roubo derrubam **na hora**, sem esperar o token expirar |
| Refresh token | 256 bits aleatórios, vale 30 dias e **gira a cada uso**. No banco fica só o hash SHA-256, nunca o valor |
| Roubo de refresh | se um refresh já usado aparecer de novo, a API entende que foi copiado e **derruba a sessão inteira** (e registra `refresh_reuso`) |
| "Sair de tudo" | `POST /auth/logout-all` derruba todos os aparelhos |

Mesmo que alguém consiga um token, ele serve por no máximo 15 minutos e morre no primeiro logout.

## Injeção de SQL

Todo acesso ao banco usa **consultas parametrizadas** (`$1, $2…`). Nenhum valor do usuário entra montado dentro do SQL. Ids viram UUID validado, competência vira `AAAA-MM` validado, dinheiro vira inteiro positivo. Os nomes de tabela dinâmicos vêm do código, nunca do usuário. Há teste enviando `'; drop table…` em caminho e corpo.

## Dados em repouso

- O texto das notificações do banco (o dado mais sensível) é guardado com **AES-256-GCM**; a chave fica em `ENCRYPTION_KEY`, fora do banco e do repositório. Adulteração do dado é detectada.
- Conexão com o banco só por TLS. Em produção a API **não sobe** sem TLS.

## Proteção da API

- Limite de tentativas: 10 por minuto nas rotas de login e refresh (força bruta) e 120 por minuto no resto, por IP.
- Cabeçalhos de segurança (HSTS, `nosniff` e outros), sem `x-powered-by`.
- Corpo limitado a 1 MB (5 MB só na importação, que confere se é mesmo um `.xlsx` e usa arquivo temporário privado apagado em seguida).
- Erros internos nunca mostram detalhes do banco.
- Os logs escondem o cabeçalho de autorização, o `idToken` e o `refreshToken`.
- Sem CORS: o app Android não precisa.
- Auditoria (`audit_log`): login, login negado, refresh, reuso de refresh, logout, importação.

## Dependências

`npm audit --omit=dev` sem vulnerabilidades; o CI roda isso a cada envio e o Dependabot abre atualização toda semana.

## O que você precisa fazer

1. **Nunca** colocar `DATABASE_URL`, `JWT_SECRET`, `ENCRYPTION_KEY` nem o JSON do Firebase no Git. Cadastre pelo painel ou com `shardcloud app env set`.
2. Gerar segredos fortes: `openssl rand -base64 48` (JWT) e `openssl rand -base64 32` (cifra).
3. Se a string de conexão do banco já apareceu em algum chat, e-mail ou print, **gere uma nova senha** do banco no painel.
4. Se um aparelho for perdido: `POST /auth/logout-all`.
5. Faça cópia do banco de vez em quando (painel da ShardCloud ou `pg_dump`).
6. Não perca nem commite a chave de assinatura do APK (`.jks`).

## Limites honestos

- Quem tiver o celular **desbloqueado e logado** acessa o app. Vale usar bloqueio de tela.
- A chave `ENCRYPTION_KEY` perdida = texto das notificações antigas ilegível (as compras já lançadas continuam).
- A prévia/importação de planilha aceita só `.xlsx` de até 5 MB, mas é uma pessoa de confiança enviando o arquivo.
