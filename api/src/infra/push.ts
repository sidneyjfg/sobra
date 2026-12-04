import { readFileSync } from 'node:fs';
import { GoogleAuth } from 'google-auth-library';

export interface Push { enviar(tokens: string[], titulo: string, corpo: string): Promise<{ invalidos: string[] }> }

/** Push pelo FCM (API v1). A conta de serviço vem de arquivo fora do repositório. */
export function pushFcm(caminhoJson: string): Push {
  const cred = JSON.parse(readFileSync(caminhoJson, 'utf8'));
  const auth = new GoogleAuth({ credentials: cred, scopes: ['https://www.googleapis.com/auth/firebase.messaging'] });
  return {
    async enviar(tokens, titulo, corpo) {
      const invalidos: string[] = [];
      const cli = await auth.getClient();
      const { token } = await cli.getAccessToken();
      for (const t of tokens) {
        const r = await fetch(`https://fcm.googleapis.com/v1/projects/${cred.project_id}/messages:send`, {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ message: { token: t, notification: { title: titulo, body: corpo } } }),
        });
        if (r.status === 404 || r.status === 400) invalidos.push(t); // aparelho que não existe mais
      }
      return { invalidos };
    },
  };
}
export const pushNenhum: Push = { enviar: async () => ({ invalidos: [] }) };
