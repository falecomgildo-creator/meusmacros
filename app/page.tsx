'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Plus,
  Trash2,
  Pencil,
  X,
  Check,
  Sparkles,
  Moon,
  Sun,
  Utensils,
  Loader2,
  RefreshCw,
} from 'lucide-react';

type Item = {
  nome: string;
  qtd: string;
  gr?: number;
  kcal: number;
  p: number;
  c: number;
  g: number;
};

type DraftItem = Item & {
  gr: number;
  grText: string;
  baseGr: number;
  baseKcal: number;
  baseP: number;
  baseC: number;
  baseG: number;
  isManual?: boolean;
};

type Meal = {
  id: number;
  txt: string;
  hora: string;
  tipo: string;
  itens: Item[];
};

type DraftMeal = Omit<Meal, 'itens'> & {
  itens: DraftItem[];
};

type PlanItem = {
  nome: string;
  gr: number;
  grText: string;
  medida: string;
  medida_g: number;
  kcal: number;
  p: number;
  c: number;
  g: number;
  baseGr: number;
  baseKcal: number;
  baseP: number;
  baseC: number;
  baseG: number;
};

type Profile = {
  kcal_goal: number;
  protein_goal: number;
  available_foods: string;
};

const mealTypes = ['Café da manhã', 'Almoço', 'Lanche', 'Jantar', 'Outras'];

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const defaultMealTypeForNow = () => {
  const h = new Date().getHours();
  if (h >= 5 && h < 11) return 'Café da manhã';
  if (h >= 11 && h < 15) return 'Almoço';
  if (h >= 15 && h < 18) return 'Lanche';
  if (h >= 18 && h < 23) return 'Jantar';
  return 'Outras';
};

const n = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
const r1 = (v: unknown) => Math.max(0, Math.round((Number(v) || 0) * 10) / 10);
const f1 = (v: number) => r1(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

const total = (items: Pick<Item, 'kcal' | 'p' | 'c' | 'g'>[]) =>
  items.reduce(
    (a, i) => ({
      kcal: a.kcal + n(i.kcal),
      p: r1(a.p + r1(i.p)),
      c: r1(a.c + r1(i.c)),
      g: r1(a.g + r1(i.g)),
    }),
    { kcal: 0, p: 0, c: 0, g: 0 },
  );

const fmtDate = (s: string) =>
  new Date(`${s}T12:00:00`).toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

const inferGrams = (it: Item): number => {
  if (it.gr && it.gr > 0) return n(it.gr);
  const match = (it.qtd || '').match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|gramas?|ml)\b/i);
  if (match) {
    const parsed = n(match[1].replace(',', '.'));
    if (parsed > 0) return parsed;
  }
  return 100;
};

const toDraftItem = (it: Item): DraftItem => {
  const gr = inferGrams(it);
  const isManual = n(it.kcal) === 0 && r1(it.p) === 0 && r1(it.c) === 0 && r1(it.g) === 0;
  return {
    nome: it.nome,
    qtd: it.qtd || `${gr} g`,
    gr,
    grText: String(gr),
    kcal: n(it.kcal),
    p: r1(it.p),
    c: r1(it.c),
    g: r1(it.g),
    baseGr: gr,
    baseKcal: n(it.kcal),
    baseP: r1(it.p),
    baseC: r1(it.c),
    baseG: r1(it.g),
    isManual,
  };
};

const stripDraftItem = (it: DraftItem): Item => ({
  nome: it.nome.trim() || 'Alimento',
  qtd: it.qtd || `${it.gr} g`,
  gr: it.gr,
  kcal: n(it.kcal),
  p: r1(it.p),
  c: r1(it.c),
  g: r1(it.g),
});

const getErrorMessage = (e: unknown, fallback: string) =>
  e instanceof Error && e.message ? e.message : fallback;

export default function Home() {
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [authMsg, setAuthMsg] = useState('');
  const [authErr, setAuthErr] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  const [day, setDay] = useState(today);
  const [entries, setEntries] = useState<Meal[]>([]);
  const [dayLoading, setDayLoading] = useState(false);
  const [profile, setProfile] = useState<Profile>({
    kcal_goal: 1700,
    protein_goal: 180,
    available_foods: '',
  });
  const [goalKcalInput, setGoalKcalInput] = useState('1700');
  const [goalProteinInput, setGoalProteinInput] = useState('180');

  const [description, setDescription] = useState('');
  const [mealType, setMealType] = useState(defaultMealTypeForNow);
  const [message, setMessage] = useState('');
  const [messageKind, setMessageKind] = useState<'info' | 'ok' | 'err'>('info');
  const [estimating, setEstimating] = useState(false);

  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState<DraftMeal | null>(null);
  const [recalculating, setRecalculating] = useState(false);
  const [editMsg, setEditMsg] = useState('');
  const [editErr, setEditErr] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const [available, setAvailable] = useState('');
  const [targetKcal, setTargetKcal] = useState('');
  const [targetProtein, setTargetProtein] = useState('');
  const [targetTouched, setTargetTouched] = useState(false);
  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [planType, setPlanType] = useState(defaultMealTypeForNow);
  const [planMsg, setPlanMsg] = useState('');
  const [planErr, setPlanErr] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [adjustment, setAdjustment] = useState('');

  const [dark, setDark] = useState(false);
  const [editGoals, setEditGoals] = useState(false);
  const [suggestionOpen, setSuggestionOpen] = useState(false);

  const dayCacheRef = useRef<Record<string, Meal[]>>({});
  const loadSeqRef = useRef(0);
  const msgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const delTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashMessage = useCallback((text: string, kind: 'info' | 'ok' | 'err' = 'info') => {
    setMessage(text);
    setMessageKind(kind);
    if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    if (kind === 'ok') {
      msgTimerRef.current = setTimeout(() => setMessage(''), 4000);
    }
  }, []);

  // Theme initialization and sync with <html> element
  useEffect(() => {
    try {
      const saved = localStorage.getItem('meusmacros_theme');
      const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      const initialDark = saved ? saved === 'dark' : Boolean(prefersDark);
      setDark(initialDark);
      document.documentElement.classList.toggle('dark', initialDark);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleDark = () => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      try {
        localStorage.setItem('meusmacros_theme', next ? 'dark' : 'light');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // Auth listener
  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      setAuthReady(true);
      if (event === 'PASSWORD_RECOVERY') setRecoveryMode(true);
      if (event === 'SIGNED_OUT') {
        dayCacheRef.current = {};
        setEntries([]);
        setEditing(null);
        setDraft(null);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const loadDay = useCallback(async () => {
    if (!supabase || !session?.user) return;
    const seq = ++loadSeqRef.current;
    const cached = dayCacheRef.current[day];
    if (cached) {
      setEntries(cached);
    } else {
      setDayLoading(true);
    }
    setEditing(null);
    setDraft(null);
    setConfirmDeleteId(null);

    const { data, error } = await supabase
      .from('daily_logs')
      .select('entries')
      .eq('user_id', session.user.id)
      .eq('log_date', day)
      .maybeSingle();

    if (seq !== loadSeqRef.current) return;
    setDayLoading(false);
    if (error) {
      flashMessage('Erro ao carregar este dia.', 'err');
      return;
    }
    const fetched = (data?.entries as Meal[]) || [];
    dayCacheRef.current[day] = fetched;
    setEntries(fetched);
  }, [session, day, flashMessage]);

  const loadProfile = useCallback(async () => {
    if (!supabase || !session?.user) return;
    let { data } = await supabase
      .from('profiles')
      .select('kcal_goal,protein_goal,available_foods')
      .eq('id', session.user.id)
      .maybeSingle();

    if (!data) {
      const ins = await supabase
        .from('profiles')
        .upsert({ id: session.user.id })
        .select('kcal_goal,protein_goal,available_foods')
        .single();
      data = ins.data;
    }
    if (data) {
      const next: Profile = {
        kcal_goal: data.kcal_goal || 1700,
        protein_goal: data.protein_goal || 180,
        available_foods: data.available_foods || '',
      };
      setProfile(next);
      setGoalKcalInput(String(next.kcal_goal));
      setGoalProteinInput(String(next.protein_goal));
      setAvailable(next.available_foods);
    }
  }, [session]);

  useEffect(() => {
    return () => {
      if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
      if (delTimerRef.current) clearTimeout(delTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (session) loadProfile();
  }, [session, loadProfile]);

  useEffect(() => {
    if (session) loadDay();
  }, [session, loadDay]);

  const totals = useMemo(() => total(entries.flatMap((m) => m.itens)), [entries]);
  const remaining = useMemo(
    () => ({
      kcal: Math.max(0, profile.kcal_goal - totals.kcal),
      p: r1(Math.max(0, profile.protein_goal - totals.p)),
    }),
    [profile.kcal_goal, profile.protein_goal, totals.kcal, totals.p],
  );
  const planTotals = useMemo(() => total(plan), [plan]);

  // Keep suggestion targets synced with remaining daily macros unless user edited them
  useEffect(() => {
    if (!targetTouched) {
      setTargetKcal(remaining.kcal > 0 ? String(remaining.kcal) : '');
      setTargetProtein(remaining.p > 0 ? String(Math.round(remaining.p)) : '');
    }
  }, [remaining.kcal, remaining.p, targetTouched]);

  const saveEntries = async (next: Meal[]) => {
    if (!supabase || !session?.user) return;
    setEntries(next);
    dayCacheRef.current[day] = next;
    const { error } = await supabase
      .from('daily_logs')
      .upsert(
        {
          user_id: session.user.id,
          log_date: day,
          entries: next,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,log_date' },
      );
    if (error) {
      flashMessage('Não foi possível sincronizar. Verifique sua conexão.', 'err');
    }
  };

  const saveProfile = async (next: Profile) => {
    const safe: Profile = {
      kcal_goal: Math.min(10000, Math.max(1, n(next.kcal_goal) || 1700)),
      protein_goal: Math.min(1000, Math.max(1, n(next.protein_goal) || 180)),
      available_foods: next.available_foods.slice(0, 600),
    };
    setProfile(safe);
    setGoalKcalInput(String(safe.kcal_goal));
    setGoalProteinInput(String(safe.protein_goal));
    if (!supabase || !session?.user) return;
    const { error } = await supabase.from('profiles').upsert({
      id: session.user.id,
      ...safe,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      flashMessage('Não foi possível salvar suas metas.', 'err');
    }
  };

  const commitGoals = async () => {
    const kcal = Math.min(10000, Math.max(1, n(goalKcalInput) || profile.kcal_goal));
    const protein = Math.min(1000, Math.max(1, n(goalProteinInput) || profile.protein_goal));
    await saveProfile({ ...profile, kcal_goal: kcal, protein_goal: protein });
  };

  const updatePassword = async () => {
    if (!supabase || newPassword.length < 6) {
      setAuthErr(true);
      setAuthMsg('A senha precisa ter pelo menos 6 caracteres.');
      return;
    }
    setAuthBusy(true);
    setAuthErr(false);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setAuthBusy(false);
    if (error) {
      setAuthErr(true);
      setAuthMsg(error.message);
      return;
    }
    setRecoveryMode(false);
    setAuthMsg('Senha atualizada com sucesso.');
    setNewPassword('');
  };

  const auth = async () => {
    if (!supabase) {
      setAuthErr(true);
      setAuthMsg('Configure as variáveis do Supabase para iniciar.');
      return;
    }
    setAuthBusy(true);
    setAuthMsg('');
    setAuthErr(false);
    try {
      if (authMode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (authMode === 'signup') {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setAuthMsg('Cadastro realizado. Confira seu e-mail para confirmar a conta, se solicitado.');
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: location.origin,
        });
        if (error) throw error;
        setAuthMsg('Enviamos um link de recuperação para seu e-mail.');
      }
    } catch (e: unknown) {
      setAuthErr(true);
      setAuthMsg(getErrorMessage(e, 'Não foi possível autenticar.'));
    } finally {
      setAuthBusy(false);
    }
  };

  const bearer = async () => {
    const { data } = await supabase!.auth.getSession();
    return data.session?.access_token || '';
  };

  const calculate = async () => {
    if (!description.trim() || !supabase || estimating) return;
    setEstimating(true);
    flashMessage('Estimando macros…', 'info');
    try {
      const token = await bearer();
      const res = await fetch('/api/estimate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ description, defaultType: mealType }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const now = new Date();
      const hora = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const list =
        Array.isArray(data.refeicoes) && data.refeicoes.length
          ? data.refeicoes
          : [{ tipo: mealType, txt: description.trim(), itens: data.itens }];
      const baseId = Date.now();
      const newMeals: Meal[] = list.map(
        (r: { tipo?: string; txt?: string; itens: Item[] }, idx: number) => ({
          id: baseId + idx,
          txt: r.txt || description.trim(),
          hora,
          tipo: mealTypes.includes(r.tipo || '') ? r.tipo! : mealType,
          itens: r.itens,
        }),
      );
      await saveEntries([...entries, ...newMeals]);
      setDescription('');
      flashMessage(
        newMeals.length > 1
          ? `${newMeals.length} refeições adicionadas ao diário.`
          : 'Refeição adicionada ao diário.',
        'ok',
      );
    } catch (e: unknown) {
      flashMessage(getErrorMessage(e, 'Erro ao calcular.'), 'err');
    } finally {
      setEstimating(false);
    }
  };

  const startEdit = (m: Meal) => {
    setConfirmDeleteId(null);
    setEditMsg('');
    setEditErr(false);
    setEditing(m.id);
    setDraft({
      id: m.id,
      txt: m.txt,
      hora: m.hora,
      tipo: mealTypes.includes(m.tipo) ? m.tipo : 'Outras',
      itens: m.itens.map(toDraftItem),
    });
  };

  const updateDraftName = (index: number, value: string) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            itens: prev.itens.map((it, i) => (i === index ? { ...it, nome: value } : it)),
          }
        : prev,
    );
  };

  const updateDraftGrams = (index: number, raw: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        itens: prev.itens.map((it, i) => {
          if (i !== index) return it;
          const nextGr = raw === '' ? 0 : n(raw);
          const bGr = it.baseGr > 0 ? it.baseGr : 100;
          const f = nextGr / bGr;
          return {
            ...it,
            gr: nextGr,
            grText: raw === '' ? '' : String(nextGr),
            qtd: `${nextGr} g`,
            kcal: n(it.baseKcal * f),
            p: r1(it.baseP * f),
            c: r1(it.baseC * f),
            g: r1(it.baseG * f),
          };
        }),
      };
    });
  };

  const updateManualMacro = (index: number, field: 'kcal' | 'p' | 'c' | 'g', raw: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        itens: prev.itens.map((it, i) => {
          if (i !== index) return it;
          const val = field === 'kcal' ? n(raw) : r1(raw.replace(',', '.'));
          const baseKey =
            field === 'kcal'
              ? 'baseKcal'
              : field === 'p'
                ? 'baseP'
                : field === 'c'
                  ? 'baseC'
                  : 'baseG';
          return {
            ...it,
            [field]: val,
            [baseKey]: val,
            baseGr: it.gr > 0 ? it.gr : 100,
          };
        }),
      };
    });
  };

  const recalculateDraft = async () => {
    if (!draft || !draft.txt.trim() || !supabase || recalculating) return;
    setRecalculating(true);
    setEditErr(false);
    setEditMsg('Recalculando com IA…');
    try {
      const token = await bearer();
      const res = await fetch('/api/estimate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ description: draft.txt, defaultType: draft.tipo }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const allItems: Item[] = Array.isArray(data.refeicoes)
        ? data.refeicoes.flatMap((r: { itens: Item[] }) => r.itens || [])
        : data.itens || [];
      if (!allItems.length) throw new Error('Nenhum item retornado.');
      setDraft((prev) => (prev ? { ...prev, itens: allItems.map(toDraftItem) } : prev));
      setEditMsg('');
    } catch (e: unknown) {
      setEditErr(true);
      setEditMsg(getErrorMessage(e, 'Não foi possível recalcular.'));
    } finally {
      setRecalculating(false);
    }
  };

  const saveDraft = () => {
    if (!draft) return;
    if (!draft.itens.length) {
      setEditErr(true);
      setEditMsg('Adicione pelo menos um alimento ou apague a refeição.');
      return;
    }
    const cleaned: Meal = {
      id: draft.id,
      txt: draft.txt.trim() || 'Refeição',
      hora: draft.hora,
      tipo: draft.tipo,
      itens: draft.itens.map(stripDraftItem),
    };
    saveEntries(entries.map((m) => (m.id === cleaned.id ? cleaned : m)));
    setEditing(null);
    setDraft(null);
    setEditMsg('');
  };

  const requestDelete = (mealId: number) => {
    if (confirmDeleteId === mealId) {
      if (delTimerRef.current) clearTimeout(delTimerRef.current);
      setConfirmDeleteId(null);
      saveEntries(entries.filter((x) => x.id !== mealId));
      return;
    }
    setConfirmDeleteId(mealId);
    if (delTimerRef.current) clearTimeout(delTimerRef.current);
    delTimerRef.current = setTimeout(() => setConfirmDeleteId(null), 3500);
  };

  const suggest = async (extra?: string) => {
    if (!available.trim() || !supabase || suggesting) return;
    const tk = n(targetKcal);
    const tp = n(targetProtein);
    if (!tk && !tp) {
      setPlanErr(true);
      setPlanMsg('Informe a meta da refeição (kcal e/ou proteína).');
      return;
    }
    if (available.trim() !== profile.available_foods.trim()) {
      saveProfile({ ...profile, available_foods: available.trim() });
    }
    setSuggesting(true);
    setPlanErr(false);
    setPlanMsg(extra ? 'Ajustando sugestão…' : 'Montando uma sugestão…');
    try {
      const token = await bearer();
      const res = await fetch('/api/suggest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          available,
          kcal: tk,
          protein: tp,
          currentPlan: plan.map(({ nome, gr, medida, medida_g, kcal, p, c, g }) => ({
            nome,
            gr,
            medida,
            medida_g,
            kcal,
            p,
            c,
            g,
          })),
          adjustment: extra || '',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setPlan(
        data.itens.map(
          (i: Omit<PlanItem, 'grText' | 'baseGr' | 'baseKcal' | 'baseP' | 'baseC' | 'baseG'>) => ({
            ...i,
            grText: String(i.gr),
            baseGr: i.gr,
            baseKcal: i.kcal,
            baseP: r1(i.p),
            baseC: r1(i.c),
            baseG: r1(i.g),
          }),
        ),
      );
      if (extra) setAdjustment('');
      setPlanMsg('Ajuste as quantidades antes de adicionar.');
    } catch (e: unknown) {
      setPlanErr(true);
      setPlanMsg(getErrorMessage(e, 'Erro ao sugerir.'));
    } finally {
      setSuggesting(false);
    }
  };

  const resizePlan = (it: PlanItem, raw: string): PlanItem => {
    const gr = raw === '' ? 0 : n(raw);
    const f = gr / (it.baseGr || 1);
    return {
      ...it,
      gr,
      grText: raw === '' ? '' : String(gr),
      kcal: n(it.baseKcal * f),
      p: r1(it.baseP * f),
      c: r1(it.baseC * f),
      g: r1(it.baseG * f),
    };
  };

  const addPlan = async () => {
    const items: Item[] = plan
      .filter((i) => i.gr > 0)
      .map((i) => ({
        nome: i.nome,
        qtd: `${i.gr} g`,
        gr: i.gr,
        kcal: i.kcal,
        p: i.p,
        c: i.c,
        g: i.g,
      }));
    if (!items.length) return;
    const now = new Date();
    await saveEntries([
      ...entries,
      {
        id: Date.now(),
        txt: `Sugestão: ${items.map((i) => `${i.nome} ${i.qtd}`).join(', ')}`.slice(0, 300),
        hora: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
        tipo: planType,
        itens: items,
      },
    ]);
    setPlan([]);
    setTargetTouched(false);
    setPlanErr(false);
    setPlanMsg('Refeição adicionada ao diário.');
  };

  const changeDay = (offset: number) => {
    const d = new Date(`${day}T12:00:00`);
    d.setDate(d.getDate() + offset);
    const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (next <= today()) setDay(next);
  };

  if (!authReady) {
    return (
      <main className={dark ? 'app dark' : 'app'}>
        <div className="boot">
          <div>
            <div className="brandIcon">
              <Utensils size={22} />
            </div>
            <p className="muted">Carregando MeusMacros…</p>
          </div>
        </div>
      </main>
    );
  }

  if (recoveryMode && session) {
    return (
      <main className={dark ? 'app dark' : 'app'}>
        <section className="auth card">
          <div className="eyebrow">SEGURANÇA</div>
          <h2>Definir nova senha</h2>
          <p className="muted">Escolha uma nova senha para sua conta.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updatePassword();
            }}
          >
            <label>
              Nova senha
              <input
                type="password"
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                autoComplete="new-password"
              />
            </label>
            <button className="primary full" disabled={authBusy}>
              {authBusy ? 'Salvando…' : 'Atualizar senha'}
            </button>
          </form>
          {authMsg && <p className={`notice ${authErr ? 'err' : ''}`}>{authMsg}</p>}
        </section>
      </main>
    );
  }

  if (!session) {
    return (
      <main className={dark ? 'app dark' : 'app'}>
        <header className="top">
          <div className="brand">
            <div className="brandIcon">
              <Utensils size={19} />
            </div>
            <div>
              <h1>MeusMacros</h1>
              <p>Seu diário alimentar</p>
            </div>
          </div>
          <button className="iconBtn" onClick={toggleDark} aria-label="Alternar tema">
            {dark ? <Sun /> : <Moon />}
          </button>
        </header>
        <section className="auth card">
          <div className="eyebrow">ACESSO PESSOAL</div>
          <h2>
            {authMode === 'login'
              ? 'Bem-vindo de volta'
              : authMode === 'signup'
                ? 'Criar sua conta'
                : 'Recuperar senha'}
          </h2>
          <p className="muted">Seus registros ficam privados e sincronizados na nuvem.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              auth();
            }}
          >
            <label>
              E-mail
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </label>
            {authMode !== 'reset' && (
              <label>
                Senha
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                />
              </label>
            )}
            <button className="primary full" disabled={authBusy}>
              {authBusy
                ? 'Aguarde…'
                : authMode === 'login'
                  ? 'Entrar'
                  : authMode === 'signup'
                    ? 'Criar conta'
                    : 'Enviar link de recuperação'}
            </button>
          </form>
          {authMsg && <p className={`notice ${authErr ? 'err' : ''}`}>{authMsg}</p>}
          <div className="authLinks">
            {authMode === 'login' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setAuthMsg('');
                  }}
                >
                  Criar conta
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('reset');
                    setAuthMsg('');
                  }}
                >
                  Esqueci minha senha
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthMsg('');
                }}
              >
                Voltar para entrar
              </button>
            )}
          </div>
        </section>
        <p className="foot">
          MeusMacros · Estimativas nutricionais, não substituem avaliação profissional.
        </p>
      </main>
    );
  }

  const isToday = day === today();

  return (
    <main className={dark ? 'app dark' : 'app'}>
      <header className="top">
        <div className="brand">
          <div className="brandIcon">
            <Utensils size={19} />
          </div>
          <div>
            <h1>MeusMacros</h1>
            <p>Seu diário alimentar</p>
          </div>
        </div>
        <div className="topActions">
          <button className="iconBtn" onClick={toggleDark} aria-label="Alternar tema">
            {dark ? <Sun /> : <Moon />}
          </button>
          <button
            className="iconBtn"
            onClick={() => supabase?.auth.signOut()}
            aria-label="Sair"
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <section className="dateNav">
        <button className="iconBtn" onClick={() => changeDay(-1)} aria-label="Dia anterior">
          <ChevronLeft />
        </button>
        <div className="dateCenter">
          <div className="dateTrigger">
            <strong>{isToday ? 'Hoje' : fmtDate(day)}</strong>
            <small>{isToday ? fmtDate(day) : 'Toque para escolher data'}</small>
            <input
              className="dateHiddenInput"
              type="date"
              max={today()}
              value={day}
              aria-label="Selecionar data"
              onChange={(e) => {
                if (e.target.value && e.target.value <= today()) setDay(e.target.value);
              }}
            />
          </div>
          {!isToday && (
            <button type="button" className="todayPill" onClick={() => setDay(today())}>
              Voltar para hoje
            </button>
          )}
        </div>
        <button
          className="iconBtn"
          onClick={() => changeDay(1)}
          disabled={isToday}
          aria-label="Próximo dia"
        >
          <ChevronRight />
        </button>
      </section>

      <section className="card goals">
        <div className="sectionHead">
          <div>
            <div className="eyebrow">OBJETIVOS DIÁRIOS</div>
            <h2>Seu progresso</h2>
          </div>
          <button
            type="button"
            className="textBtn"
            onClick={() => {
              if (editGoals) commitGoals();
              setEditGoals(!editGoals);
            }}
          >
            {editGoals ? 'Salvar metas' : 'Editar metas'}
          </button>
        </div>
        {editGoals && (
          <div className="goalEdit">
            <label>
              Calorias (kcal)
              <input
                type="number"
                min="1"
                max="10000"
                inputMode="numeric"
                value={goalKcalInput}
                onChange={(e) => setGoalKcalInput(e.target.value)}
                onBlur={commitGoals}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitGoals();
                    setEditGoals(false);
                  }
                }}
              />
            </label>
            <label>
              Proteína (g)
              <input
                type="number"
                min="1"
                max="1000"
                inputMode="numeric"
                value={goalProteinInput}
                onChange={(e) => setGoalProteinInput(e.target.value)}
                onBlur={commitGoals}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitGoals();
                    setEditGoals(false);
                  }
                }}
              />
            </label>
          </div>
        )}
        <Goal label="Calorias" kind="kcal" value={totals.kcal} goal={profile.kcal_goal} unit="kcal" />
        <Goal label="Proteína" kind="protein" value={totals.p} goal={profile.protein_goal} unit="g" />
      </section>

      <section className="card addCard">
        <div className="eyebrow">REGISTRAR REFEIÇÃO</div>
        <h2>O que você comeu?</h2>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) calculate();
          }}
          placeholder="Ex.: 2 ovos mexidos, 1 pão francês com manteiga (ou digite várias refeições em linhas separadas)"
        />
        <div className="formRow">
          <select value={mealType} onChange={(e) => setMealType(e.target.value)}>
            {mealTypes.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <button
            className="primary"
            onClick={calculate}
            disabled={estimating || !description.trim()}
          >
            {estimating ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
            {estimating ? 'Estimando…' : 'Calcular e adicionar'}
          </button>
        </div>
        {message && (
          <p className={`status ${messageKind === 'err' ? 'err' : messageKind === 'ok' ? 'ok' : ''}`}>
            {message}
          </p>
        )}
      </section>

      <section className="card suggestion">
        <button
          type="button"
          className="accordionHead"
          onClick={() => setSuggestionOpen(!suggestionOpen)}
        >
          <span>
            <span className="eyebrow">PLANEJAMENTO</span>
            <strong>Sugestão de refeição</strong>
          </span>
          <span>{suggestionOpen ? '−' : '+'}</span>
        </button>
        {suggestionOpen && (
          <>
            <div className="restBadge">
              Restante do dia: {remaining.kcal} kcal · {f1(remaining.p)} g de proteína
            </div>
            <textarea
              value={available}
              onChange={(e) => setAvailable(e.target.value)}
              onBlur={() => saveProfile({ ...profile, available_foods: available })}
              placeholder="Ex.: peito de frango, arroz, ovos, feijão, banana, iogurte grego"
            />
            <div className="twoCols">
              <label>
                Meta (kcal)
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={targetKcal}
                  onChange={(e) => {
                    setTargetTouched(true);
                    setTargetKcal(e.target.value);
                  }}
                />
              </label>
              <label>
                Proteína (g)
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={targetProtein}
                  onChange={(e) => {
                    setTargetTouched(true);
                    setTargetProtein(e.target.value);
                  }}
                />
              </label>
            </div>
            <button
              type="button"
              className="primary full"
              onClick={() => suggest()}
              disabled={suggesting || !available.trim()}
            >
              {suggesting ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
              {suggesting ? 'Montando sugestão…' : 'Sugerir quantidades'}
            </button>
            {planMsg && <p className={`status ${planErr ? 'err' : ''}`}>{planMsg}</p>}
            {plan.map((it, i) => {
              const approxUnits =
                it.medida_g > 0 ? Math.round((it.gr / it.medida_g) * 2) / 2 : 0;
              return (
                <div className="planItem" key={`${it.nome}-${i}`}>
                  <div className="planTop">
                    <strong>{it.nome}</strong>
                    <div className="gramControl">
                      <button
                        type="button"
                        aria-label="Menos 10 g"
                        onClick={() =>
                          setPlan((prev) =>
                            prev.map((x, j) =>
                              j === i ? resizePlan(x, String(Math.max(0, x.gr - 10))) : x,
                            ),
                          )
                        }
                      >
                        −
                      </button>
                      <input
                        type="number"
                        min="0"
                        inputMode="numeric"
                        value={it.grText}
                        onChange={(e) =>
                          setPlan((prev) =>
                            prev.map((x, j) => (j === i ? resizePlan(x, e.target.value) : x)),
                          )
                        }
                      />
                      <span>g</span>
                      <button
                        type="button"
                        aria-label="Mais 10 g"
                        onClick={() =>
                          setPlan((prev) =>
                            prev.map((x, j) => (j === i ? resizePlan(x, String(x.gr + 10)) : x)),
                          )
                        }
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <small>
                    {approxUnits > 0 && it.medida
                      ? `≈ ${String(approxUnits).replace('.', ',')} × ${it.medida} (${it.medida_g} g) · `
                      : ''}
                    {it.kcal} kcal · P {f1(it.p)} · C {f1(it.c)} · G {f1(it.g)}
                  </small>
                </div>
              );
            })}
            {plan.length > 0 && (
              <>
                <div className="planTotal">
                  Total da sugestão: {planTotals.kcal} kcal · P {f1(planTotals.p)}g · C{' '}
                  {f1(planTotals.c)}g · G {f1(planTotals.g)}g
                </div>
                <div className="planActions">
                  <input
                    placeholder="Ex.: mais proteína, menos arroz"
                    value={adjustment}
                    onChange={(e) => setAdjustment(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && adjustment.trim()) suggest(adjustment);
                    }}
                  />
                  <button
                    type="button"
                    className="secondary"
                    disabled={suggesting || !adjustment.trim()}
                    onClick={() => suggest(adjustment)}
                  >
                    Ajustar
                  </button>
                </div>
                <div className="formRow">
                  <select value={planType} onChange={(e) => setPlanType(e.target.value)}>
                    {mealTypes.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                  <button type="button" className="primary" onClick={addPlan}>
                    Adicionar ao diário
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setPlan([]);
                      setPlanMsg('');
                    }}
                  >
                    Descartar
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </section>

      <section className="card totals">
        <div className="metric">
          <strong>{totals.kcal}</strong>
          <span>kcal</span>
        </div>
        <div className="metric protein">
          <strong>{f1(totals.p)}g</strong>
          <span>Proteína</span>
        </div>
        <div className="metric carbs">
          <strong>{f1(totals.c)}g</strong>
          <span>Carboidrato</span>
        </div>
        <div className="metric fats">
          <strong>{f1(totals.g)}g</strong>
          <span>Gordura</span>
        </div>
      </section>

      <section className="card meals">
        <div className="sectionHead">
          <div>
            <div className="eyebrow">DIÁRIO</div>
            <h2>{isToday ? 'Refeições de hoje' : 'Refeições do dia'}</h2>
          </div>
          <span className="count">
            {dayLoading
              ? 'Carregando…'
              : `${entries.length} ${entries.length === 1 ? 'refeição' : 'refeições'}`}
          </span>
        </div>
        {!dayLoading && entries.length === 0 ? (
          <div className="empty">
            <Utensils size={24} />
            <p>Nada registrado neste dia.</p>
            <small>Use o campo acima para adicionar sua primeira refeição.</small>
          </div>
        ) : (
          entries.map((m) => {
            const mealTot = total(m.itens);
            return (
              <article className="meal" key={m.id}>
                {editing === m.id && draft ? (
                  <div className="editMeal">
                    <input
                      value={draft.txt}
                      onChange={(e) => setDraft({ ...draft, txt: e.target.value })}
                      placeholder="Descrição da refeição"
                    />
                    <div className="formRow" style={{ marginTop: 0 }}>
                      <select
                        value={draft.tipo}
                        onChange={(e) => setDraft({ ...draft, tipo: e.target.value })}
                      >
                        {mealTypes.map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="secondary"
                        disabled={recalculating || !draft.txt.trim()}
                        onClick={recalculateDraft}
                      >
                        {recalculating ? (
                          <Loader2 size={14} className="spin" />
                        ) : (
                          <RefreshCw size={14} />
                        )}
                        {recalculating ? 'Recalculando…' : 'Recalcular com IA'}
                      </button>
                    </div>
                    {draft.itens.map((it, i) => (
                      <div className="editItem" key={i}>
                        <div className="editItemTop">
                          <input
                            value={it.nome}
                            onChange={(e) => updateDraftName(i, e.target.value)}
                          />
                          <button
                            type="button"
                            className="dangerIcon"
                            aria-label="Remover alimento"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                itens: draft.itens.filter((_, j) => j !== i),
                              })
                            }
                          >
                            <X size={16} />
                          </button>
                        </div>
                        <div className="gramControl">
                          <button
                            type="button"
                            aria-label="Menos 10 g"
                            onClick={() =>
                              updateDraftGrams(i, String(Math.max(0, it.gr - 10)))
                            }
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min="0"
                            inputMode="numeric"
                            value={it.grText}
                            onChange={(e) => updateDraftGrams(i, e.target.value)}
                          />
                          <span>g</span>
                          <button
                            type="button"
                            aria-label="Mais 10 g"
                            onClick={() => updateDraftGrams(i, String(it.gr + 10))}
                          >
                            +
                          </button>
                        </div>
                        <div className="macroInputs">
                          {(['kcal', 'p', 'c', 'g'] as const).map((f) => (
                            <label key={f}>
                              {f.toUpperCase()}
                              {it.isManual ? (
                                <input
                                  type="number"
                                  min="0"
                                  step={f === 'kcal' ? '1' : '0.1'}
                                  inputMode="decimal"
                                  value={it[f]}
                                  onChange={(e) => updateManualMacro(i, f, e.target.value)}
                                />
                              ) : (
                                <input
                                  type="text"
                                  value={f === 'kcal' ? it.kcal : f1(it[f])}
                                  readOnly
                                  disabled
                                />
                              )}
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          itens: [
                            ...draft.itens,
                            {
                              nome: 'Novo alimento',
                              qtd: '100 g',
                              gr: 100,
                              grText: '100',
                              kcal: 0,
                              p: 0,
                              c: 0,
                              g: 0,
                              baseGr: 100,
                              baseKcal: 0,
                              baseP: 0,
                              baseC: 0,
                              baseG: 0,
                              isManual: true,
                            },
                          ],
                        })
                      }
                    >
                      <Plus size={15} /> Adicionar alimento manual
                    </button>
                    {editMsg && <p className={`status ${editErr ? 'err' : ''}`}>{editMsg}</p>}
                    <div className="formRow">
                      <button type="button" className="primary" onClick={saveDraft}>
                        <Check size={15} /> Salvar
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => {
                          setEditing(null);
                          setDraft(null);
                          setEditMsg('');
                        }}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="mealHeader">
                      <div>
                        <span className="mealType">{m.tipo || 'Refeição'}</span>
                        <strong>{m.hora}</strong>
                      </div>
                      <div className="mealButtons">
                        <button
                          type="button"
                          className="iconBtn small"
                          onClick={() => startEdit(m)}
                          aria-label="Editar"
                        >
                          <Pencil size={15} />
                        </button>
                        {confirmDeleteId === m.id ? (
                          <button
                            type="button"
                            className="confirmBtn"
                            onClick={() => requestDelete(m.id)}
                          >
                            Confirmar?
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="iconBtn small dangerIcon"
                            onClick={() => requestDelete(m.id)}
                            aria-label="Apagar"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="mealDesc">{m.txt}</p>
                    {m.itens.map((it, i) => (
                      <div className="foodLine" key={i}>
                        <span>
                          {it.nome}
                          {it.qtd ? ` (${it.qtd})` : ''}
                        </span>
                        <small>
                          {it.kcal} kcal · P{f1(it.p)} C{f1(it.c)} G{f1(it.g)}
                        </small>
                      </div>
                    ))}
                    <div className="mealTotal">
                      Refeição: {mealTot.kcal} kcal · P {f1(mealTot.p)}g · C {f1(mealTot.c)}g · G{' '}
                      {f1(mealTot.g)}g
                    </div>
                  </>
                )}
              </article>
            );
          })
        )}
      </section>

      <footer className="foot">
        Dados sincronizados na sua conta · Estimativas nutricionais aproximadas.
      </footer>
    </main>
  );
}

function Goal({
  label,
  kind,
  value,
  goal,
  unit,
}: {
  label: string;
  kind: 'kcal' | 'protein';
  value: number;
  goal: number;
  unit: string;
}) {
  const safeGoal = goal || 1;
  const pct = Math.round((value / safeGoal) * 100);
  const rawDiff = goal - value;
  const absDiff =
    kind === 'protein' ? r1(Math.abs(rawDiff)) : Math.round(Math.abs(rawDiff));
  const valueText = kind === 'protein' ? f1(value) : String(Math.round(value));
  const diffText = kind === 'protein' ? f1(absDiff) : String(absDiff);
  const barState =
    kind === 'protein' ? (value >= safeGoal ? 'ok' : '') : pct > 100 ? 'over' : '';

  return (
    <div className="goal">
      <div className="goalLabel">
        <strong>{label}</strong>
        <span>
          {valueText} / {goal} {unit}
        </span>
      </div>
      <div
        className={`bar ${kind} ${barState}`}
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <i style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
      <small>
        {pct}% ·{' '}
        {rawDiff >= 0
          ? `faltam ${diffText} ${unit}`
          : kind === 'protein'
            ? `meta batida (+${diffText} ${unit})`
            : `excedeu ${diffText} ${unit}`}
      </small>
    </div>
  );
}
