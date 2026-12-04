import { describe, expect, it } from 'vitest';
import { gerarProximoMes } from './gerar-proximo-mes';
import { criarParcelas, parcelasDoMes, parcelasFaltantes, somarMeses, type Plano } from './parcelamento';
import type { Conta, InstanciaConta } from './copiar-fixos';

const contas: Conta[] = [
  { id: 'casa', nome: 'Casa', tipo: 'fixa', variavel: false, valorPadrao: 0, inicio: '2026-05', fim: null },
  { id: 'luz', nome: 'Luz', tipo: 'fixa', variavel: true, valorPadrao: 20000, inicio: '2026-05', fim: null },
];
const dez: InstanciaConta[] = [
  { contaId: 'casa', competencia: '2026-12', valor: 205500, estimada: false, status: 'paga' },
  { contaId: 'luz', competencia: '2026-12', valor: 20983, estimada: false, status: 'paga' },
];
const celular: Plano = { id: 'cel', descricao: 'Celular', valorTotal: 100000, nParcelas: 3 };

describe('parcelamento', () => {
  it('divide sem perder centavo: sobra vai pras primeiras parcelas', () => {
    const ps = criarParcelas(celular, '2026-11');
    expect(ps.map((p) => p.valor)).toEqual([33334, 33333, 33333]);
    expect(ps.reduce((a, p) => a + p.valor, 0)).toBe(100000);
  });
  it('cada parcela cai num mês, virando o ano', () => {
    expect(criarParcelas(celular, '2026-11').map((p) => p.competencia)).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(somarMeses('2026-12', 14)).toBe('2028-02');
  });
  it('mostra "2/3", quantas faltam e a última', () => {
    const ps = criarParcelas(celular, '2026-11');
    expect(parcelasDoMes('2026-12', [celular], ps)[0]).toMatchObject({ rotulo: '2/3', restantes: 1, ultima: false });
    expect(parcelasDoMes('2027-01', [celular], ps)[0]).toMatchObject({ rotulo: '3/3', restantes: 0, ultima: true });
  });
  it('plano apagado não aparece', () => {
    const ps = criarParcelas(celular, '2026-12');
    expect(parcelasDoMes('2026-12', [{ ...celular, apagado: true }], ps)).toEqual([]);
  });
  it('recria a parcela que faltava, só se o plano não acabou', () => {
    const ps = criarParcelas(celular, '2026-11').filter((p) => p.numero !== 2);
    expect(parcelasFaltantes('2026-12', [celular], ps)).toEqual([]); // buraco no meio: não adivinha
    const so1 = criarParcelas(celular, '2026-11').filter((p) => p.numero === 1);
    expect(parcelasFaltantes('2026-12', [celular], so1)[0]).toMatchObject({ numero: 2, valor: 33334 });
    const fim = criarParcelas(celular, '2026-10');
    expect(parcelasFaltantes('2027-01', [celular], fim)).toEqual([]);
  });
});

describe('botão "Gerar próximo mês"', () => {
  const parcelas = criarParcelas(celular, '2026-11');
  const r = gerarProximoMes('2026-12', contas, dez, [celular], parcelas);
  it('cria o mês seguinte com os fixos em aberto e a luz como "falta valor"', () => {
    expect(r.destino).toBe('2027-01');
    expect(r.contasNovas.find((c) => c.contaId === 'casa')).toMatchObject({ status: 'aberta', valor: 205500 });
    expect(r.contasNovas.find((c) => c.contaId === 'luz')).toMatchObject({ status: 'falta_valor', estimada: true });
  });
  it('traz as parcelas do mês novo, com a posição de cada uma', () => {
    expect(r.parcelasDoMes).toHaveLength(1);
    expect(r.parcelasDoMes[0]).toMatchObject({ descricao: 'Celular', rotulo: '3/3', ultima: true });
  });
  it('clicar de novo não duplica', () => {
    const de = [...dez, ...r.contasNovas];
    const r2 = gerarProximoMes('2026-12', contas, de, [celular], parcelas);
    expect(r2.contasNovas).toEqual([]);
    expect(r2.jaExistia).toBe(true);
  });
});
