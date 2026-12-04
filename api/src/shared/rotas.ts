import type { FastifyInstance } from 'fastify';
import type { Db } from './db';
import { idParams } from './schemas';
import { naoEncontrado } from './erros';

/** DELETE /<caminho>/:id com exclusão lógica. `tabela` vem do código, nunca do usuário. */
export function rotaApagar(app: FastifyInstance, db: Db, caminho: string, tabela: string, nome: string) {
  app.delete(`${caminho}/:id`, async (req, rep) => {
    const { id } = idParams.parse(req.params);
    const r = await db.query(`update ${tabela} set deleted_at = now() where id = $1 and deleted_at is null returning id`, [id]);
    if (!r.rows.length) throw naoEncontrado(nome);
    return rep.code(204).send();
  });
}
