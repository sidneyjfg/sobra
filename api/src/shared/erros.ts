export class ErroApp extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const naoEncontrado = (o = 'Registro') => new ErroApp(404, `${o} não encontrado`);
