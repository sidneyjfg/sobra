import { describe, expect, it } from 'vitest';
import { criarParcelas, jurosDoPlano, montarPlano } from './parcelamento';

describe('juros do parcelamento', () => {
  it('10x de 20 numa compra de 100 = 100 de juros (100%)', () => {
    const p = montarPlano({ id: 'a', descricao: 'x', valorAvista: 10000, nParcelas: 10, valorParcela: 2000 });
    expect(p.valorTotal).toBe(20000);
    expect(jurosDoPlano(p)).toMatchObject({ juros: 10000, percentual: 100, temJuros: true });
    const ps = criarParcelas(p, '2026-12');
    expect(ps.every((x) => x.valor === 2000)).toBe(true);
    expect(ps.reduce((s, x) => s + x.valor, 0)).toBe(p.valorTotal);
  });
  it('geladeira: 2.600 à vista, 10x 340 = 800 de juros (+30,8%)', () => {
    const p = montarPlano({ id: 'g', descricao: 'Geladeira', valorAvista: 260000, nParcelas: 10, valorParcela: 34000 });
    expect(jurosDoPlano(p)).toMatchObject({ totalPago: 340000, juros: 80000, percentual: 30.8 });
  });
  it('sem à vista informado ou parcelado sem juros → juros 0', () => {
    expect(jurosDoPlano({ valorTotal: 30000 }).temJuros).toBe(false);
    const p = montarPlano({ id: 's', descricao: 's', valorAvista: 30000, nParcelas: 3, valorParcela: 10000 });
    expect(jurosDoPlano(p).juros).toBe(0);
  });
});
