import { describe, expect, it } from 'vitest';
import { copiarFixos, mesAnterior, type Conta, type InstanciaConta } from './copiar-fixos';

const conta = (p: Partial<Conta> & Pick<Conta, 'id' | 'nome'>): Conta => ({
  tipo: 'fixa', variavel: false, valorPadrao: 0, inicio: '2026-05', fim: null, ...p,
});
const inst = (contaId: string, competencia: string, valor: number, extra: Partial<InstanciaConta> = {}): InstanciaConta => ({
  contaId, competencia, valor, estimada: false, status: 'paga', ...extra,
});

const contas = [
  conta({ id: 'casa', nome: 'Casa' }),
  conta({ id: 'luz', nome: 'Luz', variavel: true, valorPadrao: 20000 }),
  conta({ id: 'viagem', nome: 'Viagem', tipo: 'temporaria', fim: '2026-12' }),
  conta({ id: 'velha', nome: 'Velha', apagada: true }),
  conta({ id: 'nova', nome: 'Nova', inicio: '2027-03' }),
];
const dez = [inst('casa', '2026-12', 205500), inst('luz', '2026-12', 20983), inst('viagem', '2026-12', 29966), inst('velha', '2026-12', 100), inst('nova', '2026-12', 100)];

describe('copiar fixos para o próximo mês', () => {
  const novas = copiarFixos('2027-01', contas, dez);
  it('copia só o que ainda vale (não apagada, dentro do período)', () => {
    expect(novas.map((n) => n.contaId).sort()).toEqual(['casa', 'luz']);
  });
  it('conta fixa nasce aberta com o mesmo valor, pronta pra editar', () => {
    expect(novas.find((n) => n.contaId === 'casa')).toMatchObject({ valor: 205500, status: 'aberta', estimada: false });
  });
  it('conta variável nasce "falta valor" com estimativa', () => {
    expect(novas.find((n) => n.contaId === 'luz')).toMatchObject({ valor: 20983, status: 'falta_valor', estimada: true });
  });
  it('rodar de novo não duplica', () => {
    const jan = novas.map((n) => ({ ...n }));
    expect(copiarFixos('2027-01', contas, [...dez, ...jan])).toEqual([]);
  });
  it('vira o ano', () => {
    expect(mesAnterior('2027-01')).toBe('2026-12');
    expect(mesAnterior('2026-05')).toBe('2026-04');
  });
});
