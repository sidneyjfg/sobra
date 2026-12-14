import Fastify from 'fastify';
import { VERSAO_API } from './versao';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import { ZodError } from 'zod';
import type { Db } from './shared/db';
import { ErroApp } from './shared/erros';
import type { VerificadorGoogle } from './infra/google';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { ACCESS_SEGUNDOS, authRoutes, sessaoRoutes } from './modules/auth/http/routes';
import { pessoasRoutes } from './modules/pessoas/http/routes';
import { entradasRoutes } from './modules/entradas/http/routes';
import { transacoesRoutes } from './modules/transacoes/http/routes';
import { contasRoutes } from './modules/contas/http/routes';
import { parceladosRoutes } from './modules/parcelados/http/routes';
import { poteRoutes } from './modules/pote/http/routes';
import { categoriasRoutes } from './modules/categorias/http/routes';
import { cartoesRoutes } from './modules/cartoes/http/routes';
import { metasRoutes } from './modules/metas/http/routes';
import { valesRoutes } from './modules/vales/http/routes';
import { dividasRoutes } from './modules/dividas/http/routes';
import { configRoutes } from './modules/config/http/routes';
import { avisosRoutes } from './modules/avisos/http/routes';
import { notificacoesRoutes } from './modules/notificacoes/http/routes';
import type { Cofre } from './shared/cripto';
import { importacaoRoutes } from './modules/importacao/http/routes';
import { fechamentoRoutes } from './modules/fechamento/http/routes';
import { mcpRoutes } from './modules/mcp/http/routes';

export interface Deps {
  db: Db;
  jwtSecret: string;
  verificarGoogle: VerificadorGoogle;
  emailsPermitidos: string[];
  logger?: boolean;
  trustProxy?: boolean;
  cofre: Cofre;
  /** Segredo do conector MCP (32+ caracteres). Sem ele, a rota /mcp não existe. */
  mcpToken?: string;
}

export async function buildApp(d: Deps) {
  const app = Fastify({
    logger: d.logger ? {
      redact: ['req.headers.authorization', 'req.body.idToken', 'req.body.refreshToken'],
      // o segredo do conector MCP vai no endereço: nunca aparece no log
      serializers: { req: (r: any) => ({ method: r.method, url: String(r.url).replace(/^\/mcp\/[^/?]+/, '/mcp/***'), hostname: r.hostname, remoteAddress: r.ip }) },
    } : false,
    bodyLimit: 1_048_576, // 1 MB; a importação da planilha tem limite próprio
    trustProxy: d.trustProxy ?? false,
    disableRequestLogging: false,
  });
  await app.register(helmet, { contentSecurityPolicy: false, hsts: { maxAge: 31_536_000 } });
  await app.register(cors, { origin: false }); // o app Android não usa CORS
  await app.register(rateLimit, { global: true, max: 120, timeWindow: '1 minute' });
  await app.register(jwt, {
    secret: d.jwtSecret,
    sign: { algorithm: 'HS256', iss: 'sobra-api', aud: 'sobra-app', expiresIn: ACCESS_SEGUNDOS },
    verify: { algorithms: ['HS256'], allowedIss: 'sobra-api', allowedAud: 'sobra-app' },
  });

  app.setErrorHandler((err, _req, rep) => {
    if (err instanceof ZodError) return rep.code(400).send({ erro: 'Dados inválidos', detalhes: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
    if (err instanceof ErroApp) return rep.code(err.status).send({ erro: err.message });
    if ((err as any).statusCode && (err as any).statusCode < 500) return rep.code((err as any).statusCode).send({ erro: (err as Error).message });
    app.log.error(err as Error);
    return rep.code(500).send({ erro: 'Erro interno' });
  });

  app.get('/health', async () => ({ ok: true, versao: VERSAO_API }));
  await app.register(authRoutes(d.db, d.verificarGoogle, d.emailsPermitidos));

  if (d.mcpToken) await app.register(mcpRoutes(d.db, d.mcpToken));

  // tudo daqui para baixo exige login
  await app.register(async (priv) => {
    priv.addHook('onRequest', async (req, rep) => {
      try { await req.jwtVerify(); } catch { return rep.code(401).send({ erro: 'Entre com o Google' }); }
      // O token só vale enquanto a sessão dele estiver viva: logout ou token roubado derruba na hora.
      const ok = await d.db.query(
        `select 1 from sessions where id = $1 and user_id = $2 and revoked_at is null and rotated_at is null and expires_at > now()`,
        [req.user.sid, req.user.sub]);
      if (!ok.rows.length) return rep.code(401).send({ erro: 'Sessão encerrada' });
    });
    await priv.register(sessaoRoutes(d.db));
    await priv.register(pessoasRoutes(d.db));
    await priv.register(entradasRoutes(d.db));
    await priv.register(transacoesRoutes(d.db));
    await priv.register(contasRoutes(d.db));
    await priv.register(parceladosRoutes(d.db));
    await priv.register(poteRoutes(d.db));
    await priv.register(categoriasRoutes(d.db));
    await priv.register(cartoesRoutes(d.db));
    await priv.register(metasRoutes(d.db));
    await priv.register(valesRoutes(d.db));
    await priv.register(dividasRoutes(d.db));
    await priv.register(configRoutes(d.db));
    await priv.register(fechamentoRoutes(d.db));
    await priv.register(avisosRoutes(d.db));
    await priv.register(importacaoRoutes(d.db));
    await priv.register(notificacoesRoutes(d.db, d.cofre));
  });
  return app;
}
