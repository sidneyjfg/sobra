import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../../shared/db';
import { centavos, competencia, dono, idParams } from '../../../shared/schemas';
import { ErroApp, naoEncontrado } from '../../../shared/erros';
import { criarParcelas, jurosDoPlano, montarPlano, type Parcela, type Plano } from '../../contas/domain/parcelamento';
import { carregarParcelados } from './repo';

function resumo(plano: Plano, parcelas: Parcela[]) {
  const minhas = parcelas.filter((p) => p.planoId === plano.id).sort((a, b) => a.numero - b.numero);
  const abertas = minhas.filter((p) => p.status === 'aberta');
  const ultima = minhas[minhas.length - 1];
  return {
    id: plano.id,
    descricao: plano.descricao,
    nParcelas: plano.nParcelas,
    dono: plano.dono ?? 'casa',
    valorParcela: minhas[0]?.valor ?? 0,
    ...jurosDoPlano(plano),
    pagas: minhas.length - abertas.length,
    faltaPagar: abertas.reduce((s, p) => s + p.valor, 0),
    proxima: abertas[0] ? { numero: abertas[0].numero, competencia: abertas[0].competencia } : null,
    terminaEm: ultima?.competencia ?? null,
    cronograma: minhas.map((p) => ({ numero: p.numero, rotulo: `${p.numero}/${plano.nParcelas}`, competencia: p.competencia, valor: p.valor, status: p.status })),
  };
}

export const parceladosRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  app.get('/installments', async () => {
    const { planos, parcelas } = await carregarParcelados(db);
    const lista = planos.map((p) => resumo(p, parcelas)).sort((a, b) => (a.terminaEm ?? '').localeCompare(b.terminaEm ?? ''));
    return {
      planos: lista.map(({ cronograma, ...p }) => p),
      resumo: {
        porMes: lista.reduce((s, p) => s + (p.proxima ? p.valorParcela : 0), 0),
        faltaPagar: lista.reduce((s, p) => s + p.faltaPagar, 0),
        jurosTotal: lista.reduce((s, p) => s + p.juros, 0),
      },
    };
  });

  app.get('/installments/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const { planos, parcelas } = await carregarParcelados(db);
    const plano = planos.find((p) => p.id === id);
    if (!plano) throw naoEncontrado('Parcelado');
    return resumo(plano, parcelas);
  });

  // Você informa o que o banco mostra: valor à vista, número de parcelas e valor da parcela.
  // O total pago e o juros saem daí (10x de 20 numa compra de 100 = 100 de juros).
  app.post('/installments', async (req, rep) => {
    const b = z.object({
      descricao: z.string().min(1).max(80), valorAvista: centavos, nParcelas: z.number().int().min(2).max(120),
      valorParcela: centavos, primeiraCompetencia: competencia, dono: dono.default('casa'),
      parcelaAtual: z.number().int().min(1).default(1),
    }).parse(req.body);
    if (b.parcelaAtual > b.nParcelas) throw new ErroApp(400, 'A parcela atual não pode passar do total de parcelas.');
    const id = await db.tx(async (t) => {
      const base = montarPlano({ id: '', descricao: b.descricao, valorAvista: b.valorAvista, nParcelas: b.nParcelas, valorParcela: b.valorParcela });
      const r = await t.query<{ id: string }>(
        `insert into installment_plans (descricao, valor_avista, valor_total, n_parcelas, dono) values ($1,$2,$3,$4,$5) returning id`,
        [b.descricao, b.valorAvista, base.valorTotal, b.nParcelas, b.dono]);
      const planoId = r.rows[0]!.id;
      for (const p of criarParcelas({ ...base, id: planoId }, b.primeiraCompetencia, b.parcelaAtual)) {
        await t.query(`insert into installments (plan_id, numero, competencia, valor) values ($1,$2,$3,$4)`, [planoId, p.numero, p.competencia, p.valor]);
      }
      return planoId;
    });
    const { planos, parcelas } = await carregarParcelados(db);
    return rep.code(201).send(resumo(planos.find((p) => p.id === id)!, parcelas));
  });

  app.patch('/installments/:id/parcelas/:numero', async (req) => {
    const { id } = idParams.parse(req.params);
    const { numero } = z.object({ numero: z.coerce.number().int().min(1) }).parse(req.params);
    const { status } = z.object({ status: z.enum(['aberta', 'paga']) }).parse(req.body);
    const r = await db.query(
      `update installments set status = $3 where plan_id = $1 and numero = $2 returning numero`, [id, numero, status]);
    if (!r.rows.length) throw naoEncontrado('Parcela');
    return { numero, status };
  });

  // Muda de quem é o parcelado (casa, eu ou ela): só a casa entra no Livre do casal.
  app.patch('/installments/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const b = z.object({ dono }).parse(req.body);
    const r = await db.query(`update installment_plans set dono = $2::text where id = $1 and deleted_at is null returning id`, [id, b.dono]);
    if (!r.rows.length) throw naoEncontrado('Parcelado');
    return { id, dono: b.dono };
  });

  app.delete('/installments/:id', async (req, rep) => {
    const { id } = idParams.parse(req.params);
    const r = await db.query(`update installment_plans set deleted_at = now() where id = $1 and deleted_at is null returning id`, [id]);
    if (!r.rows.length) throw naoEncontrado('Parcelado');
    return rep.code(204).send();
  });
};
