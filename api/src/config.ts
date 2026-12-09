import { z } from 'zod';

const env = z.object({
  DATABASE_URL: z.string().min(1),
  DATABASE_SSL: z.enum(['true', 'false']).default('true'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET precisa ter 32+ caracteres'),
  GOOGLE_WEB_CLIENT_ID: z.string().min(1),
  /** E-mails que podem entrar, separados por vírgula. */
  ALLOWED_EMAILS: z.string().min(3),
  /** 32 bytes em base64: openssl rand -base64 32 */
  ENCRYPTION_KEY: z.string().min(40),
  /** Atrás do proxy da hospedagem, para o IP real aparecer no limite de requisições. */
  TRUST_PROXY: z.enum(['true', 'false']).default('true'),
  /** Segredo do conector MCP (opcional). openssl rand -base64 32 | tr '+/' '-_' | tr -d '='. */
  MCP_TOKEN: z.string().min(32).regex(/^[A-Za-z0-9_-]+$/, 'só letras, números, - e _').optional(),
  NODE_ENV: z.string().default('production'),
  PORT: z.coerce.number().default(3000),
});

export function lerConfig(e: NodeJS.ProcessEnv = process.env) {
  const c = env.parse(e);
  if (c.NODE_ENV === 'production' && c.DATABASE_SSL !== 'true') throw new Error('Em produção o banco precisa de TLS (DATABASE_SSL=true)');
  if (/troque|change|exemplo|example|secret123/i.test(c.JWT_SECRET)) throw new Error('JWT_SECRET ainda é o valor de exemplo');
  return {
    databaseUrl: c.DATABASE_URL,
    databaseSsl: c.DATABASE_SSL === 'true',
    jwtSecret: c.JWT_SECRET,
    googleClientId: c.GOOGLE_WEB_CLIENT_ID,
    allowedEmails: c.ALLOWED_EMAILS.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
    encryptionKey: c.ENCRYPTION_KEY,
    trustProxy: c.TRUST_PROXY === 'true',
    mcpToken: c.MCP_TOKEN,
    port: c.PORT,
  };
}
export type Config = ReturnType<typeof lerConfig>;
