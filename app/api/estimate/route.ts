import OpenAI from 'openai';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
export const runtime = 'nodejs';
export async function POST(req: Request) {
  try {
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    const { data: { user }, error } = await sb.auth.getUser(token);
    if (error || !user) return NextResponse.json({ error: 'Sessão inválida.' }, { status: 401 });
    const { description } = await req.json();
    if (typeof description !== 'string' || !description.trim() || description.length > 2000) return NextResponse.json({ error: 'Descreva a refeição (máximo 2.000 caracteres).' }, { status: 400 });
    if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: 'A chave da API de IA ainda não foi configurada.' }, { status: 503 });
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const completion = await openai.chat.completions.create({ model: process.env.OPENAI_MODEL || 'gpt-4o-mini', temperature: 0.2, response_format: { type: 'json_object' }, messages: [
      { role: 'system', content: 'Você é um assistente de estimativa nutricional. Use porções típicas brasileiras quando quantidades não forem informadas. Estime cada alimento separadamente. Retorne JSON com a chave itens: array de objetos {nome,qtd,kcal,p,c,g}. p, c e g são gramas de proteína, carboidrato e gordura. kcal e macros devem ser números. Não invente precisão clínica; são estimativas.' },
      { role: 'user', content: `Estime esta refeição: ${description}` }
    ]});
    const parsed = JSON.parse(completion.choices[0]?.message?.content || '{}');
    const items = Array.isArray(parsed.itens) ? parsed.itens.slice(0, 40).map((i: Record<string, unknown>) => ({ nome: String(i.nome || 'Alimento').slice(0,80), qtd: String(i.qtd || '').slice(0,60), kcal: Math.max(0, Math.round(Number(i.kcal)||0)), p: Math.max(0,Math.round(Number(i.p)||0)), c: Math.max(0,Math.round(Number(i.c)||0)), g: Math.max(0,Math.round(Number(i.g)||0)) })) : [];
    if (!items.length) throw new Error('A IA não retornou itens válidos.');
    return NextResponse.json({ itens: items });
  } catch (e) { console.error(e); return NextResponse.json({ error: 'Não foi possível estimar. Tente detalhar melhor os alimentos e quantidades.' }, { status: 500 }); }
}
