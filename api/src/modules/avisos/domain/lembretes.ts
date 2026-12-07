import type { Db } from '../../../shared/db';
import type { Push } from '../../../infra/push';
import { garantirOcorrencias } from '../http/routes';

const FUSO = 'America/Sao_Paulo';

/**
 * Roda de tempos em tempos (a cada 15 min). Para cada aviso pendente cujo dia e hora já chegaram,
 * manda um push no máximo uma vez por dia, até você informar o valor.
 * `agora` é parâmetro para poder testar.
 */
export async function rodarLembretes(db: Db, push: Push, agora = new Date()): Promise<number> {
  const mes = (await db.query<{ m: string }>(`select to_char($1::timestamptz at time zone '${FUSO}','YYYY-MM') as m`, [agora.toISOString()])).rows[0]!.m;
  await garantirOcorrencias(db, mes);
  const devidos = await db.query<{ id: string; rotulo: string }>(
    `select o.id, s.rotulo from schedule_occurrences o join schedules s on s.id = o.schedule_id
     where o.informado_em is null and s.ativo and s.deleted_at is null and o.competencia = $2
       and extract(day from $1::timestamptz at time zone '${FUSO}') >= s.dia_do_mes
       and ($1::timestamptz at time zone '${FUSO}')::time >= s.hora_aviso
       and (o.ultimo_aviso is null or (o.ultimo_aviso at time zone '${FUSO}')::date < ($1::timestamptz at time zone '${FUSO}')::date)
       and (s.repetir_ate_informar or o.ultimo_aviso is null)`, [agora.toISOString(), mes]);
  if (!devidos.rows.length) return 0;
  const aparelhos = (await db.query<{ fcm_token: string }>(`select fcm_token from devices where deleted_at is null`)).rows.map((d) => d.fcm_token);
  let enviados = 0;
  for (const d of devidos.rows) {
    if (aparelhos.length) {
      const r = await push.enviar(aparelhos, 'Falta informar um valor', `${d.rotulo}: já caiu? Toque para informar o valor.`);
      if (r.invalidos.length) await db.query(`update devices set deleted_at = now() where fcm_token = any($1::text[])`, [r.invalidos]);
      enviados++;
    }
    await db.query(`update schedule_occurrences set ultimo_aviso = $2::timestamptz where id = $1`, [d.id, agora.toISOString()]);
  }
  return enviados;
}
