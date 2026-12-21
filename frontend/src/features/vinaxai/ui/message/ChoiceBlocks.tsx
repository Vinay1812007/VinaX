/**
 * VinaX AI replies — the two blocks you answer by tapping:
 *   questions: up to five clarifying questions with choices; the answers go
 *              back as your next message (only on the latest reply);
 *   quiz:      one question at a time, the right answer and why after each
 *              pick, a score at the end.
 */
import { useContext, useId, useMemo, useState, type ReactNode } from 'react';
import { CheckIcon, RetryIcon, XIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { CodeBlock } from './CodeBlock';
import { answersText, parseBlockJson, ReplyActionsContext, toQuestions, toQuiz } from './blocks';

const LETTERS = 'ABCDEFGH';

function Writing({ what }: { what: string }): ReactNode {
  return <div className="axm-card is-writing" role="status"><span className="axm-shimmer">{what}</span></div>;
}

export function QuestionsBlock({ text }: { text: string }): ReactNode {
  const t = useT();
  const { live, answer } = useContext(ReplyActionsContext);
  const questions = useMemo(() => toQuestions(parseBlockJson(text)), [text]);
  const [picked, setPicked] = useState<Record<number, string>>({});
  const [other, setOther] = useState<Record<number, string>>({});
  const [sent, setSent] = useState(false);
  const uid = useId();
  if (!questions.length) return live ? <Writing what={t('Writing a few questions')} /> : <CodeBlock code={text} lang="json" />;
  const can = !!answer && !sent && !live;
  const valueOf = (i: number) => (other[i]?.trim() || picked[i] || '').trim();
  const answered = questions.filter((_, i) => valueOf(i)).length;
  const submit = (override?: Record<number, string>) => {
    const text = answersText(questions, (i) => override?.[i] ?? valueOf(i));
    if (!answer || !text) return;
    setSent(true);
    answer(text);
  };
  const choose = (i: number, opt: string) => {
    if (!can) return;
    setPicked((p) => ({ ...p, [i]: opt }));
    setOther((o) => ({ ...o, [i]: '' }));
    // One question: a tap is the answer.
    if (questions.length === 1) submit({ 0: opt });
  };
  return (
    <div className={`axm-card axm-questions${sent ? ' is-sent' : ''}`} role="group" aria-label={t('Questions from VinaX AI')}>
      {questions.map((q, i) => (
        <div key={i} className="axm-q" role="group" aria-labelledby={`${uid}-q${i}`}>
          <p className="axm-q-title" id={`${uid}-q${i}`}>{q.question}</p>
          <div className="axm-q-options">
            {q.options.map((opt) => {
              const on = picked[i] === opt && !other[i]?.trim();
              return (
                <button key={opt} type="button" className={`axm-opt${on ? ' is-on' : ''}`} disabled={!can} aria-pressed={on} onClick={() => choose(i, opt)}>
                  {on && <CheckIcon className="ax-ico-xs" />}{opt}
                </button>
              );
            })}
          </div>
          {can && (
            <input
              className="axm-q-other"
              value={other[i] ?? ''}
              placeholder={q.options.length ? t('Or type your own answer') : t('Type your answer')}
              aria-label={t('Your answer to: {q}', { q: q.question })}
              onChange={(e) => setOther((o) => ({ ...o, [i]: e.target.value }))}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
            />
          )}
        </div>
      ))}
      {can && (questions.length > 1 || !!other[0]?.trim() || !questions[0].options.length) && (
        <div className="axm-q-foot">
          <span className="axm-meta">{t('{n} of {total} answered', { n: answered, total: questions.length })}</span>
          <button type="button" className="ax-chip is-primary" disabled={!answered} onClick={() => submit()}>{t('Send answers')}</button>
        </div>
      )}
      {sent && <p className="axm-meta" role="status"><CheckIcon className="ax-ico-xs" /> {t('Answers sent')}</p>}
    </div>
  );
}

export function QuizBlock({ text }: { text: string }): ReactNode {
  const t = useT();
  const { live } = useContext(ReplyActionsContext);
  const items = useMemo(() => toQuiz(parseBlockJson(text)), [text]);
  const [at, setAt] = useState(0);
  const [picks, setPicks] = useState<number[]>([]);
  if (live) return <Writing what={t('Writing the quiz')} />;
  if (!items.length) return <CodeBlock code={text} lang="json" />;
  if (at >= items.length) {
    const score = picks.reduce((n, p, i) => n + (items[i] && p === items[i].answer ? 1 : 0), 0);
    return (
      <div className="axm-card axm-quiz" role="group" aria-label={t('Quiz result')}>
        <p className="axm-quiz-score">{t('You got {n} of {total}', { n: score, total: items.length })}</p>
        <ol className="axm-quiz-review">
          {items.map((q, i) => (
            <li key={i} className={picks[i] === q.answer ? 'is-right' : 'is-wrong'}>
              {picks[i] === q.answer ? <CheckIcon className="ax-ico-xs" /> : <XIcon className="ax-ico-xs" />}
              <span>{q.question}{q.answer >= 0 && picks[i] !== q.answer && <em> — {q.options[q.answer]}</em>}</span>
            </li>
          ))}
        </ol>
        <button type="button" className="ax-chip" onClick={() => { setPicks([]); setAt(0); }}><RetryIcon className="ax-ico-xs" />{t('Try again')}</button>
      </div>
    );
  }
  const q = items[at];
  const pick = picks[at];
  const answered = pick != null;
  return (
    <div className="axm-card axm-quiz" role="group" aria-label={t('Question {n} of {total}', { n: at + 1, total: items.length })}>
      <p className="axm-meta">{t('Question {n} of {total}', { n: at + 1, total: items.length })}</p>
      <p className="axm-q-title">{q.question}</p>
      <div className="axm-quiz-options">
        {q.options.map((opt, i) => {
          const state = !answered ? '' : i === q.answer ? ' is-right' : i === pick ? ' is-wrong' : ' is-dim';
          return (
            <button key={i} type="button" className={`axm-opt axm-quiz-opt${state}`} disabled={answered} aria-pressed={pick === i}
              onClick={() => setPicks((p) => { const n = [...p]; n[at] = i; return n; })}>
              <span className="axm-quiz-letter" aria-hidden="true">{LETTERS[i]}</span><span>{opt}</span>
            </button>
          );
        })}
      </div>
      {answered && (
        <p className="axm-quiz-why" role="status">
          <strong>{q.answer < 0 ? t('Answer noted.') : pick === q.answer ? t('Correct.') : t('Not quite. The answer is {letter}.', { letter: LETTERS[q.answer] })}</strong>
          {q.explanation && <span> {q.explanation}</span>}
        </p>
      )}
      {answered && (
        <div className="axm-q-foot">
          <button type="button" className="ax-chip is-primary" onClick={() => setAt(at + 1)}>{at + 1 < items.length ? t('Next question') : t('See your score')}</button>
        </div>
      )}
    </div>
  );
}
