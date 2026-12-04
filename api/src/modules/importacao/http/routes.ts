import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../../shared/db';
import { ErroApp } from '../../../shared/erros';
import { auditar } from '../../../shared/auditoria';
import { lerPlanilha, type PreviaMes } from '../domain/planilha';

const MAX_BYTES = 5 * 1024 * 1024;
const corpo = z.object({
  arquivoBase64: z.string().min(100),
  abas: z.array(z.string().max(40)).max(36).default([]),
  previsao: z.array(z.string().max(40)).max(36).default([]),
  /** Entradas não dizem de quem são: informe por descrição ("SALARIO SID": "eu"). */
  donosDasEntradas: z.record(z.string(), z.enum(['eu', 'ela'])).default({}),
  /** Itens desmarcados na prévia (chaves devolvidas pela prévia). */
  ignorar: z.array(z.string().max(200)).max(2000).default([]),
});

const chave = (p: PreviaMes, tipo: 'fixo' | 'entrada', descricao: string) => `${p.competencia}|${tipo}|${descricao.trim().toLowerCase()}`;

/** Lê o .xlsx enviado (só em arquivo temporário privado, apagado em seguida). */
async function ler(b: z.infer<typeof corpo>): Promise<PreviaMes[]> {
  const buf = Buffer.from(b.arquivoBase64, 'base64');
  if (buf.length > MAX_BYTES) throw new ErroApp(413, 'Arquivo grande demais (máximo 5 MB)');
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) throw new ErroApp(400, 'Isso não parece um arquivo .xlsx');
  const dir = mkdtempSync(join(tmpdir(), 'sobra-'));
  try {
    const f = join(dir, 'planilha.xlsx');
    writeFileSync(f, buf, { mode: 0o600 });
    chmodSync(f, 0o600);
    try { return await lerPlanilha(f, b.abas, b.previsao); } catch { throw new ErroApp(400, 'Não consegui ler essa planilha'); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

export const importacaoRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  const opcoes = { bodyLimit: 8 * 1024 * 1024, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };

  // Só mostra o que seria importado. Não grava nada.
  app.post('/imports/preview', opcoes, async (req) => {
    const b = corpo.parse(req.body);
    const meses = await ler(b);
    return {
      meses: meses.map((p) => ({
        competencia: p.competencia, aba: p.aba, previsao: !!p.previsao, balanco: p.balanco, abatendo: p.abatendo, avisos: p.avisos,
        entradas: p.previsao ? [] : p.entradas.map((e) => ({ chave: chave(p, 'entrada', e.descricao), descricao: e.descricao, valor: e.valor })),
        fixos: p.fixos.map((f) => ({ chave: chave(p, 'fixo', f.descricao), descricao: f.descricao, valor: f.valor, data: f.data, status: f.valor == null ? 'falta_valor' : f.status, dono: f.derivadoDe ?? 'casa' })),
      })),
    };
  });

  app.post('/imports/confirm', opcoes, async (req, rep) => {
    const b = corpo.parse(req.body);
    const meses = await ler(b);
    const ignorar = new Set(b.ignorar.map((s) => s.toLowerCase()));
    const donos = new Map(Object.entries(b.donosDasEntradas).map(([k, v]) => [k.trim().toLowerCase(), v]));
    const semDono = new Set<string>();
    for (const p of meses) if (!p.previsao) for (const e of p.entradas)
      if (!ignorar.has(chave(p, 'entrada', e.descricao)) && !donos.has(e.descricao.trim().toLowerCase())) semDono.add(e.descricao);
    if (semDono.size) throw new ErroApp(400, `Diga de quem é cada entrada em donosDasEntradas: ${[...semDono].join(', ')}`);

    const r = { contasCriadas: 0, linhasCriadas: 0, linhasJaExistiam: 0, entradasCriadas: 0, entradasJaExistiam: 0, ignoradas: 0 };
    await db.tx(async (t) => {
      for (const p of meses) {
        for (const f of p.fixos) {
          if (ignorar.has(chave(p, 'fixo', f.descricao))) { r.ignoradas++; continue; }
          const dono = f.derivadoDe ?? 'casa';
          const dia = f.data ? Number(f.data.slice(8, 10)) || 1 : 1;
          let bill = (await t.query<{ id: string }>(
            `select id from bills where lower(nome) = lower($1) and dono = $2 and tipo = 'fixa' and deleted_at is null limit 1`, [f.descricao, dono])).rows[0];
          if (!bill) {
            bill = (await t.query<{ id: string }>(
              `insert into bills (nome, valor_padrao, tipo, variavel, dia_venc, dono, inicio) values ($1,$2,'fixa',$3,$4,$5,$6) returning id`,
              [f.descricao, f.valor ?? 0, f.valor == null, dia, dono, p.competencia])).rows[0]!;
            r.contasCriadas++;
          } else await t.query(`update bills set inicio = $2 where id = $1 and inicio > $2`, [bill.id, p.competencia]);
          const status = f.valor == null ? 'falta_valor' : f.status;
          const ins = await t.query(
            `insert into bill_instances (bill_id, competencia, valor, estimada, status, pago_em) values ($1,$2,$3,$4,$5,$6)
             on conflict (bill_id, competencia) do nothing returning id`,
            [bill.id, p.competencia, f.valor ?? 0, f.valor == null, status, status === 'paga' ? f.data : null]);
          ins.rows.length ? r.linhasCriadas++ : r.linhasJaExistiam++;
        }
        if (p.previsao) continue; // mês de previsão não importa entradas: o aviso de recebimento continua valendo
        for (const e of p.entradas) {
          if (ignorar.has(chave(p, 'entrada', e.descricao))) { r.ignoradas++; continue; }
          const pessoa = donos.get(e.descricao.trim().toLowerCase())!;
          const tipo = /extra/i.test(e.descricao) ? 'extra' : 'salario';
          const pid = (await t.query<{ id: string }>(`select id from people where tipo = $1 and deleted_at is null`, [pessoa])).rows[0]?.id;
          if (!pid) throw new ErroApp(409, `Cadastre primeiro a pessoa "${pessoa}" em /people`);
          const ja = await t.query(`select 1 from incomes where person_id = $1 and competencia = $2 and valor = $3 and tipo = $4 and deleted_at is null`, [pid, p.competencia, e.valor, tipo]);
          if (ja.rows.length) { r.entradasJaExistiam++; continue; }
          await t.query(`insert into incomes (person_id, tipo, valor, competencia, recebido_em) values ($1,$2,$3,$4,$5)`, [pid, tipo, e.valor, p.competencia, `${p.competencia}-01`]);
          r.entradasCriadas++;
        }
      }
      await t.query(`insert into import_jobs (arquivo, status, linhas, erros) values ('planilha.xlsx','confirmada',$1,$2)`, [r.linhasCriadas + r.entradasCriadas, JSON.stringify(meses.flatMap((m) => m.avisos))]);
    });
    await auditar(db, 'importacao', { userId: req.user.sub, ip: req.ip, detalhe: r });
    return rep.code(201).send({ ...r, avisos: meses.flatMap((m) => m.avisos.map((a) => `${m.competencia}: ${a}`)) });
  });

  // Zera os lançamentos (entradas, contas, compras, parcelados, dívidas, metas, vales, lembretes, fechamentos).
  // Mantém login, pessoas, categorias e configurações. Exige a frase de confirmação.
  app.post('/admin/limpar-tudo', { config: { rateLimit: { max: 3, timeWindow: '1 hour' } } }, async (req, rep) => {
    const b = z.object({ confirmacao: z.literal('LIMPAR TUDO') }).parse(req.body);
    void b;
    const tabelas = ['voucher_moves', 'vouchers', 'schedule_occurrences', 'schedules', 'bill_instances', 'bills', 'installments', 'installment_plans',
      'notification_captures', 'transactions', 'debt_payments', 'debts', 'goal_deposits', 'goals', 'month_closings', 'incomes', 'import_jobs'];
    await db.tx(async (t) => { await t.query(`truncate table ${tabelas.join(', ')} restart identity`); });
    await auditar(db, 'limpar_tudo', { userId: req.user.sub, ip: req.ip, detalhe: { tabelas: tabelas.length } });
    return rep.code(200).send({ ok: true });
  });
};
