import { buildApp } from './app';
import { lerConfig } from './config';
import { pgDb } from './shared/db';
import { iniciarBanco } from './infra/migrate';
import { verificadorGoogle } from './infra/google';

const cfg = lerConfig();
const db = pgDb(cfg.databaseUrl, cfg.databaseSsl);
const estado = await iniciarBanco(db);
const app = await buildApp({
  db, jwtSecret: cfg.jwtSecret, verificarGoogle: verificadorGoogle(cfg.googleClientId),
  emailsPermitidos: cfg.allowedEmails, trustProxy: cfg.trustProxy, logger: true,
});
app.log.info(`banco: ${estado}`);
await app.listen({ port: cfg.port, host: '0.0.0.0' });
const parar = async () => { await app.close(); await db.close(); process.exit(0); };
process.on('SIGTERM', parar); process.on('SIGINT', parar);
