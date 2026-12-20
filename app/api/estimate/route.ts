import OpenAI from 'openai';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

function extractGrams(rawGr: unknown, qtd: string): number {
  const numericGr = Math.round(Number(rawGr) || 0);
  if (numericGr > 0) return numericGr;
  const match = qtd.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|gramas?|ml)\b/i);
  if (match) {
    const parsed = Math.round(Number(match[1].replace(',', '.')) || 0);
    if (parsed > 0) return parsed;
  }
  return 100;
}

function round1(value: unknown): number {
  return Math.max(0, Math.round((Number(value) || 0) * 10) / 10);
}

const VALID_IMAGE_PREFIX = /^data:image\/(jpeg|jpg|png|webp|gif);base64,/i;

export async function POST(req: Request) {
  try {
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const sb = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
    const {
      data: { user },
      error,
    } = await sb.auth.getUser(token);
    if (error || !user) return NextResponse.json({ error: 'Sessão inválida.' }, { status: 401 });

    const body = await req.json();
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const image = typeof body.image === 'string' ? body.image.trim() : '';
    const defaultType = typeof body.defaultType === 'string' ? body.defaultType.trim() : '';

    if (!description && !image) {
      return NextResponse.json(
        { error: 'Descreva a refeição, grave um áudio ou envie uma foto.' },
        { status: 400 },
      );
    }
    if (description.length > 2000) {
      return NextResponse.json(
        { error: 'A descrição deve ter no máximo 2.000 caracteres.' },
        { status: 400 },
      );
    }
    if (image) {
      if (!VALID_IMAGE_PREFIX.test(image)) {
        return NextResponse.json(
          { error: 'Formato de imagem inválido. Envie JPG, PNG ou WebP.' },
          { status: 400 },
        );
      }
      if (image.length > 3_500_000) {
        return NextResponse.json(
          { error: 'Imagem muito grande. Tente outra foto.' },
          { status: 400 },
        );
      }
    }
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        { error: 'A chave da API de IA ainda não foi configurada.' },
        { status: 503 },
      );
    }

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const fallbackType = defaultType || 'Outras';

    const userContent: Array<
      | { type: 'text'; text: string }
      | { type: 'image_url'; image_url: { url: string; detail: 'auto' } }
    > = [];

    if (image && description) {
      userContent.push({
        type: 'text',
        text: `Identifique todos os alimentos visíveis na foto levando em conta também esta observação do usuário: ${description}`,
      });
      userContent.push({ type: 'image_url', image_url: { url: image, detail: 'auto' } });
    } else if (image) {
      userContent.push({
        type: 'text',
        text: 'Identifique todos os alimentos visíveis nesta foto de refeição e estime o peso realista em gramas e os macronutrientes de cada item.',
      });
      userContent.push({ type: 'image_url', image_url: { url: image, detail: 'auto' } });
    } else {
      userContent.push({ type: 'text', text: `Estime: ${description}` });
    }

    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: `Você é um assistente de estimativa nutricional. Use porções típicas brasileiras quando quantidades não forem informadas (e estimativas visuais realistas quando houver foto). Se o usuário descrever mais de uma refeição (ex.: linhas diferentes ou momentos como café da manhã, almoço, lanche, jantar), separe cada refeição. Retorne JSON com a chave refeicoes: array de objetos {tipo, txt, itens}. tipo deve ser um de: "Café da manhã", "Almoço", "Lanche", "Jantar", "Outras" (use "${fallbackType}" se não ficar claro). txt é um resumo curto daquela refeição em português. itens é array de {nome,qtd,gr,kcal,p,c,g} onde gr é SEMPRE um número inteiro positivo representando o peso estimado em gramas (para líquidos use ml como gramas), qtd é a quantidade legível (ex.: "150 g" ou "2 unidades · 100 g"), p, c e g são gramas de proteína, carboidrato e gordura com até 1 casa decimal, e kcal é número inteiro. Não invente precisão clínica; são estimativas.`,
        },
        { role: 'user', content: userContent },
      ],
    });

    const parsed = JSON.parse(completion.choices[0]?.message?.content || '{}');
    const rawMeals = Array.isArray(parsed.refeicoes)
      ? parsed.refeicoes
      : Array.isArray(parsed.itens)
        ? [{ tipo: fallbackType, txt: description || 'Refeição por foto', itens: parsed.itens }]
        : [];

    const refeicoes = rawMeals
      .slice(0, 10)
      .map((m: Record<string, unknown>) => {
        const itens = Array.isArray(m.itens)
          ? m.itens.slice(0, 40).map((i: Record<string, unknown>) => {
              const qtd = String(i.qtd || '').slice(0, 60);
              const gr = extractGrams(i.gr, qtd);
              return {
                nome: String(i.nome || 'Alimento').slice(0, 80),
                qtd: qtd || `${gr} g`,
                gr,
                kcal: Math.max(0, Math.round(Number(i.kcal) || 0)),
                p: round1(i.p),
                c: round1(i.c),
                g: round1(i.g),
              };
            })
          : [];
        return {
          tipo: String(m.tipo || fallbackType).slice(0, 30),
          txt: String(m.txt || description || 'Refeição por foto').slice(0, 300),
          itens,
        };
      })
      .filter((m: { itens: unknown[] }) => m.itens.length > 0);

    if (!refeicoes.length) throw new Error('A IA não retornou itens válidos.');
    return NextResponse.json({ refeicoes, itens: refeicoes[0].itens });
  } catch (e: unknown) {
    console.error(e);
    const status = (e as { status?: number })?.status;
    if (status === 429) {
      return NextResponse.json(
        { error: 'Limite ou créditos da OpenAI atingidos. Verifique sua conta na OpenAI.' },
        { status: 429 },
      );
    }
    return NextResponse.json(
      { error: 'Não foi possível estimar. Tente detalhar melhor os alimentos ou enviar uma foto mais nítida.' },
      { status: 500 },
    );
  }
}
