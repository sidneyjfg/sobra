import { buildApp } from './app';
import { lerConfig } from './config';
import { pgDb } from './shared/db';
import { iniciarBanco } from './infra/migrate';
import { verificadorGoogle } from './infra/google';
import { criarCofre } from './shared/cripto';
import { pushFcm, pushNenhum } from './infra/push';
import { rodarLembretes } from './modules/avisos/domain/lembretes';

let cfg: ReturnType<typeof lerConfig>;
try { cfg = lerConfig(); } catch (e: any) {
  const faltas = e?.issues ? e.issues.map((i: any) => `${i.path.join('.')}: ${i.message}`) : [String(e?.message ?? e)];
  console.error('Configuração inválida (veja api/.env.example):\n- ' + faltas.join('\n- '));
  process.exit(1);
}
const db = pgDb(cfg.databaseUrl, cfg.databaseSsl);
const estado = await iniciarBanco(db);
const app = await buildApp({
  db, jwtSecret: cfg.jwtSecret, verificarGoogle: verificadorGoogle(cfg.googleClientId),
  emailsPermitidos: cfg.allowedEmails, cofre: criarCofre(cfg.encryptionKey), trustProxy: cfg.trustProxy, mcpToken: cfg.mcpToken, logger: true,
});
app.log.info(`banco: ${estado}`);
const push = process.env.FCM_SERVICE_ACCOUNT_PATH ? pushFcm(process.env.FCM_SERVICE_ACCOUNT_PATH) : pushNenhum;
if (push === pushNenhum) app.log.warn('FCM_SERVICE_ACCOUNT_PATH não definido: avisos push desligados');
// Lembretes no mesmo processo (sem fila separada, para gastar pouca memória).
const tic = setInterval(() => { rodarLembretes(db, push).catch((e) => app.log.error(e)); }, 15 * 60 * 1000);
await app.listen({ port: cfg.port, host: '0.0.0.0' });
const parar = async () => { clearInterval(tic); await app.close(); await db.close(); process.exit(0); };
process.on('SIGTERM', parar); process.on('SIGINT', parar);
