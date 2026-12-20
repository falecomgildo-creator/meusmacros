import OpenAI from 'openai';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

function round1(value: unknown): number {
  return Math.max(0, Math.round((Number(value) || 0) * 10) / 10);
}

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

    const { available, kcal, protein, currentPlan, adjustment } = await req.json();
    if (typeof available !== 'string' || !available.trim() || available.length > 600) {
      return NextResponse.json(
        { error: 'Informe os alimentos disponíveis (máximo 600 caracteres).' },
        { status: 400 },
      );
    }
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        { error: 'A chave da API de IA ainda não foi configurada.' },
        { status: 503 },
      );
    }

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'Monte uma refeição usando somente os alimentos informados. Procure aproximar calorias e proteína com quantidades realistas em gramas. Retorne JSON com chave itens: array de {nome,gr,medida,medida_g,kcal,p,c,g}. gr é peso total inteiro em gramas; medida é unidade caseira brasileira (ex.: colher de sopa, ovo, fatia); medida_g é o peso inteiro em gramas de uma unidade caseira; kcal é inteiro; p, c e g são números com até 1 casa decimal. Não dê aconselhamento médico.',
        },
        {
          role: 'user',
          content: `Alimentos disponíveis: ${available}. Meta: ${Number(kcal) || 0} kcal e ${Number(protein) || 0} g proteína. ${Array.isArray(currentPlan) && currentPlan.length ? `Plano atual: ${JSON.stringify(currentPlan)}.` : ''} ${adjustment ? `Ajuste solicitado: ${String(adjustment).slice(0, 160)}.` : ''}`,
        },
      ],
    });

    const parsed = JSON.parse(completion.choices[0]?.message?.content || '{}');
    const items = Array.isArray(parsed.itens)
      ? parsed.itens
          .slice(0, 30)
          .map((i: Record<string, unknown>) => ({
            nome: String(i.nome || 'Alimento').slice(0, 60),
            gr: Math.max(0, Math.round(Number(i.gr) || 0)),
            medida: String(i.medida || '').slice(0, 40),
            medida_g: Math.max(0, Math.round(Number(i.medida_g) || 0)),
            kcal: Math.max(0, Math.round(Number(i.kcal) || 0)),
            p: round1(i.p),
            c: round1(i.c),
            g: round1(i.g),
          }))
          .filter((i: { gr: number }) => i.gr > 0)
      : [];

    if (!items.length) throw new Error('Nenhum item válido.');
    return NextResponse.json({ itens: items });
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
      { error: 'Não foi possível sugerir a refeição. Tente novamente.' },
      { status: 500 },
    );
  }
}
