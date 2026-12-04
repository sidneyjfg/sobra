import { readFileSync } from 'node:fs';

/** Versão da API: vem do package.json (o deploy automático grava 0.1.<número do build>). */
export const VERSAO_API: string = (() => {
  try {
    const v = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
    return typeof v === 'string' ? v : 'desconhecida';
  } catch {
    return 'desconhecida';
  }
})();
