// Modo Supabase: dados no PostgreSQL, protegidos por RLS (supabase/schema.sql).

import { AppError, TABLES, tableKey, toCamel, toSnake } from './schema.js';

function friendly(error) {
  if (!error) return null;
  if (error instanceof AppError) return error;
  const hint = error.hint || '';
  if (/^[A-Z_]+$/.test(hint)) return new AppError(hint, error.message);
  switch (error.code) {
    case '23505':
      return new AppError('CONFLICT', 'Já existe um item com esses dados.');
    case '23503':
      return new AppError('CATEGORY_IN_USE', 'Esse item está em uso por outras movimentações.');
    case '23514':
    case '22P02':
    case '22001':
      return new AppError('VALIDATION_ERROR', 'Algum valor não é válido. Confira os campos.');
    case 'PGRST301':
    case '401':
      return new AppError('UNAUTHENTICATED', 'Sua sessão expirou. Entre de novo.');
    default:
      break;
  }
  if (error.status === 429) return new AppError('RATE_LIMITED', 'Muitas tentativas. Espere um pouco e tente de novo.');
  if (/fetch|network/i.test(error.message || '')) return new AppError('NETWORK', 'Sem conexão com o servidor. Verifique sua internet.');
  return new AppError('INTERNAL_ERROR', error.message || 'Algo deu errado. Tente de novo.');
}

function authMessage(error) {
  const msg = error?.message || '';
  if (/invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(msg)) return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
  if (/already registered|already exists/i.test(msg)) return 'Já existe uma conta com esse e-mail.';
  if (/password should be at least/i.test(msg)) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (/rate limit|too many/i.test(msg)) return 'Muitas tentativas. Espere alguns minutos.';
  if (/fetch|network/i.test(msg)) return 'Sem conexão com o servidor. Verifique sua internet.';
  return msg || 'Não foi possível concluir. Tente de novo.';
}

export class SupabaseStore {
  constructor(url, key) {
    this.mode = 'supabase';
    this.client = window.supabase.createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    this.userId = null;
  }

  async getUser() {
    const { data } = await this.client.auth.getSession();
    const user = data.session?.user || null;
    this.userId = user?.id || null;
    return user ? { id: user.id, email: user.email } : null;
  }

  onAuthChange(callback) {
    this.client.auth.onAuthStateChange((event, session) => {
      this.userId = session?.user?.id || null;
      callback(event, session);
    });
  }

  async signIn(email, password) {
    const { error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw new AppError('INVALID_CREDENTIALS', authMessage(error));
    return this.getUser();
  }

  async signUp({ name, email, password, openingBalanceCents }) {
    const { data, error } = await this.client.auth.signUp({
      email,
      password,
      options: {
        data: { name, opening_balance_cents: openingBalanceCents || 0 },
        emailRedirectTo: location.origin + location.pathname,
      },
    });
    if (error) throw new AppError('SIGNUP_FAILED', authMessage(error));
    return { needsConfirmation: !data.session };
  }

  async resetPassword(email) {
    await this.client.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  }

  async changePassword(password) {
    const { error } = await this.client.auth.updateUser({ password });
    if (error) throw new AppError('VALIDATION_ERROR', authMessage(error));
  }

  async signOut() {
    await this.client.auth.signOut();
    this.userId = null;
  }

  async load() {
    const user = await this.getUser();
    if (!user) throw new AppError('UNAUTHENTICATED', 'Sua sessão expirou. Entre de novo.');
    const [profileRes, ...tableRes] = await Promise.all([
      this.client.from('profiles').select('*').maybeSingle(),
      ...TABLES.map((t) => this.client.from(t).select('*')),
    ]);
    if (profileRes.error) throw friendly(profileRes.error);
    let profile = profileRes.data;
    if (!profile) {
      const ins = await this.client.from('profiles').insert({ id: user.id }).select().single();
      if (ins.error) throw friendly(ins.error);
      profile = ins.data;
    }
    const snap = { profile: { ...toCamel(profile), email: user.email } };
    TABLES.forEach((t, i) => {
      if (tableRes[i].error) throw friendly(tableRes[i].error);
      snap[tableKey(t)] = tableRes[i].data.map(toCamel);
    });
    for (const k of ['openingBalanceCents']) snap.profile[k] = Number(snap.profile[k] || 0);
    return snap;
  }

  async insert(table, input) {
    const list = (Array.isArray(input) ? input : [input]).map((r) => toSnake({ userId: this.userId, ...r }));
    const { data, error } = await this.client.from(table).insert(list).select();
    if (error) throw friendly(error);
    const rows = data.map(toCamel);
    return Array.isArray(input) ? rows : rows[0];
  }

  async insertIgnore(table, list) {
    if (!list.length) return [];
    const rows = list.map((r) => toSnake({ userId: this.userId, ...r }));
    const { data, error } = await this.client
      .from(table)
      .upsert(rows, { onConflict: 'user_id,occurrence_key', ignoreDuplicates: true })
      .select();
    if (error) throw friendly(error);
    return (data || []).map(toCamel);
  }

  async update(table, id, patch) {
    const { data, error } = await this.client.from(table).update(toSnake(patch)).eq('id', id).select();
    if (error) throw friendly(error);
    if (!data.length) throw new AppError('NOT_FOUND', 'Item não encontrado.');
    return toCamel(data[0]);
  }

  async updateMany(table, ids, patch) {
    if (!ids.length) return [];
    const { data, error } = await this.client.from(table).update(toSnake(patch)).in('id', ids).select();
    if (error) throw friendly(error);
    return data.map(toCamel);
  }

  async remove(table, id) {
    const { error, count } = await this.client.from(table).delete({ count: 'exact' }).eq('id', id);
    if (error) throw friendly(error);
    if (count === 0) throw new AppError('NOT_FOUND', 'Item não encontrado.');
  }

  async removeMany(table, ids) {
    if (!ids.length) return;
    const { error } = await this.client.from(table).delete().in('id', ids);
    if (error) throw friendly(error);
  }

  async updateProfile(patch) {
    const { data, error } = await this.client.from('profiles').update(toSnake(patch)).eq('id', this.userId).select().single();
    if (error) throw friendly(error);
    return toCamel(data);
  }

  async rpc(name, args) {
    const { data, error } = await this.client.rpc(name, args);
    if (error) throw friendly(error);
    return data;
  }
}
