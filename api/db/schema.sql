-- Sobra: esquema do banco (PostgreSQL 14+)
-- Convenções: valores em centavos (BIGINT), competência "AAAA-MM" (CHAR(7)),
-- ids UUID, created_at/updated_at em tudo, exclusão lógica (deleted_at).

BEGIN;

-- ---------- tipos de apoio
CREATE DOMAIN competencia AS CHAR(7)
  CHECK (VALUE ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
CREATE DOMAIN centavos AS BIGINT;

CREATE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

-- ---------- acesso (login com Google)
CREATE TABLE users (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email       TEXT NOT NULL UNIQUE,
  google_sub  TEXT NOT NULL UNIQUE,
  nome        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE devices (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id),
  fcm_token   TEXT NOT NULL UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);

CREATE TABLE settings (
  id           SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),  -- uma linha só
  divisao      TEXT NOT NULL DEFAULT 'meio' CHECK (divisao IN ('meio','proporcional')),
  tema         TEXT NOT NULL DEFAULT 'sistema' CHECK (tema IN ('claro','escuro','sistema')),
  hora_padrao  TIME NOT NULL DEFAULT '08:00',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- pessoas e entradas
CREATE TABLE people (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        TEXT NOT NULL,
  tipo        TEXT NOT NULL CHECK (tipo IN ('eu','ela','terceiro')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);
-- só um "eu" e uma "ela" ativos
CREATE UNIQUE INDEX people_eu_ela_unico ON people (tipo)
  WHERE tipo IN ('eu','ela') AND deleted_at IS NULL;

CREATE TABLE incomes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id    UUID NOT NULL REFERENCES people(id),
  tipo         TEXT NOT NULL CHECK (tipo IN ('salario','extra','freela','13o','outro')),
  valor        centavos NOT NULL CHECK (valor > 0),
  competencia  competencia NOT NULL,
  recebido_em  DATE NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at   TIMESTAMPTZ
);
CREATE INDEX incomes_competencia ON incomes (competencia) WHERE deleted_at IS NULL;

-- ---------- vales (fora do Pote)
CREATE TABLE vouchers (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        TEXT NOT NULL,
  saldo       centavos NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);

CREATE TABLE voucher_moves (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_id  UUID NOT NULL REFERENCES vouchers(id),
  tipo        TEXT NOT NULL CHECK (tipo IN ('caiu','usei')),
  valor       centavos NOT NULL CHECK (valor > 0),
  onde        TEXT,
  data        DATE NOT NULL,
  client_id   UUID UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);
CREATE INDEX voucher_moves_voucher ON voucher_moves (voucher_id, data DESC);

-- ---------- avisos de recebimento
CREATE TABLE schedules (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alvo                TEXT NOT NULL CHECK (alvo IN ('income','voucher')),
  ref_id              UUID,                       -- pessoa/tipo de entrada ou vale
  rotulo              TEXT NOT NULL,              -- "Salário", "13º", "Caju", "Alelo"
  dia_do_mes          SMALLINT NOT NULL CHECK (dia_do_mes BETWEEN 1 AND 31),
  hora_aviso          TIME NOT NULL DEFAULT '08:00',
  repetir_ate_informar BOOLEAN NOT NULL DEFAULT TRUE,
  ativo               BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at          TIMESTAMPTZ
);

-- um aviso por agenda e mês; some quando o valor é informado
CREATE TABLE schedule_occurrences (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id  UUID NOT NULL REFERENCES schedules(id),
  competencia  competencia NOT NULL,
  informado_em TIMESTAMPTZ,
  ultimo_aviso TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (schedule_id, competencia)
);
CREATE INDEX occurrences_pendentes ON schedule_occurrences (competencia)
  WHERE informado_em IS NULL;

-- ---------- categorias e limites
CREATE TABLE categories (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome           TEXT NOT NULL,
  limite_mensal  centavos CHECK (limite_mensal IS NULL OR limite_mensal > 0),
  alerta_80      BOOLEAN NOT NULL DEFAULT TRUE,
  alerta_100     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at     TIMESTAMPTZ
);
CREATE UNIQUE INDEX categories_nome ON categories (lower(nome)) WHERE deleted_at IS NULL;

-- ---------- contas e instâncias do mês
CREATE TABLE bills (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome          TEXT NOT NULL,
  valor_padrao  centavos NOT NULL CHECK (valor_padrao >= 0),
  tipo          TEXT NOT NULL CHECK (tipo IN ('fixa','divida','temporaria')),
  variavel      BOOLEAN NOT NULL DEFAULT FALSE,   -- ex.: luz: "falta valor" até informar
  dia_venc      SMALLINT NOT NULL CHECK (dia_venc BETWEEN 1 AND 31),
  dono          TEXT NOT NULL DEFAULT 'casa' CHECK (dono IN ('casa','eu','ela')),
  inicio        competencia NOT NULL,
  fim           competencia,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at    TIMESTAMPTZ,
  CHECK (fim IS NULL OR fim >= inicio)
);

CREATE TABLE bill_instances (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id      UUID NOT NULL REFERENCES bills(id),
  competencia  competencia NOT NULL,
  valor        centavos NOT NULL CHECK (valor >= 0),
  estimada     BOOLEAN NOT NULL DEFAULT FALSE,    -- usa valor padrão até informar
  status       TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','paga','falta_valor')),
  pago_em      DATE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (bill_id, competencia)
);
CREATE INDEX bill_instances_competencia ON bill_instances (competencia);

-- ---------- parcelamentos
CREATE TABLE installment_plans (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  descricao    TEXT NOT NULL,
  valor_avista centavos NOT NULL CHECK (valor_avista > 0),   -- preço da compra à vista
  valor_total  centavos NOT NULL CHECK (valor_total > 0),    -- total pago = soma das parcelas
  juros        centavos GENERATED ALWAYS AS (GREATEST(valor_total - valor_avista, 0)) STORED,
  n_parcelas   SMALLINT NOT NULL CHECK (n_parcelas BETWEEN 2 AND 120),
  dono         TEXT NOT NULL DEFAULT 'casa' CHECK (dono IN ('casa','eu','ela')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at   TIMESTAMPTZ
);

CREATE TABLE installments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id      UUID NOT NULL REFERENCES installment_plans(id),
  numero       SMALLINT NOT NULL CHECK (numero >= 1),
  competencia  competencia NOT NULL,
  valor        centavos NOT NULL CHECK (valor > 0),
  status       TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','paga')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (plan_id, numero)
);
CREATE INDEX installments_competencia ON installments (competencia);

-- ---------- compras / gastos
-- ---------- cartões (nossos e dos pais): limite e quanto cada um pesa
CREATE TABLE cards (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        TEXT NOT NULL,
  titular     TEXT NOT NULL DEFAULT 'eu' CHECK (titular IN ('eu','ela','outro')),
  quem        TEXT,                                           -- titular "outro": de quem é (ex.: Mãe dela)
  limite      centavos CHECK (limite IS NULL OR limite > 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);
CREATE UNIQUE INDEX cards_nome ON cards (lower(nome)) WHERE deleted_at IS NULL;

CREATE TABLE transactions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  valor            centavos NOT NULL CHECK (valor > 0),
  estabelecimento  TEXT NOT NULL,
  category_id      UUID REFERENCES categories(id),
  card_id          UUID REFERENCES cards(id),
  dono             TEXT NOT NULL DEFAULT 'casa' CHECK (dono IN ('casa','eu','ela')),
  data             DATE NOT NULL,                  -- dia da compra
  vencimento       DATE,                           -- cartão: dia em que cai a fatura
  competencia      competencia NOT NULL,           -- mês em que pesa no Pote
  origem           TEXT NOT NULL CHECK (origem IN ('manual','notificacao','planilha')),
  status           TEXT NOT NULL DEFAULT 'confirmada' CHECK (status IN ('confirmada','a_classificar')),
  dedup_hash       TEXT NOT NULL,                  -- valor + local + minuto, acusa duplicada
  client_id        UUID UNIQUE,                    -- gerado no app, sync sem duplicar
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at       TIMESTAMPTZ,
  CHECK (vencimento IS NULL OR vencimento >= data)
);
CREATE INDEX transactions_competencia ON transactions (competencia, status) WHERE deleted_at IS NULL;
CREATE INDEX transactions_data ON transactions (data DESC) WHERE deleted_at IS NULL;
CREATE INDEX transactions_categoria ON transactions (category_id, competencia) WHERE deleted_at IS NULL;
CREATE INDEX transactions_dedup ON transactions (dedup_hash);

-- ---------- notificações do banco lidas pelo app
CREATE TABLE notification_captures (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app              TEXT NOT NULL,
  texto_bruto      TEXT NOT NULL,
  valor            centavos,
  estabelecimento  TEXT,
  recebido_em      TIMESTAMPTZ NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('compra','ignorada_promocao','sem_cobranca','erro')),
  transaction_id   UUID REFERENCES transactions(id),
  client_id        UUID UNIQUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX captures_recebido ON notification_captures (recebido_em DESC);

-- ---------- dívidas por pessoa
CREATE TABLE debts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id   UUID NOT NULL REFERENCES people(id),
  forma       TEXT NOT NULL CHECK (forma IN ('cartao','pix')),
  total       centavos NOT NULL CHECK (total > 0),
  saldo       centavos NOT NULL CHECK (saldo >= 0),
  descricao   TEXT,
  parcelas    SMALLINT CHECK (parcelas IS NULL OR parcelas >= 1),
  dono        TEXT NOT NULL DEFAULT 'eu' CHECK (dono IN ('eu','ela')),  -- quem paga
  origem      competencia,                                               -- de qual mês é a dívida
  vence       competencia,                                               -- mês em que ela cai
  card_id     UUID REFERENCES cards(id),                                 -- cartão em que a dívida está
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ,
  CHECK (saldo <= total)
);

CREATE TABLE debt_payments (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  debt_id    UUID NOT NULL REFERENCES debts(id),
  valor      centavos NOT NULL CHECK (valor > 0),
  data       DATE NOT NULL,
  client_id  UUID UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

-- ---------- metas (saem só do saldo de "eu")
CREATE TABLE goals (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        TEXT NOT NULL,
  alvo        centavos NOT NULL CHECK (alvo > 0),
  guardado    centavos NOT NULL DEFAULT 0 CHECK (guardado >= 0),
  prazo       competencia,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);

CREATE TABLE goal_deposits (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id      UUID NOT NULL REFERENCES goals(id),
  valor        centavos NOT NULL CHECK (valor > 0),
  data         DATE NOT NULL,
  competencia  competencia NOT NULL,
  client_id    UUID UNIQUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at   TIMESTAMPTZ
);
CREATE INDEX goal_deposits_competencia ON goal_deposits (competencia) WHERE deleted_at IS NULL;

-- ---------- fechamento do mês (leva o déficit adiante)
CREATE TABLE month_closings (
  competencia     competencia PRIMARY KEY,
  saldo_final     centavos NOT NULL,
  deficit_levado  centavos NOT NULL DEFAULT 0 CHECK (deficit_levado >= 0),
  fechado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- importação da planilha
CREATE TABLE import_jobs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  arquivo     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'previa' CHECK (status IN ('previa','confirmada','erro')),
  linhas      INTEGER NOT NULL DEFAULT 0,
  erros       JSONB NOT NULL DEFAULT '[]',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- ---------- sessões (access token curto + refresh que gira) e auditoria
CREATE TABLE sessions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id     UUID NOT NULL,                       -- todos os refresh da mesma entrada
  user_id       UUID NOT NULL REFERENCES users(id),
  refresh_hash  TEXT NOT NULL UNIQUE,                -- SHA-256 do refresh; o valor real nunca é guardado
  expires_at    TIMESTAMPTZ NOT NULL,
  rotated_at    TIMESTAMPTZ,                         -- já trocado por um novo
  revoked_at    TIMESTAMPTZ,                         -- logout ou roubo detectado
  ip            TEXT,
  user_agent    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX sessions_family ON sessions (family_id);
CREATE INDEX sessions_user ON sessions (user_id) WHERE revoked_at IS NULL;

CREATE TABLE audit_log (
  id          BIGSERIAL PRIMARY KEY,
  user_id     UUID,
  evento      TEXT NOT NULL,                         -- login, login_negado, refresh_reuso, logout, apagou...
  ip          TEXT,
  detalhe     JSONB NOT NULL DEFAULT '{}',
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_evento ON audit_log (evento, criado_em DESC);

-- ---------- updated_at automático em todas as tabelas que têm a coluna
DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN SELECT table_name FROM information_schema.columns
           WHERE table_schema = 'public' AND column_name = 'updated_at'
  LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
                   t || '_updated_at', t);
  END LOOP;
END $$;

-- ---------- dados iniciais
INSERT INTO settings DEFAULT VALUES;

COMMIT;
