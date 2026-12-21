/**
 * VinaX AI — scheduled tasks (/vinaxai/tasks): "every morning at 8, give me
 * the cricket news". Each run's answer lands in the task's chat and, where
 * notifications are allowed, on the person's phone. At most three; the
 * owner switches the feature on (backend _lib/ai/tasks.ts).
 */
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAction } from '../useAction';
import { ClockIcon, PlusIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { AiError } from '../../engine/api';
import { Skeleton, StateView } from '../StateView';
import { addTask, deleteTask, deviceZone, listTasks, patchTask, TASKS_KEY, type AiTask, type TaskKind, type TaskSchedule, type TasksList } from './tasksApi';
import '@/styles/pages/vinaxai-tasks.css';

type T = ReturnType<typeof useT>;

const pad = (n: number): string => String(n).padStart(2, '0');
const todayIso = (): string => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/** A weekday's name in the page's language (0 = Sunday). */
export function weekdayName(day: number, locale?: string): string {
  // 2023-01-01 was a Sunday.
  return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + day)));
}

/** "Every day at 08:00", "Every Monday at 21:30", "Once on 5 Jan at 09:15". */
export function scheduleText(s: TaskSchedule, t: T): string {
  if (s.kind === 'weekly') return t('Every {day} at {time}', { day: weekdayName(s.weekday ?? 0), time: s.time });
  if (s.kind === 'once') {
    const [y, m, d] = (s.date ?? '').split('-').map(Number);
    const date = Number.isFinite(y) ? new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d))) : s.date ?? '';
    return t('Once on {date} at {time}', { date, time: s.time });
  }
  return t('Every day at {time}', { time: s.time });
}

const when = (iso: string): string => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

function errorText(e: unknown, t: T): string {
  const code = e instanceof AiError ? e.code : '';
  if (code === 'bad_title') return t('Give the task a title.');
  if (code === 'bad_prompt') return t('Say what the task should do.');
  if (code === 'bad_schedule') return t('Pick a time that is still ahead.');
  if (code === 'too_many') return t('You already have as many tasks as you can keep.');
  if (code === 'tasks_off') return t('Scheduled tasks are off');
  if (code === 'rate_limited') return t('Too many changes at once. Try again in a minute.');
  return t('This didn’t save. Try again.');
}

function TaskForm({ onDone }: { onDone: () => void }): ReactNode {
  const t = useT();
  const id = useId();
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [kind, setKind] = useState<TaskKind>('daily');
  const [time, setTime] = useState('08:00');
  const [weekday, setWeekday] = useState(new Date().getDay());
  const [date, setDate] = useState(todayIso());
  const add = useAction({
    mutationFn: () => addTask({ title: title.trim(), prompt: prompt.trim(), schedule: { kind, time, tz: deviceZone(), ...(kind === 'weekly' ? { weekday } : {}), ...(kind === 'once' ? { date } : {}) } }),
    onSuccess: ({ task }) => {
      qc.setQueryData<TasksList>(TASKS_KEY, (old) => (old ? { ...old, items: [...old.items, task] } : old));
      void qc.invalidateQueries({ queryKey: TASKS_KEY });
      onDone();
    },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (!add.isPending) add.mutate(); };
  return (
    <form className="axt-form" onSubmit={submit} aria-labelledby={`${id}-h`}>
      <h2 className="axt-form-title" id={`${id}-h`}>{t('New task')}</h2>
      <div className="axt-field">
        <label htmlFor={`${id}-title`}>{t('Title')}</label>
        <input id={`${id}-title`} className="axt-input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required autoFocus />
      </div>
      <div className="axt-field">
        <label htmlFor={`${id}-prompt`}>{t('What should VinaX AI do?')}</label>
        <textarea id={`${id}-prompt`} className="axt-input axt-textarea" value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={2000} rows={3} required />
      </div>
      <div className="axt-when">
        <div className="axt-field">
          <label htmlFor={`${id}-kind`}>{t('Repeat')}</label>
          <select id={`${id}-kind`} className="axt-input" value={kind} onChange={(e) => setKind(e.target.value as TaskKind)}>
            <option value="daily">{t('Every day')}</option>
            <option value="weekly">{t('Every week')}</option>
            <option value="once">{t('Once')}</option>
          </select>
        </div>
        {kind === 'weekly' && (
          <div className="axt-field">
            <label htmlFor={`${id}-day`}>{t('Day')}</label>
            <select id={`${id}-day`} className="axt-input" value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={d}>{weekdayName(d)}</option>)}
            </select>
          </div>
        )}
        {kind === 'once' && (
          <div className="axt-field">
            <label htmlFor={`${id}-date`}>{t('Date')}</label>
            <input id={`${id}-date`} className="axt-input" type="date" value={date} min={todayIso()} onChange={(e) => setDate(e.target.value)} required />
          </div>
        )}
        <div className="axt-field">
          <label htmlFor={`${id}-time`}>{t('Time')}</label>
          <input id={`${id}-time`} className="axt-input" type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
        </div>
      </div>
      {add.isError && <p className="axt-error" role="alert">{errorText(add.error, t)}</p>}
      <div className="axt-actions">
        <button type="button" className="ax-chip" onClick={onDone}>{t('Cancel')}</button>
        <button type="submit" className="ax-chip is-primary" disabled={add.isPending}>{t('Save task')}</button>
      </div>
    </form>
  );
}

function TaskRow({ task }: { task: AiTask }): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const replace = (next: AiTask | null) => qc.setQueryData<TasksList>(TASKS_KEY, (old) => (old ? { ...old, items: next ? old.items.map((x) => (x.id === task.id ? next : x)) : old.items.filter((x) => x.id !== task.id) } : old));
  const toggle = useAction({ mutationFn: () => patchTask(task.id, { enabled: !task.enabled }), onSuccess: ({ task: next }) => replace(next) });
  const remove = useAction({ mutationFn: () => deleteTask(task.id), onSuccess: () => replace(null) });
  const failed = toggle.error ?? remove.error;
  return (
    <li className="axt-task">
      <div className="axt-task-main">
        <p className="axt-task-title">{task.title}</p>
        <p className="axt-task-meta">
          <span>{scheduleText(task.schedule, t)}</span>
          <span>{task.enabled && task.nextRunAt ? t('Next run {when}', { when: when(task.nextRunAt) }) : t('Paused')}</span>
          {task.lastStatus === 'error' && <span className="axt-warn">{t('The last run didn’t finish')}</span>}
          {task.lastStatus === 'ok' && task.lastRunAt && <span>{t('Last run {when}', { when: when(task.lastRunAt) })}</span>}
        </p>
        <p className="axt-task-prompt">{task.prompt}</p>
        {failed && <p className="axt-error" role="alert">{errorText(failed, t)}</p>}
      </div>
      <div className="axt-task-actions">
        {task.conversationId && <Link className="ax-chip" to={`/vinaxai/c/${task.conversationId}`}>{t('Open chat')}</Link>}
        <button type="button" className="ax-chip" onClick={() => toggle.mutate()} disabled={toggle.isPending} aria-label={task.enabled ? t('Pause “{title}”', { title: task.title }) : t('Resume “{title}”', { title: task.title })}>
          {task.enabled ? t('Pause') : t('Resume')}
        </button>
        <button type="button" className="ax-chip axt-danger" onClick={() => remove.mutate()} disabled={remove.isPending} aria-label={t('Delete “{title}”', { title: task.title })}>{t('Delete')}</button>
      </div>
    </li>
  );
}

export function TasksPage(): ReactNode {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const list = useQuery({ queryKey: TASKS_KEY, queryFn: listTasks, staleTime: 15_000, retry: (n, e) => !(e instanceof AiError && e.status < 500) && n < 1 });
  const data = list.data;
  const items = Array.isArray(data?.items) ? data.items : [];
  const full = !!data && items.length >= data.max;
  let content: ReactNode;
  if (list.isPending) content = <Skeleton shape="list" />;
  else if (list.isError && list.error instanceof AiError && list.error.code === 'ai_disabled') content = <StateView level={2} kind="off" title={t('VinaX AI is switched off for now')} body={t('It will be back soon. Your music keeps playing.')} />;
  else if (list.isError && list.error instanceof AiError && list.error.status === 429) content = <StateView level={2} kind="error" title={t('Too many requests just now')} body={t('Wait a minute, then try again.')} action={<button type="button" className="ax-chip is-primary" onClick={() => void list.refetch()}>{t('Try again')}</button>} />;
  else if (list.isError) content = <StateView level={2} kind="error" title={t('Tasks didn’t load.')} action={<button type="button" className="ax-chip is-primary" onClick={() => void list.refetch()}>{t('Try again')}</button>} />;
  else {
    content = (
      <>
        {!data!.enabled && <StateView level={2} kind="off" title={t('Scheduled tasks are off')} body={t('VinaX hasn’t switched scheduled tasks on yet. Any tasks you have are kept.')} />}
        {data!.enabled && (adding ? <TaskForm onDone={() => setAdding(false)} /> : (
          <div className="axt-top">
            <button type="button" className="ax-chip is-primary" onClick={() => setAdding(true)} disabled={full}><PlusIcon className="ax-ico-sm" />{t('New task')}</button>
            {full && <p className="axt-note">{t('You have {max} tasks, the most you can keep. Delete one to add another.', { max: String(data!.max) })}</p>}
          </div>
        ))}
        {items.length ? (
          <ul className="axt-list">{items.map((task) => <TaskRow key={task.id} task={task} />)}</ul>
        ) : data!.enabled && !adding ? (
          <StateView level={2} kind="empty" title={t('No tasks yet')} body={t('Ask VinaX AI to do something on a schedule, like a news summary every morning. Each answer lands in a chat, with a notification if you allow them.')} />
        ) : null}
      </>
    );
  }
  return (
    <div className="ax-page">
      <section className="ax-page-inner" aria-labelledby="ax-tasks-title">
        <h1 className="ax-page-title axt-title" id="ax-tasks-title"><ClockIcon className="ax-ico" />{t('Tasks')}</h1>
        {content}
      </section>
    </div>
  );
}
