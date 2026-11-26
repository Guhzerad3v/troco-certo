-- =============================================================================
-- TROCO CERTO — banco de dados (Supabase / PostgreSQL)
--
-- Como usar: Supabase → SQL Editor → cole este arquivo inteiro → Run.
-- Pode rodar de novo sem medo: tudo usa IF NOT EXISTS / OR REPLACE.
--
-- Regras do projeto respeitadas aqui:
--   * dinheiro sempre em CENTAVOS inteiros (colunas *_cents);
--   * cada linha pertence a um usuário (user_id) e o RLS garante que
--     ninguém lê, altera ou apaga dados de outra pessoa;
--   * categorias, metas e regras só podem ser usadas pelo próprio dono
--     (checado por trigger, não só pela interface).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tabelas
-- -----------------------------------------------------------------------------

create table if not exists public.profiles (
  id                     uuid primary key references auth.users (id) on delete cascade,
  name                   varchar(80) not null default '',
  opening_balance_cents  bigint      not null default 0,
  timezone               text        not null default 'America/Sao_Paulo',
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create table if not exists public.categories (
  id                           uuid primary key default gen_random_uuid(),
  user_id                      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name                         varchar(40) not null check (length(trim(name)) > 0),
  kind                         text not null check (kind in ('INCOME', 'EXPENSE', 'BOTH')),
  icon                         varchar(30),
  color                        varchar(7) check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  is_default                   boolean not null default false,
  default_monthly_limit_cents  integer check (default_monthly_limit_cents is null or default_monthly_limit_cents >= 0),
  archived_at                  timestamptz,
  created_at                   timestamptz not null default now(),
  updated_at                   timestamptz not null default now(),
  unique (user_id, name, kind)
);
create index if not exists categories_user_idx on public.categories (user_id);

create table if not exists public.recurring_rules (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id         uuid not null references public.categories (id) on delete restrict,
  kind                text not null default 'OTHER' check (kind in ('SUBSCRIPTION', 'TUITION', 'FIXED_BILL', 'OTHER')),
  type                text not null check (type in ('INCOME', 'EXPENSE')),
  description         varchar(120) not null check (length(trim(description)) > 0),
  amount_cents        integer not null check (amount_cents > 0 and amount_cents <= 2000000000),
  payment_method      text not null default 'OTHER' check (payment_method in ('CASH', 'PIX', 'DEBIT', 'CREDIT', 'BOLETO', 'TRANSFER', 'OTHER')),
  frequency           text not null check (frequency in ('WEEKLY', 'MONTHLY', 'YEARLY')),
  interval            integer not null default 1 check (interval between 1 and 12),
  day_of_month        integer check (day_of_month is null or day_of_month between 1 and 31),
  start_date          date not null,
  end_date            date,
  active              boolean not null default true,
  materialized_until  date,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create index if not exists recurring_rules_user_active_idx on public.recurring_rules (user_id, active);

create table if not exists public.installment_plans (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id         uuid not null references public.categories (id) on delete restrict,
  description         varchar(120) not null check (length(trim(description)) > 0),
  total_cents         integer not null check (total_cents > 0 and total_cents <= 2000000000),
  installments_count  integer not null check (installments_count between 2 and 72),
  first_due_date      date not null,
  payment_method      text not null default 'CREDIT' check (payment_method in ('CASH', 'PIX', 'DEBIT', 'CREDIT', 'BOLETO', 'TRANSFER', 'OTHER')),
  canceled_at         timestamptz,
  created_at          timestamptz not null default now(),
  check (total_cents >= installments_count)
);
create index if not exists installment_plans_user_idx on public.installment_plans (user_id);

create table if not exists public.transactions (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id          uuid not null references public.categories (id) on delete restrict,
  type                 text not null check (type in ('INCOME', 'EXPENSE')),
  description          varchar(120) not null check (length(trim(description)) > 0),
  amount_cents         integer not null check (amount_cents between 1 and 2000000000),
  date                 date not null,
  status               text not null default 'POSTED' check (status in ('POSTED', 'PENDING', 'CANCELED')),
  payment_method       text not null default 'OTHER' check (payment_method in ('CASH', 'PIX', 'DEBIT', 'CREDIT', 'BOLETO', 'TRANSFER', 'OTHER')),
  notes                varchar(500),
  is_unexpected        boolean not null default false,
  recurring_rule_id    uuid references public.recurring_rules (id) on delete set null,
  installment_plan_id  uuid references public.installment_plans (id) on delete cascade,
  installment_number   integer,
  occurrence_key       varchar(80),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (user_id, occurrence_key),
  check ((installment_plan_id is null) = (installment_number is null))
);
create index if not exists transactions_user_date_idx on public.transactions (user_id, date);
create index if not exists transactions_user_category_date_idx on public.transactions (user_id, category_id, date);
create index if not exists transactions_user_status_date_idx on public.transactions (user_id, status, date);

create table if not exists public.budgets (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month              date not null check (extract(day from month) = 1),
  total_limit_cents  integer check (total_limit_cents is null or total_limit_cents >= 0),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (user_id, month)
);

create table if not exists public.budget_items (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  budget_id    uuid not null references public.budgets (id) on delete cascade,
  category_id  uuid not null references public.categories (id) on delete restrict,
  limit_cents  integer not null check (limit_cents >= 0),
  unique (budget_id, category_id)
);
create index if not exists budget_items_user_idx on public.budget_items (user_id);

create table if not exists public.goals (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name          varchar(60) not null check (length(trim(name)) > 0),
  target_cents  integer not null check (target_cents > 0),
  deadline      date,
  color         varchar(20),
  icon          varchar(30),
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists goals_user_idx on public.goals (user_id);

create table if not exists public.goal_movements (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id       uuid not null references public.goals (id) on delete cascade,
  kind          text not null check (kind in ('DEPOSIT', 'WITHDRAW')),
  amount_cents  integer not null check (amount_cents > 0),
  date          date not null default current_date,
  note          varchar(200),
  created_at    timestamptz not null default now()
);
create index if not exists goal_movements_goal_idx on public.goal_movements (goal_id);
create index if not exists goal_movements_user_idx on public.goal_movements (user_id);

-- -----------------------------------------------------------------------------
-- RLS: cada pessoa só enxerga o que é dela
-- -----------------------------------------------------------------------------

alter table public.profiles          enable row level security;
alter table public.categories        enable row level security;
alter table public.recurring_rules   enable row level security;
alter table public.installment_plans enable row level security;
alter table public.transactions      enable row level security;
alter table public.budgets           enable row level security;
alter table public.budget_items      enable row level security;
alter table public.goals             enable row level security;
alter table public.goal_movements    enable row level security;

drop policy if exists "profiles: dono" on public.profiles;
create policy "profiles: dono" on public.profiles
  for all to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['categories', 'recurring_rules', 'installment_plans', 'transactions',
                           'budgets', 'budget_items', 'goals', 'goal_movements']
  loop
    execute format('drop policy if exists "%1$s: dono" on public.%1$I', t);
    execute format(
      'create policy "%1$s: dono" on public.%1$I for all to authenticated
         using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

revoke all on all tables in schema public from anon;

-- -----------------------------------------------------------------------------
-- Integridade entre tabelas (um usuário não usa a categoria/meta de outro)
-- -----------------------------------------------------------------------------

create or replace function public.tg_touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'categories', 'recurring_rules', 'transactions', 'budgets', 'goals']
  loop
    execute format('drop trigger if exists touch_updated_at on public.%I', t);
    execute format('create trigger touch_updated_at before update on public.%I
                    for each row execute function public.tg_touch_updated_at()', t);
  end loop;
end $$;

-- Categoria precisa ser do mesmo usuário e compatível com o tipo
-- (receita aceita INCOME/BOTH; despesa aceita EXPENSE/BOTH).
create or replace function public.tg_check_category() returns trigger
language plpgsql as $$
declare
  c_user uuid;
  c_kind text;
  row_type text;
begin
  select user_id, kind into c_user, c_kind from public.categories where id = new.category_id;
  if c_user is null or c_user <> new.user_id then
    raise exception 'Categoria não encontrada' using errcode = 'P0002', hint = 'NOT_FOUND';
  end if;
  -- new.type só existe em algumas tabelas; por isso fica dentro do IF
  if tg_table_name in ('transactions', 'recurring_rules') then
    row_type := new.type;
  elsif tg_table_name = 'installment_plans' then
    row_type := 'EXPENSE';
  end if;
  if row_type is not null and not (c_kind = 'BOTH' or c_kind = row_type) then
    raise exception 'Essa categoria não serve para esse tipo de movimentação'
      using errcode = 'P0001', hint = 'CATEGORY_KIND_MISMATCH';
  end if;
  return new;
end $$;

drop trigger if exists check_category on public.transactions;
create trigger check_category before insert or update of category_id, type, user_id on public.transactions
  for each row execute function public.tg_check_category();
drop trigger if exists check_category on public.recurring_rules;
create trigger check_category before insert or update of category_id, type, user_id on public.recurring_rules
  for each row execute function public.tg_check_category();
drop trigger if exists check_category on public.installment_plans;
create trigger check_category before insert or update of category_id, user_id on public.installment_plans
  for each row execute function public.tg_check_category();
drop trigger if exists check_category on public.budget_items;
create trigger check_category before insert or update of category_id, user_id on public.budget_items
  for each row execute function public.tg_check_category();

-- Itens de orçamento e movimentos de meta só apontam para o próprio usuário.
create or replace function public.tg_check_budget_owner() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from public.budgets where id = new.budget_id and user_id = new.user_id) then
    raise exception 'Orçamento não encontrado' using errcode = 'P0002', hint = 'NOT_FOUND';
  end if;
  return new;
end $$;

drop trigger if exists check_budget_owner on public.budget_items;
create trigger check_budget_owner before insert or update on public.budget_items
  for each row execute function public.tg_check_budget_owner();

-- Resgate não pode passar do que está guardado na meta.
create or replace function public.tg_check_goal_movement() returns trigger
language plpgsql as $$
declare
  g_user uuid;
  saved bigint;
begin
  select user_id into g_user from public.goals where id = new.goal_id for update;
  if g_user is null or g_user <> new.user_id then
    raise exception 'Meta não encontrada' using errcode = 'P0002', hint = 'NOT_FOUND';
  end if;
  if new.kind = 'WITHDRAW' then
    select coalesce(sum(case when kind = 'DEPOSIT' then amount_cents else -amount_cents end), 0)
      into saved from public.goal_movements where goal_id = new.goal_id;
    if new.amount_cents > saved then
      raise exception 'O resgate é maior que o valor guardado na meta'
        using errcode = 'P0001', hint = 'INSUFFICIENT_GOAL_BALANCE';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists check_goal_movement on public.goal_movements;
create trigger check_goal_movement before insert on public.goal_movements
  for each row execute function public.tg_check_goal_movement();

-- -----------------------------------------------------------------------------
-- Cadastro: cria perfil + categorias padrão para cada usuário novo
-- -----------------------------------------------------------------------------

create or replace function public.create_default_categories(p_user uuid) returns void
language sql security definer set search_path = public as $$
  insert into public.categories (user_id, name, kind, icon, is_default) values
    (p_user, 'Alimentação',            'EXPENSE', 'food',      true),
    (p_user, 'Transporte',             'EXPENSE', 'car',       true),
    (p_user, 'Esporte',                'EXPENSE', 'ball',      true),
    (p_user, 'Entretenimento e lazer', 'EXPENSE', 'ticket',    true),
    (p_user, 'Contas',                 'EXPENSE', 'receipt',   true),
    (p_user, 'Saúde',                  'EXPENSE', 'heart',     true),
    (p_user, 'Educação',               'EXPENSE', 'book',      true),
    (p_user, 'Moradia',                'EXPENSE', 'home',      true),
    (p_user, 'Outros',                 'EXPENSE', 'grid',      true),
    (p_user, 'Salário',                'INCOME',  'briefcase', true),
    (p_user, 'Freelance',              'INCOME',  'laptop',    true),
    (p_user, 'Outros',                 'INCOME',  'grid',      true),
    (p_user, 'Economia',               'BOTH',    'coins',     true)
  on conflict (user_id, name, kind) do nothing;
$$;
revoke all on function public.create_default_categories(uuid) from public, anon, authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  opening bigint := 0;
begin
  begin
    opening := coalesce((new.raw_user_meta_data ->> 'opening_balance_cents')::bigint, 0);
  exception when others then
    opening := 0;
  end;
  insert into public.profiles (id, name, opening_balance_cents)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'name', ''), 80), opening)
  on conflict (id) do nothing;
  perform public.create_default_categories(new.id);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- RPCs usadas pelo front
-- -----------------------------------------------------------------------------

-- Compra parcelada: cria o plano e todas as parcelas numa transação só.
-- O resto da divisão em centavos vai para as primeiras parcelas.
create or replace function public.create_installment_plan(
  p_category_id     uuid,
  p_description     text,
  p_total_cents     integer,
  p_count           integer,
  p_first_due_date  date,
  p_payment_method  text default 'CREDIT',
  p_first_status    text default 'PENDING',
  p_is_unexpected   boolean default false,
  p_notes           text default null
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_plan  uuid;
  v_base  integer;
  v_rest  integer;
  i       integer;
begin
  if auth.uid() is null then
    raise exception 'Sessão expirada' using errcode = '28000', hint = 'UNAUTHENTICATED';
  end if;
  if p_count < 2 or p_count > 72 then
    raise exception 'Parcelas devem ser de 2 a 72' using errcode = 'P0001', hint = 'VALIDATION_ERROR';
  end if;

  insert into public.installment_plans (user_id, category_id, description, total_cents, installments_count, first_due_date, payment_method)
  values (auth.uid(), p_category_id, trim(p_description), p_total_cents, p_count, p_first_due_date, p_payment_method)
  returning id into v_plan;

  v_base := p_total_cents / p_count;
  v_rest := p_total_cents % p_count;

  for i in 1 .. p_count loop
    insert into public.transactions (
      user_id, category_id, type, description, amount_cents, date, status, payment_method,
      notes, is_unexpected, installment_plan_id, installment_number, occurrence_key
    ) values (
      auth.uid(), p_category_id, 'EXPENSE',
      left(trim(p_description), 110) || ' (' || i || '/' || p_count || ')',
      v_base + case when i <= v_rest then 1 else 0 end,
      (p_first_due_date + make_interval(months => i - 1))::date,
      case when i = 1 then p_first_status else 'PENDING' end,
      p_payment_method, p_notes, p_is_unexpected and i = 1, v_plan, i,
      'inst:' || v_plan || ':' || i
    );
  end loop;

  return v_plan;
end $$;
grant execute on function public.create_installment_plan(uuid, text, integer, integer, date, text, text, boolean, text) to authenticated;

-- LGPD: apaga a conta e, em cascata, todos os dados da pessoa.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then
    raise exception 'Sessão expirada' using errcode = '28000', hint = 'UNAUTHENTICATED';
  end if;
  delete from public.transactions where user_id = auth.uid();
  delete from public.budget_items where user_id = auth.uid();
  delete from public.recurring_rules where user_id = auth.uid();
  delete from public.installment_plans where user_id = auth.uid();
  delete from public.categories where user_id = auth.uid();
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
