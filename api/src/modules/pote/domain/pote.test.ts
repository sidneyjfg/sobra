import { describe, expect, it } from 'vitest';
import { calcularPote, nivelLimite, proximoMes, type EntradaPote, type Transacao } from './pote';

const R = (reais: number) => Math.round(reais * 100);
const base: EntradaPote = {
  competencia: '2026-12',
  entradas: [
    { pessoa: 'eu', valor: R(7400) },
    { pessoa: 'ela', valor: R(6200) },
    { pessoa: 'eu', valor: R(1200) },
  ],
  contas: [{ valor: R(6200) }],
  transacoes: [],
  metasEu: 0,
  deficitAnterior: 0,
  divisao: 'meio',
};
const tx = (p: Partial<Transacao> & Pick<Transacao, 'valor'>): Transacao => ({
  dono: 'casa', status: 'confirmada', data: '2026-12-10', competencia: '2026-12', ...p,
});

describe('exemplo 1: Início com comprometido', () => {
  const s = calcularPote({
    ...base,
    deficitAnterior: R(640),
    metasEu: R(800),
    transacoes: [
      tx({ valor: R(1240), dono: 'ela' }),
      tx({ valor: R(87.4), status: 'a_classificar' }),
      tx({ valor: R(14.5), status: 'a_classificar' }),
      tx({ valor: R(120), status: 'a_classificar' }),
    ],
  });
  it('sobra, comprometido e livre', () => {
    expect(s.sobra).toBe(R(8600));
    expect(s.comprometido.total).toBe(R(640));
    expect(s.livreReal).toBe(R(7960));
    expect(s.estado).toBe('normal');
  });
  it('saldos de cada um', () => {
    expect(s.saldos).toEqual({ eu: R(3980), ela: R(3980) });
    expect(s.saldosPessoais).toEqual({ eu: R(3180), ela: R(2740) });
  });
  it('separa o real do "se as pendentes estiverem certas"', () => {
    expect(s.pendentesTotal).toBe(R(221.9));
    expect(s.livreSePendentesCorretos).toBe(R(7738.1));
  });
});

describe('exemplo 2: sem comprometido', () => {
  it('divide 8.600 em 4.300 e 4.300', () => {
    const s = calcularPote(base);
    expect(s.livreReal).toBe(R(8600));
    expect(s.saldos).toEqual({ eu: R(4300), ela: R(4300) });
  });
});

describe('exemplo 3: mês novo sem entradas', () => {
  it('fica vazio e não gera déficit', () => {
    const s = calcularPote({ ...base, entradas: [], competencia: '2027-01' });
    expect(s.estado).toBe('vazio');
    expect(s.livreReal).toBe(0);
    expect(s.deficitParaProximo).toBe(0);
  });
});

describe('exemplo 4: no vermelho', () => {
  const s = calcularPote({ ...base, transacoes: [tx({ valor: R(9840) })] });
  it('mostra quanto falta e zera os saldos', () => {
    expect(s.estado).toBe('no_vermelho');
    expect(s.falta).toBe(R(1240));
    expect(s.saldos).toEqual({ eu: 0, ela: 0 });
  });
  it('o que faltou vira comprometido do mês seguinte', () => {
    expect(s.deficitParaProximo).toBe(R(1240));
    expect(s.comprometidoProximo).toBe(R(1240));
  });
});

describe('exemplo 5: cartão que vence no mês seguinte', () => {
  const compra = tx({ valor: R(600), data: '2026-12-05', competencia: '2027-01' });
  it('não pesa em dezembro, mas aparece como comprometido de janeiro', () => {
    const dez = calcularPote({ ...base, transacoes: [compra] });
    expect(dez.livreReal).toBe(R(8600));
    expect(dez.comprometidoProximo).toBe(R(600));
    const jan = calcularPote({ ...base, competencia: '2027-01', transacoes: [compra] });
    expect(jan.comprometido.cartoes).toBe(R(600));
    expect(jan.livreReal).toBe(R(8000));
  });
});

describe('exemplo 6: divisão proporcional', () => {
  it('divide pelo peso das entradas e não perde centavo', () => {
    const s = calcularPote({ ...base, divisao: 'proporcional', deficitAnterior: R(640) });
    expect(s.saldos.eu + s.saldos.ela).toBe(s.livreReal);
    expect(s.saldos.eu).toBeGreaterThan(s.saldos.ela);
  });
});

describe('arredondamento', () => {
  it('centavo ímpar fica com "eu"', () => {
    const s = calcularPote({ ...base, contas: [{ valor: R(6200) + 1 }] });
    expect(s.livreReal).toBe(R(8600) - 1);
    expect(s.saldos.eu - s.saldos.ela).toBe(1);
  });
});

describe('contas com valor estimado', () => {
  it('avisa que o Livre usa valor padrão', () => {
    const s = calcularPote({ ...base, contas: [{ valor: R(6200), estimada: true }] });
    expect(s.contasEstimadas).toBe(true);
  });
});

describe('limite por categoria', () => {
  it('avisa em 80% e em 100%', () => {
    expect(nivelLimite(R(1439), R(1800))).toBe('ok');
    expect(nivelLimite(R(1440), R(1800))).toBe('aviso_80');
    expect(nivelLimite(R(1800), R(1800))).toBe('estourou_100');
    expect(nivelLimite(R(5000), null)).toBe('ok');
  });
});

describe('virada de ano', () => {
  it('dezembro vai pra janeiro do ano seguinte', () => {
    expect(proximoMes('2026-12')).toBe('2027-01');
    expect(proximoMes('2026-03')).toBe('2026-04');
  });
});
