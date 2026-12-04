import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
/** Token aleatório de 256 bits, seguro para URL. */
export const tokenAleatorio = () => randomBytes(32).toString('base64url');

/** Compara em tempo constante (evita descobrir o segredo pelo tempo de resposta). */
export function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Criptografia AES-256-GCM para dados sensíveis em repouso (ex.: texto das notificações do banco). */
export function criarCofre(chaveBase64: string) {
  const chave = Buffer.from(chaveBase64, 'base64');
  if (chave.length !== 32) throw new Error('ENCRYPTION_KEY precisa ter 32 bytes em base64 (openssl rand -base64 32)');
  return {
    cifrar(texto: string): string {
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', chave, iv);
      const ct = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
      return `v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${ct.toString('base64url')}`;
    },
    decifrar(valor: string): string {
      const [v, iv, tag, ct] = valor.split('.');
      if (v !== 'v1' || !iv || !tag || !ct) throw new Error('formato inválido');
      const d = createDecipheriv('aes-256-gcm', chave, Buffer.from(iv, 'base64url'));
      d.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
    },
  };
}
export type Cofre = ReturnType<typeof criarCofre>;
