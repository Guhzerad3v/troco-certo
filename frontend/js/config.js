// Configuração do Supabase.
// A "anon key" é pública por natureza (vai para o navegador); quem protege os dados é o RLS
// definido em supabase/schema.sql. Nunca coloque aqui a service_role key.
//
// Com os dois campos vazios, o app funciona em "modo local": os dados ficam só neste navegador.

export const SUPABASE_URL = 'https://xpadrbyvayrjkbwummtv.supabase.co';
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhwYWRyYnl2YXlyamtid3VtbXR2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2OTk4MjksImV4cCI6MjExMTI3NTgyOX0.uEXBQZH9_QmUbFWVF24zEOme3EKfN3pG6ITXtJfzrCA';
