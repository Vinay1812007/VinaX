/**
 * VinaX AI replies — the JSON in `questions` and `quiz` blocks. Model output
 * is untrusted: it is parsed (never run), every field is checked and
 * capped, and anything that does not parse shows as plain code.
 */
import { createContext } from 'react';

/** What a block in a reply may do: answer (the latest reply only), and whether the reply is still being written. */
export interface ReplyActions {
  live: boolean;
  answer?(text: string): void;
}
export const ReplyActionsContext = createContext<ReplyActions>({ live: false });

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** JSON a model wrote: trailing commas forgiven, and an object holding the list unwrapped. */
export function parseBlockJson(text: string): unknown[] | null {
  const raw = text.trim();
  if (!raw) return null;
  let v: unknown;
  try { v = JSON.parse(raw); } catch {
    try { v = JSON.parse(raw.replace(/,\s*([\]}])/g, '$1')); } catch { return null; }
  }
  if (Array.isArray(v)) return v;
  if (v && typeof v === 'object') {
    const list = Object.values(v as Record<string, unknown>).find(Array.isArray);
    return list ? (list as unknown[]) : [v];
  }
  return null;
}

export interface Question { question: string; options: string[] }
export interface QuizItem { question: string; options: string[]; answer: number; explanation: string }

export function toQuestions(list: unknown[] | null): Question[] {
  return (list ?? []).slice(0, 5).flatMap((q) => {
    const o = q as { question?: unknown; options?: unknown };
    const question = str(o?.question, 300);
    const options = Array.isArray(o?.options) ? o.options.map((x) => str(x, 140)).filter(Boolean).slice(0, 8) : [];
    return question ? [{ question, options }] : [];
  });
}

/** Which option is right: the answer's text, its letter ("B", "b)") or its index. -1 when it cannot be told. */
export function answerIndex(options: string[], answer: unknown): number {
  if (typeof answer === 'number' && Number.isInteger(answer)) return answer >= 0 && answer < options.length ? answer : -1;
  const a = str(answer, 300).toLowerCase();
  if (!a) return -1;
  const exact = options.findIndex((o) => o.toLowerCase() === a);
  if (exact >= 0) return exact;
  const letter = /^([a-h])[).:]?$/.exec(a) ?? /^([a-h])[).:]\s/.exec(a);
  if (letter) {
    const i = letter[1].charCodeAt(0) - 97;
    if (i < options.length) return i;
  }
  return options.findIndex((o) => o.toLowerCase().includes(a) || a.includes(o.toLowerCase()));
}

export function toQuiz(list: unknown[] | null): QuizItem[] {
  return (list ?? []).slice(0, 30).flatMap((q) => {
    const o = q as { question?: unknown; options?: unknown; answer?: unknown; explanation?: unknown };
    const question = str(o?.question, 400);
    const options = Array.isArray(o?.options) ? o.options.map((x) => str(x, 200)).filter(Boolean).slice(0, 8) : [];
    if (!question || options.length < 2) return [];
    return [{ question, options, answer: answerIndex(options, o?.answer), explanation: str(o?.explanation, 900) }];
  });
}

/** The answers as the next message: one answer alone, or "Question — answer" lines. */
export function answersText(questions: Question[], value: (i: number) => string): string {
  if (questions.length === 1) return value(0).trim();
  return questions.flatMap((q, i) => (value(i).trim() ? [`${q.question} — ${value(i).trim()}`] : [])).join('\n');
}
