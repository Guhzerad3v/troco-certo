// Configuração do Supabase.
// A "anon key" é pública por natureza (vai para o navegador); quem protege os dados é o RLS
// definido em supabase/schema.sql. Nunca coloque aqui a service_role key.
//
// Com os dois campos vazios, o app funciona em "modo local": os dados ficam só neste navegador.

export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';
