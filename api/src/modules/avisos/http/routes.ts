import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { n, type Db } from '../../../shared/db';
import { centavos, competencia, idParams, mesParams, uuid } from '../../../shared/schemas';
import { ErroApp, naoEncontrado } from '../../../shared/erros';
import { rotaApagar } from '../../../shared/rotas';

const corpo = z.object({
  alvo: z.enum(['income', 'voucher']),
  refId: uuid.nullable().optional(), // income: id da pessoa; voucher: id do vale
  rotulo: z.string().min(1).max(40),
  diaDoMes: z.number().int().min(1).max(31),
  horaAviso: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default('08:00'),
  repetirAteInformar: z.boolean().default(true),
  ativo: z.boolean().default(true),
});
const SEL = `select id, alvo, ref_id as "refId", rotulo, dia_do_mes as "diaDoMes", to_char(hora_aviso,'HH24:MI') as "horaAviso",
  repetir_ate_informar as "repetirAteInformar", ativo from schedules`;

/** Garante um aviso por agenda ativa no mês. */
export async function garantirOcorrencias(db: Db, mes: string) {
  await db.query(
    `insert into schedule_occurrences (schedule_id, competencia) select id, $1 from schedules where ativo and deleted_at is null on conflict do nothing`, [mes]);
}

export const avisosRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  app.get('/schedules', async () => (await db.query(`${SEL} where deleted_at is null order by dia_do_mes, rotulo`)).rows);
  app.post('/schedules', async (req, rep) => {
    const b = corpo.parse(req.body);
    const r = await db.query<{ id: string }>(
      `insert into schedules (alvo, ref_id, rotulo, dia_do_mes, hora_aviso, repetir_ate_informar, ativo) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [b.alvo, b.refId ?? null, b.rotulo, b.diaDoMes, b.horaAviso, b.repetirAteInformar, b.ativo]);
    return rep.code(201).send(r.rows[0]);
  });
  app.patch('/schedules/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const b = corpo.partial().parse(req.body);
    const r = await db.query(
      `update schedules set rotulo = coalesce($2,rotulo), dia_do_mes = coalesce($3,dia_do_mes), hora_aviso = coalesce($4::time,hora_aviso),
         repetir_ate_informar = coalesce($5,repetir_ate_informar), ativo = coalesce($6,ativo), ref_id = coalesce($7,ref_id) where id = $1 and deleted_at is null returning id`,
      [id, b.rotulo ?? null, b.diaDoMes ?? null, b.horaAviso ?? null, b.repetirAteInformar ?? null, b.ativo ?? null, b.refId ?? null]);
    if (!r.rows.length) throw naoEncontrado('Agenda');
    return { id };
  });
  rotaApagar(app, db, '/schedules', 'schedules', 'Agenda');

  app.get('/months/:mes/schedule-occurrences', async (req) => {
    const { mes } = mesParams.parse(req.params);
    await garantirOcorrencias(db, mes);
    return (await db.query(
      `select o.id, s.id as "agendaId", s.ref_id as "refId", s.rotulo, s.alvo, s.dia_do_mes as "diaDoMes", o.informado_em as "informadoEm" from schedule_occurrences o
       join schedules s on s.id = o.schedule_id where o.competencia = $1 and s.deleted_at is null order by s.dia_do_mes`, [mes])).rows;
  });

  // "Informar o valor": lança a entrada (ou o crédito do vale) e para os avisos.
  app.post('/schedule-occurrences/:id/informar', async (req, rep) => {
    const { id } = idParams.parse(req.params);
    const b = z.object({ valor: centavos, tipo: z.enum(['salario', 'extra', 'freela', '13o', 'outro']).default('salario') }).parse(req.body);
    await db.tx(async (t) => {
      const o = await t.query<any>(
        `select o.id, o.competencia, o.informado_em, s.alvo, s.ref_id from schedule_occurrences o join schedules s on s.id = o.schedule_id
         where o.id = $1 and s.deleted_at is null for update of o`, [id]);
      const x = o.rows[0];
      if (!x) throw naoEncontrado('Aviso');
      if (x.informado_em) throw new ErroApp(409, 'Esse valor já foi informado');
      if (!x.ref_id) throw new ErroApp(409, 'Essa agenda não está ligada a uma pessoa ou vale');
      if (x.alvo === 'income') {
        const p = await t.query(`select 1 from people where id = $1 and deleted_at is null and tipo in ('eu','ela')`, [x.ref_id]);
        if (!p.rows.length) throw new ErroApp(409, 'Pessoa da agenda não existe mais');
        await t.query(`insert into incomes (person_id, tipo, valor, competencia, recebido_em) values ($1,$2,$3,$4,current_date)`, [x.ref_id, b.tipo, b.valor, x.competencia]);
      } else {
        const v = await t.query(`update vouchers set saldo = saldo + $2 where id = $1 and deleted_at is null returning id`, [x.ref_id, b.valor]);
        if (!v.rows.length) throw new ErroApp(409, 'Vale da agenda não existe mais');
        await t.query(`insert into voucher_moves (voucher_id, tipo, valor, onde, data) values ($1,'caiu',$2,'Agenda',current_date)`, [x.ref_id, b.valor]);
      }
      await t.query(`update schedule_occurrences set informado_em = now() where id = $1`, [id]);
    });
    return rep.code(204).send();
  });
};
