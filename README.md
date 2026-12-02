# MeusMacros

Aplicativo pessoal de diário alimentar baseado no HTML `Macros do dia.html`, migrado para Next.js + Supabase + OpenAI.

## Funcionalidades incluídas
- Cadastro, login, logout e recuperação de senha por e-mail (Supabase Auth).
- Dados isolados por usuário com Row Level Security (RLS).
- Diário alimentar por data, com navegação entre dias até hoje.
- Estimativa por IA de alimentos e macros a partir de texto livre.
- Categorias de refeição, edição de descrição e itens, inclusão/remoção de itens e exclusão de refeições.
- Metas diárias de calorias e proteína editáveis e persistidas.
- Totais diários de kcal, proteína, carboidrato e gordura.
- Sugestão de refeição com alimentos disponíveis, meta de kcal/proteína, ajuste de gramas e inclusão no diário.
- Tema claro/escuro.

## Requisitos
- Node.js 20.9 ou superior.
- Projeto Supabase gratuito.
- Chave da API OpenAI (cobrada por uso; não está incluída na assinatura ChatGPT).

## Configuração do Supabase
1. Crie um projeto em https://supabase.com.
2. Abra **SQL Editor** e execute todo o conteúdo de `supabase/schema.sql`.
3. Em **Project Settings → API**, copie Project URL e a chave `anon`/publishable.
4. Em **Authentication → URL Configuration**, defina a URL local `http://localhost:3000` e, após publicar, adicione também a URL da Vercel.
5. Em Authentication, configure confirmação de e-mail conforme sua preferência. Para uso real, mantenha confirmação ativada.

## Configuração local
1. Instale Node.js 20.9+.
2. Na pasta do projeto, rode `npm install`.
3. Copie `.env.example` para `.env.local`.
4. Preencha:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `OPENAI_API_KEY`
   - `OPENAI_MODEL` (opcional; padrão `gpt-4o-mini`)
5. Rode `npm run dev` e acesse http://localhost:3000.

**Nunca** coloque a chave OpenAI em variável `NEXT_PUBLIC_`, no código do navegador ou no GitHub.

## Publicação na Vercel
1. Envie o projeto para um repositório GitHub privado.
2. Importe o repositório em https://vercel.com.
3. Configure as mesmas variáveis de ambiente em **Project → Settings → Environment Variables**.
4. Faça o deploy.
5. Adicione o domínio Vercel em Supabase → Authentication → URL Configuration (Site URL e Redirect URLs).

## Segurança e privacidade
- O navegador usa apenas a chave pública do Supabase; as políticas RLS limitam linhas ao usuário autenticado.
- As rotas de IA exigem token de sessão válido e verificam o usuário antes de chamar OpenAI.
- A chave OpenAI fica somente no servidor.
- O banco armazena as refeições como JSONB por usuário e data.
- Não registre dados identificáveis de terceiros ou informações clínicas sensíveis no diário.

## Observações
- Os valores calculados por IA são estimativas e devem ser revisados, especialmente quando a precisão nutricional for importante.
- A aplicação não usa dados fictícios nem localStorage como banco definitivo.
- Custos: Supabase Free e Vercel Hobby têm limites e condições de uso; a API OpenAI é cobrada separadamente conforme consumo. Confira os limites e preços vigentes antes de uso prolongado.
