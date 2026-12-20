import OpenAI, { toFile } from 'openai';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

function extensionFromMime(mime: string): string {
  const lower = mime.toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a') || lower.includes('aac')) return 'm4a';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  return 'webm';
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

    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        { error: 'A chave da API de IA ainda não foi configurada.' },
        { status: 503 },
      );
    }

    const formData = await req.formData();
    const audio = formData.get('audio');
    if (!(audio instanceof Blob) || audio.size === 0) {
      return NextResponse.json({ error: 'Nenhum áudio recebido.' }, { status: 400 });
    }
    if (audio.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'Áudio muito longo (máximo 10 MB).' }, { status: 400 });
    }

    const mimeType = audio.type || 'audio/webm';
    const ext = extensionFromMime(mimeType);
    const buffer = Buffer.from(await audio.arrayBuffer());
    const upload = await toFile(buffer, `gravacao.${ext}`, { type: mimeType });

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const transcription = await openai.audio.transcriptions.create({
      file: upload,
      model: 'whisper-1',
      language: 'pt',
      prompt:
        'Descrição de refeições brasileiras e quantidades em gramas, colheres, xícaras, ovos, arroz, feijão, peito de frango, whey.',
    });

    const text = (transcription.text || '').trim();
    if (!text) {
      return NextResponse.json(
        { error: 'Não foi possível entender o áudio. Tente falar um pouco mais perto do microfone.' },
        { status: 400 },
      );
    }

    return NextResponse.json({ text });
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
      { error: 'Não foi possível transcrever o áudio. Tente novamente.' },
      { status: 500 },
    );
  }
}
