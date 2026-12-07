import { createHash } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { n, type Db } from '../../../shared/db';
import type { Cofre } from '../../../shared/cripto';
import { idParams, uuid } from '../../../shared/schemas';
import { naoEncontrado } from '../../../shared/erros';
import { interpretarNotificacao } from '../domain/interpretar';

export const notificacoesRoutes = (db: Db, cofre: Cofre): FastifyPluginAsync => async (app) => {
  // O app manda o texto das notificações dos bancos. O texto bruto é guardado cifrado.
  app.post('/notifications/capture', async (req, rep) => {
    const b = z.object({ app: z.string().min(1).max(80), texto: z.string().min(1).max(2000), recebidoEm: z.string().datetime(), clientId: uuid.optional() }).parse(req.body);
    const r = interpretarNotificacao(b.texto);
    const out = await db.tx(async (t) => {
      if (b.clientId) {
        const ja = await t.query<any>(`select id, status, transaction_id from notification_captures where client_id = $1`, [b.clientId]);
        if (ja.rows[0]) return { id: ja.rows[0].id, status: ja.rows[0].status, transacaoId: ja.rows[0].transaction_id, repetida: true };
      }
      let txId: string | null = null;
      if (r.status === 'compra') {
        const dia = b.recebidoEm.slice(0, 10);
        const hash = createHash('sha1').update(`${r.valor}|${r.estabelecimento.toLowerCase()}|${b.recebidoEm.slice(0, 16)}`).digest('hex');
        const dup = await t.query<{ id: string }>(`select id from transactions where dedup_hash = $1 and deleted_at is null limit 1`, [hash]);
        if (dup.rows[0]) txId = dup.rows[0].id; // mesma compra já lançada à mão: não duplica
        else txId = (await t.query<{ id: string }>(
          `insert into transactions (valor, estabelecimento, dono, data, competencia, origem, status, dedup_hash)
           values ($1,$2,'casa',$3,$4,'notificacao','a_classificar',$5) returning id`, [r.valor, r.estabelecimento, dia, dia.slice(0, 7), hash])).rows[0]!.id;
      }
      const c = await t.query<{ id: string }>(
        `insert into notification_captures (app, texto_bruto, valor, estabelecimento, recebido_em, status, transaction_id, client_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
        [b.app, cofre.cifrar(b.texto), r.status === 'compra' ? r.valor : null, r.status === 'compra' ? r.estabelecimento : null, b.recebidoEm, r.status, txId, b.clientId ?? null]);
      return { id: c.rows[0]!.id, status: r.status, transacaoId: txId, repetida: false };
    });
    return rep.code(201).send(out);
  });

  app.get('/notifications/captures', async () => {
    const r = await db.query<any>(`select id, app, texto_bruto, valor, estabelecimento, recebido_em as "recebidoEm", status, transaction_id as "transacaoId" from notification_captures order by recebido_em desc limit 100`);
    return r.rows.map(({ texto_bruto, ...c }) => {
      let texto = '[não foi possível decifrar]';
      try { texto = cofre.decifrar(texto_bruto); } catch { /* chave trocada ou dado adulterado */ }
      return { ...c, valor: c.valor === null ? null : n(c.valor), texto };
    });
  });
  app.delete('/notifications/captures/:id', async (req, rep) => {
    const { id } = idParams.parse(req.params);
    const r = await db.query(`delete from notification_captures where id = $1 returning id`, [id]);
    if (!r.rows.length) throw naoEncontrado('Captura');
    return rep.code(204).send();
  });
};
