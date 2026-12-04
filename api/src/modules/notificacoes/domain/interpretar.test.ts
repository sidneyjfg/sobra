import { describe, expect, it } from 'vitest';
import { interpretarNotificacao as i } from './interpretar';

describe('interpretarNotificacao', () => {
  it('compra aprovada vira compra com valor e local', () => {
    expect(i('Compra aprovada no cartão final 1234: R$ 50,00 em MERCADO BOM PRECO.')).toEqual({ status: 'compra', valor: 5000, estabelecimento: 'MERCADO BOM PRECO' });
    expect(i('Compra aprovada R$ 1.234,56 em Loja X hoje')).toMatchObject({ status: 'compra', valor: 123456, estabelecimento: 'Loja X' });
  });
  it('pix enviado conta como compra', () => {
    expect(i('Pix enviado de R$ 25,90 para Padaria do Zé.')).toMatchObject({ status: 'compra', valor: 2590 });
  });
  it('promoção é ignorada, mesmo com valor', () => {
    expect(i('Aproveite! Cashback de R$ 20,00 na sua próxima compra. Oferta imperdível')).toEqual({ status: 'ignorada_promocao' });
    expect(i('Cupom de desconto: ganhe R$ 15,00')).toEqual({ status: 'ignorada_promocao' });
  });
  it('sem cobrança nem valor não vira compra', () => {
    expect(i('Seu extrato do mês já está disponível')).toEqual({ status: 'sem_cobranca' });
    expect(i('Compra aprovada na loja')).toEqual({ status: 'sem_cobranca' });
    expect(i('   ')).toEqual({ status: 'erro' });
  });
});
