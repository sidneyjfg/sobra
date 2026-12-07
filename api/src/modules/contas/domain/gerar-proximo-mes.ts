import { proximoMes } from '../../pote/domain/pote';
import { copiarFixos, type Conta, type InstanciaConta } from './copiar-fixos';
import { parcelasDoMes, parcelasFaltantes, type Parcela, type Plano, type ResumoParcela } from './parcelamento';

export interface ResultadoGerar {
  destino: string;
  contasNovas: InstanciaConta[];
  parcelasNovas: Parcela[]; // parcelas que faltavam e foram criadas
  parcelasDoMes: ResumoParcela[]; // tudo que está parcelado no mês novo, com 3/10
  jaExistia: boolean; // o mês já tinha contas: nada duplicado
}

/**
 * Botão "Gerar próximo mês". Só roda quando você clica, depois de fechar o mês atual.
 * Copia os fixos (tudo em aberto, variáveis como "falta valor") e traz as parcelas do mês novo.
 * Repetir o clique não duplica nada.
 */
export function gerarProximoMes(
  mes: string,
  contas: Conta[],
  instancias: InstanciaConta[],
  planos: Plano[],
  parcelas: Parcela[],
): ResultadoGerar {
  const destino = proximoMes(mes);
  const contasNovas = copiarFixos(destino, contas, instancias);
  const parcelasNovas = parcelasFaltantes(destino, planos, parcelas);
  return {
    destino,
    contasNovas,
    parcelasNovas,
    parcelasDoMes: parcelasDoMes(destino, planos, [...parcelas, ...parcelasNovas]),
    jaExistia: contasNovas.length === 0 && instancias.some((i) => i.competencia === destino),
  };
}
