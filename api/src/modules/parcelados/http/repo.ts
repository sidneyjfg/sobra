import { n, type Db } from '../../../shared/db';
import type { Parcela, Plano } from '../../contas/domain/parcelamento';

/** Todos os planos (não apagados) e suas parcelas. Um app pessoal tem poucos, então vem tudo de uma vez. */
export async function carregarParcelados(db: Db): Promise<{ planos: Plano[]; parcelas: Parcela[] }> {
  const pl = await db.query<any>(
    `select id, descricao, valor_total, valor_avista, n_parcelas, dono from installment_plans where deleted_at is null`);
  const planos: Plano[] = pl.rows.map((p) => ({
    id: p.id, descricao: p.descricao, valorTotal: n(p.valor_total), valorAvista: n(p.valor_avista), nParcelas: p.n_parcelas, dono: p.dono,
  }));
  const pa = await db.query<any>(
    `select i.plan_id, i.numero, i.competencia, i.valor, i.status from installments i
     join installment_plans p on p.id = i.plan_id where p.deleted_at is null order by i.plan_id, i.numero`);
  const parcelas: Parcela[] = pa.rows.map((r) => ({
    planoId: r.plan_id, numero: r.numero, competencia: r.competencia, valor: n(r.valor), status: r.status,
  }));
  return { planos, parcelas };
}
