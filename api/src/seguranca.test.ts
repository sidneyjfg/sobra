import { describe, expect, it } from 'vitest';
import { criarApp } from './test/helper';
import { criarCofre } from './shared/cripto';

describe('segurança', () => {
  it('sem login nada passa (só /health)', async () => {
    const { pedir } = await criarApp();
    expect((await pedir('GET', '/health')).statusCode).toBe(200);
    for (const u of ['/people', '/installments', '/months/2026-12/pote', '/months/2026-12/bills'])
      expect((await pedir('GET', u)).statusCode).toBe(401);
    expect((await pedir('POST', '/months/2026-12/generate-next')).statusCode).toBe(401);
  });

  it('e-mail fora da lista é barrado e fica na auditoria', async () => {
    const { pedir, db } = await criarApp();
    const r = await pedir('POST', '/auth/google', undefined, { idToken: 'ok:intruso@x.com' });
    expect(r.statusCode).toBe(403);
    expect((await db.query(`select 1 from audit_log where evento = 'login_negado'`)).rows).toHaveLength(1);
    expect((await pedir('POST', '/auth/google', undefined, { idToken: 'lixo-lixo-lixo' })).statusCode).toBe(401);
  });

  it('token adulterado, sem assinatura ou de outro segredo não entra', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken } = await entrar();
    const [h, p, s] = accessToken.split('.');
    const semAssinatura = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url') + '.' + p + '.';
    expect((await pedir('GET', '/people', semAssinatura)).statusCode).toBe(401);
    expect((await pedir('GET', '/people', `${h}.${p}.${s!.slice(0, -2)}AA`)).statusCode).toBe(401);
    const payload = JSON.parse(Buffer.from(p!, 'base64url').toString());
    const forjado = `${h}.${Buffer.from(JSON.stringify({ ...payload, sid: '00000000-0000-4000-8000-000000000000' })).toString('base64url')}.${s}`;
    expect((await pedir('GET', '/people', forjado)).statusCode).toBe(401);
    expect((await pedir('GET', '/people', accessToken)).statusCode).toBe(200);
  });

  it('refresh gira; refresh velho reaproveitado derruba tudo', async () => {
    const { pedir, entrar, db } = await criarApp();
    const a = await entrar();
    const b = (await pedir('POST', '/auth/refresh', undefined, { refreshToken: a.refreshToken })).json();
    expect(b.accessToken).toBeTruthy();
    expect((await pedir('GET', '/people', a.accessToken)).statusCode).toBe(401); // o antigo morreu
    expect((await pedir('GET', '/people', b.accessToken)).statusCode).toBe(200);
    // alguém tenta usar o refresh que já foi trocado
    const ladrao = await pedir('POST', '/auth/refresh', undefined, { refreshToken: a.refreshToken });
    expect(ladrao.statusCode).toBe(401);
    expect((await pedir('GET', '/people', b.accessToken)).statusCode).toBe(401); // a sessão inteira caiu
    expect((await pedir('POST', '/auth/refresh', undefined, { refreshToken: b.refreshToken })).statusCode).toBe(401);
    expect((await db.query(`select 1 from audit_log where evento = 'refresh_reuso'`)).rows.length).toBeGreaterThanOrEqual(1);
  });

  it('refresh nunca fica guardado em texto', async () => {
    const { entrar, db } = await criarApp();
    const a = await entrar();
    const r = await db.query<{ refresh_hash: string }>(`select refresh_hash from sessions`);
    expect(r.rows[0]!.refresh_hash).not.toContain(a.refreshToken);
    expect(r.rows[0]!.refresh_hash).toHaveLength(64);
  });

  it('logout e logout-all derrubam o token na hora', async () => {
    const { pedir, entrar } = await criarApp();
    const a = await entrar();
    expect((await pedir('POST', '/auth/logout', a.accessToken)).statusCode).toBe(204);
    expect((await pedir('GET', '/people', a.accessToken)).statusCode).toBe(401);
    expect((await pedir('POST', '/auth/refresh', undefined, { refreshToken: a.refreshToken })).statusCode).toBe(401);
    const x = await entrar(), y = await entrar();
    expect((await pedir('POST', '/auth/logout-all', x.accessToken)).statusCode).toBe(204);
    expect((await pedir('GET', '/people', y.accessToken)).statusCode).toBe(401);
  });

  it('limita tentativas de login (força bruta)', async () => {
    const { pedir } = await criarApp();
    const codigos: number[] = [];
    for (let i = 0; i < 14; i++) codigos.push((await pedir('POST', '/auth/google', undefined, { idToken: 'lixo-lixo-lixo' })).statusCode);
    expect(codigos).toContain(429);
  });

  it('SQL injection vira texto, não comando', async () => {
    const { pedir, entrar, db } = await criarApp();
    const { accessToken: t } = await entrar();
    expect((await pedir('GET', `/installments/${encodeURIComponent("1'; drop table people;--")}`, t)).statusCode).toBe(400);
    expect((await pedir('GET', `/months/${encodeURIComponent("2026-12'; drop table users;--")}/pote`, t)).statusCode).toBe(400);
    const ruim = "x'); drop table transactions;--";
    const r = await pedir('POST', '/transactions', t, { valor: 1000, estabelecimento: ruim, data: '2026-12-01' });
    expect(r.statusCode).toBe(201);
    expect(r.json().estabelecimento).toBe(ruim);
    expect((await db.query(`select count(*)::int as n from transactions`)).rows[0]!.n).toBe(1);
    expect((await db.query(`select to_regclass('public.people') as t`)).rows[0]!.t).toBeTruthy();
  });

  it('valores absurdos e campos errados são recusados', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: t } = await entrar();
    for (const body of [{ valor: -5, estabelecimento: 'x', data: '2026-12-01' }, { valor: 1.5, estabelecimento: 'x', data: '2026-12-01' },
      { valor: 100, estabelecimento: '', data: '2026-12-01' }, { valor: 100, estabelecimento: 'x', data: 'ontem' },
      { valor: '100; drop', estabelecimento: 'x', data: '2026-12-01' }])
      expect((await pedir('POST', '/transactions', t, body)).statusCode).toBe(400);
  });

  it('erro interno não vaza detalhes', async () => {
    const { pedir, entrar, db } = await criarApp();
    const { accessToken: t } = await entrar();
    await db.query('drop table installments cascade');
    const r = await pedir('GET', '/installments', t);
    expect(r.statusCode).toBe(500);
    expect(r.body).not.toMatch(/installments|relation|select/i);
  });

  it('cabeçalhos de segurança presentes', async () => {
    const { pedir } = await criarApp();
    const h = (await pedir('GET', '/health')).headers;
    expect(h['strict-transport-security']).toBeTruthy();
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['x-powered-by']).toBeUndefined();
  });

  it('cofre: cifra, decifra e recusa adulteração', () => {
    const c = criarCofre(Buffer.alloc(32, 7).toString('base64'));
    const x = c.cifrar('Compra aprovada R$ 50,00');
    expect(x).not.toContain('Compra');
    expect(c.decifrar(x)).toBe('Compra aprovada R$ 50,00');
    expect(c.cifrar('a')).not.toBe(c.cifrar('a'));
    expect(() => c.decifrar(x.slice(0, -3) + 'AAA')).toThrow();
    expect(() => criarCofre('curta')).toThrow();
  });
});
