# Troco Certo

Controle financeiro pessoal simples: quanto você pode gastar hoje, para onde foi o dinheiro e quanto já guardou.

Produção: https://trococerto.vercel.app/

## O que tem

| Tela | O que faz |
|------|-----------|
| **Carteira** | "Livre pra gastar" (com valor por dia e a conta explicada), pilha de cartões (saldo, orçamento, metas), gráfico de ritmo de gastos, rosca por categoria, próximos vencimentos e últimas movimentações |
| **Extrato** | Busca, filtros (tipo, situação, categoria, pagamento, imprevistos), gráfico dia a dia, lista agrupada por dia com saldo, exportação CSV |
| **Nova movimentação** | Receita ou despesa, categoria, data, situação (paga / a pagar), forma de pagamento, imprevisto, **repetir** (vira recorrência) e **parcelar** |
| **Orçamento** | Limite do mês e por categoria, status OK / Atenção / Estourado, gráfico limite × usado, copiar do mês anterior |
| **Metas** | Cartões estilo passe, guardar e resgatar, histórico e mini gráfico de evolução |
| **Relatórios** | Receitas × despesas, evolução do saldo, economia por mês, para onde foi o dinheiro e comparação entre meses (todos com tabela acessível) |
| **Recorrentes e parcelas** | Assinaturas, contas fixas, mensalidades e compras parceladas, com próximos 30 dias |
| **Ajustes** | Perfil, categorias, senha, exportar CSV, backup e restauração em JSON, perguntas frequentes, excluir conta |

## Como funciona

```
frontend/            site estático (HTML, CSS e JavaScript puro com ES modules, sem build)
├── index.html
├── css/             tokens, base, componentes e telas
├── js/
│   ├── app.js       sessão e rotas (#carteira, #extrato…)
│   ├── config.js    URL e chave pública do Supabase
│   ├── data/        Supabase ou modo local (mesma interface) + ações
│   ├── domain/      regras de negócio puras: dinheiro, datas, fórmulas, recorrência
│   ├── ui/          criação de elementos, gráficos SVG, diálogos
│   └── screens/     uma tela por arquivo
└── vendor/          supabase-js 2.45.4 (UMD, servido localmente)
supabase/schema.sql  tabelas, RLS, triggers e funções do banco
tests/               testes das regras de negócio (node --test)
legacy/              versão anterior (Node puro + SQLite), mantida para consulta
```

- **Dinheiro sempre em centavos inteiros.** Nada de `float` para valores.
- **Banco: Supabase (PostgreSQL).** Cada linha tem `user_id` e o **RLS** garante que ninguém lê ou altera dados de outra pessoa. Triggers impedem usar categoria/meta de outro usuário, categoria de tipo errado e resgate maior que o saldo da meta.
- **Sem Supabase configurado, o app roda em modo local**: os dados ficam no `localStorage` do navegador. Serve para testar e para o deploy funcionar antes do banco existir.
- Gráficos em SVG próprio, sem biblioteca. Sem `innerHTML` com dados da pessoa; CSP restrita no `vercel.json`.

## Configurar o banco (Supabase)

1. Crie um projeto em [supabase.com](https://supabase.com).
2. Em **SQL Editor**, cole o conteúdo de `supabase/schema.sql` e clique em **Run**. Pode rodar de novo sem problema.
3. Em **Project Settings → API**, copie a **Project URL** e a **anon public key** para `frontend/js/config.js`. A anon key é pública por natureza; quem protege os dados é o RLS. **Nunca** use a `service_role` key no front.
4. Em **Authentication → URL Configuration**, coloque `https://trococerto.vercel.app` como Site URL (para os links de confirmação e de nova senha).

## Rodar localmente

Precisa do Node.js 20 ou mais novo.

```bash
npm run dev     # serve a pasta frontend em http://localhost:3000
npm test        # testes das regras de negócio
```

## Deploy (Vercel)

O projeto da Vercel está ligado a este repositório: cada push na `main` publica sozinho. O `vercel.json` publica a pasta `frontend/` como site estático, com cabeçalhos de segurança (CSP, nosniff, frame-ancestors). Não há etapa de build.

## Licença

MIT. O `supabase-js` em `frontend/vendor/` também é MIT (ver `supabase.LICENSE`).
