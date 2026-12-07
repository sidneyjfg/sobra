import { OAuth2Client } from 'google-auth-library';

export interface PerfilGoogle { sub: string; email: string; nome: string }
export type VerificadorGoogle = (idToken: string) => Promise<PerfilGoogle>;

/** Confere o idToken do Google com o ID de cliente Web. Nada secreto no app. */
export function verificadorGoogle(clientId: string): VerificadorGoogle {
  const client = new OAuth2Client(clientId);
  return async (idToken) => {
    const t = await client.verifyIdToken({ idToken, audience: clientId });
    const p = t.getPayload();
    if (!p?.sub || !p.email || !p.email_verified) throw new Error('token sem e-mail verificado');
    return { sub: p.sub, email: p.email.toLowerCase(), nome: p.name ?? p.email };
  };
}
