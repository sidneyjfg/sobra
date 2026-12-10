<div align="center">

# Sobra

**O controle de gastos do casal que responde uma pergunta só: quanto está livre?**

![status](https://img.shields.io/badge/status-em%20desenvolvimento-yellow)
![api](https://img.shields.io/badge/API-TypeScript%20%2B%20Fastify-0F766E)
![app](https://img.shields.io/badge/app-Kotlin%20%2B%20Compose-0E7490)
![testes](https://img.shields.io/badge/testes-13%20passando-brightgreen)

<img src="docs/telas/inicio.png" width="240" alt="Tela inicial com o Pote">
<img src="docs/telas/no-vermelho.png" width="240" alt="Pote no vermelho">
<img src="docs/telas/revisar-compras.png" width="240" alt="Revisar compras">

</div>

## Por que o Sobra existe

Planilhas de gastos mostram muitos números, mas não dizem o que importa: **depois de pagar tudo, quanto sobra para cada um gastar sem culpa?** O Sobra nasceu para um casal que divide as contas e queria essa resposta num lugar só, atualizada sozinha.

A ideia central é o **Pote**: todas as entradas do mês caem num pote comum, as contas saem primeiro, e o que **sobra** é dividido. Tudo o que o app mostra gira em torno disso.

> Projeto pessoal, de uso próprio (um usuário). A API é a fonte da verdade e o app Android é o cliente.

## O Pote em uma conta

```
Entradas − Contas = Sobra
Sobra − Gastos da casa − Comprometido = Livre
Livre ÷ 2 = saldo de cada um
```

- **Comprometido:** o que faltou no mês anterior mais os cartões e parcelas que vencem neste mês.
- **Livre real** conta só compras confirmadas. O app mostra à parte quanto sobraria **se as pendentes estiverem certas**.
- **Metas** saem só do saldo pessoal. **Vales** (alimentação, refeição) têm saldo próprio e ficam fora do Pote.
- **No vermelho:** se o mês não fecha, o app mostra quanto falta e leva esse valor como comprometido para o mês seguinte.

Exemplo real dos testes: entradas R$ 14.800, contas R$ 6.200, comprometido R$ 640 → **Livre R$ 7.960**, R$ 3.980 para cada um. Com 3 compras pendentes de R$ 221,90, o Livre cai para R$ 7.738,10 se todas estiverem certas.

<img src="docs/diagramas/14-Motor-exemplos.png" alt="Exemplos com números" width="720">

## Funcionalidades

- Pote do mês com Livre, comprometido e saldo de cada pessoa
- Compras lidas automaticamente das notificações de **qualquer banco** (promoções são ignoradas) e enviadas para revisão
- Lançamento manual, parcelado e detecção de compra duplicada
- Parcelados com **juros destacado** (valor à vista × total pago), cronograma mês a mês e botão **Gerar próximo mês** que já traz as próximas parcelas
- Contas fixas, variáveis e temporárias, com aviso de "falta informar o valor"
- Recebimentos (salário, 13º, vales) com lembrete diário às 8h até você informar o valor
- Dívidas por pessoa (cartão ou Pix), metas e limite por categoria (aviso em 80% e 100%)
- Funciona **sem internet**: lança no aparelho e sincroniza depois, sem duplicar
- Tema claro e escuro
- Mostra a versão instalada e **atualiza sozinho** pelas releases do GitHub (veja [`docs/atualizacao-do-app.md`](docs/atualizacao-do-app.md))

**Baixar o APK:** [Sobra.apk (última versão)](https://github.com/sidneyjfg/sobra/releases/latest/download/Sobra.apk)

<div align="center">
<img src="docs/telas/contas.png" width="200" alt="Contas">
<img src="docs/telas/vales.png" width="200" alt="Vales">
<img src="docs/telas/recebimentos.png" width="200" alt="Recebimentos">
<img src="docs/telas/lancar.png" width="200" alt="Lançar">
<img src="docs/telas/metas.png" width="200" alt="Metas">
</div>

## Como funciona

<img src="docs/diagramas/01-Arquitetura.png" alt="Arquitetura geral" width="800">

O app só conversa com a API. A API valida o login do Google, guarda tudo no PostgreSQL, calcula o Pote e dispara os avisos por push. Mais diagramas (sequência de uma compra automática, mapa de componentes) estão no [PDF completo](docs/Sobra-fluxo-do-backend.pdf).

## Arquitetura e por que foi escolhida

Avaliamos três jeitos de organizar o código:

| Opção | Ponto forte | Limite |
|---|---|---|
| Em camadas simples (`routes/services/repositories`) | Rápida de montar | Regra de negócio se mistura com banco e HTTP |
| Clean Architecture / hexagonal | Domínio isolado e testável | Sozinha, não diz como agrupar os assuntos |
| **Por funcionalidade + Clean Architecture** (escolhida) | Uma pasta por assunto, cada uma com suas camadas | Mais pastas do que o necessário num projeto minúsculo |

**Escolha:** Clean Architecture **por funcionalidade** (monólito modular), na API e no app. O motivo: o coração do produto é a conta do Pote, que precisa ser correta e testável sem subir servidor nem banco. Com o domínio no centro, o motor é uma função pura e os testes usam os exemplos de números acima. As dependências sempre apontam para dentro: `http → application → domain` e `infra → application → domain`.

```
api/src/
├─ modules/
│  ├─ pote/
│  │  ├─ domain/        regras puras + testes   ← motor do Pote (pronto)
│  │  ├─ application/   casos de uso
│  │  ├─ infra/         Drizzle, repositórios
│  │  └─ http/          rotas Fastify + Zod
│  ├─ contas/  transacoes/  entradas/  vales/  metas/  dividas/
│  └─ avisos/  importacao/  auth/
├─ shared/              dinheiro, erros, ids
├─ infra/               db, jobs, push, config
└─ main.ts
```

No app Android a mesma ideia com MVVM: `feature/<assunto>/{data,domain,presentation}`, mais `core/` e `sync/`.

<img src="docs/diagramas/16-Codigo-da-API.png" alt="Organização da API" width="720">

## Stack

| Camada | Tecnologia |
|---|---|
| API | TypeScript, Fastify, Zod, Drizzle, pg-boss |
| Banco | PostgreSQL |
| Autenticação | Login com Google → JWT |
| Avisos | Firebase Cloud Messaging |
| Testes | Vitest |
| App | Kotlin, Jetpack Compose, Retrofit, Room, WorkManager |
| Hospedagem | Um único processo Node + PostgreSQL |

Decisões de projeto: valores em **centavos inteiros** (nunca ponto flutuante), competência no formato `AAAA-MM`, IDs UUID, exclusão lógica e `client_id` em cada lançamento para o sync offline ser idempotente.

## Como rodar

Requisitos: Node 20+ e PostgreSQL.

```bash
git clone https://github.com/sidneyjfg/sobra.git
cd sobra/api
cp .env.example .env     # preencha com os seus valores; o .env nunca é versionado
npm install
npm test                 # 65 testes: motor do Pote, parcelas, API e segurança
npm run dev              # sobe a API (lê o .env)
```

Na primeira subida a API cria as tabelas sozinha. O contrato das rotas está em [`docs/openapi.yaml`](docs/openapi.yaml) e o passo a passo de segurança em [`docs/seguranca.md`](docs/seguranca.md).

## Segurança

- Nenhuma credencial é versionada. Use `.env` (ignorado pelo Git) e consulte `api/.env.example` para ver as variáveis.
- Arquivos como `google-services.json`, chaves de conta de serviço e keystores estão no `.gitignore`.
- Se alguma chave já foi exposta, revogue e gere outra antes de publicar.
- Login só com Google (sem senha para vazar), access token de 15 min, refresh que gira com detecção de roubo, dados sensíveis cifrados com AES-256-GCM, consultas parametrizadas e limite de tentativas. Detalhes em [`docs/seguranca.md`](docs/seguranca.md).

## Estado do projeto

- [x] Desenho das telas
- [x] Fluxos e diagramas do backend
- [x] **Motor do Pote** com 13 testes
- [x] Esquema do banco (`api/db/schema.sql`, 22 tabelas)
- [x] Contrato da API (OpenAPI)
- [x] **API Fastify** (contas, parcelados com juros, Pote, gerar próximo mês, entradas, compras, metas, vales, dívidas, categorias, agenda com lembretes, notificações, importação, segurança)
- [ ] App Android
- [x] Importação da planilha atual (prévia + confirmar)

## Documentação

Todos os diagramas (arquitetura, cálculo, compra automática, modelo de dados, endpoints, stack, sequência) estão em [`docs/Sobra-fluxo-do-backend.pdf`](docs/Sobra-fluxo-do-backend.pdf).

## Uso

Projeto pessoal de Sidney Junio, publicado para consulta e portfólio. Todos os direitos reservados: não há licença para uso comercial nem redistribuição.
