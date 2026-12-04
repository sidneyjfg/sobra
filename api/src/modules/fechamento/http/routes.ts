import type { FastifyPluginAsync } from 'fastify';
import { type Db } from '../../../shared/db';
import { mesParams } from '../../../shared/schemas';
import { carregarPote } from '../../pote/http/routes';

export const fechamentoRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  // Fecha o mês: se faltou dinheiro, o déficit vira "comprometido" do mês seguinte. Pode fechar de novo (atualiza).
  app.post('/months/:mes/close', async (req) => {
    const { mes } = mesParams.parse(req.params);
    const pote = await carregarPote(db, mes);
    const saldoFinal = pote.saldosPessoais.eu + pote.saldosPessoais.ela;
    await db.query(
      `insert into month_closings (competencia, saldo_final, deficit_levado) values ($1,$2,$3)
       on conflict (competencia) do update set saldo_final = excluded.saldo_final, deficit_levado = excluded.deficit_levado, fechado_em = now()`,
      [mes, saldoFinal, pote.deficitParaProximo]);
    return { competencia: mes, saldoFinal, deficitLevado: pote.deficitParaProximo };
  });
  // Reabrir o mês (ex.: corrigir um valor).
  app.delete('/months/:mes/close', async (req, rep) => {
    const { mes } = mesParams.parse(req.params);
    await db.query(`delete from month_closings where competencia = $1`, [mes]);
    return rep.code(204).send();
  });
};
