import { useRef, useState } from 'react';
import * as m from 'motion/react-m';
import { AnimatePresence, LayoutGroup } from 'motion/react';
import { Button, IconButton, Slider } from '@/components/ui';
import { HeartIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon, ChevronDownIcon, ShuffleIcon, RepeatIcon } from '@/components/Icons';
import { DURATION } from '@/utils/motion';
import { SPRING, PRESS_SCALE, Stagger, StaggerItem, IconMorph, SkeletonSwap, motionSet, pop, sheet, fade, useReducedMotionPref, useMotionTokens } from '@/motion';
import { Section, Sub } from './Foundations';

const SPRINGS: { id: keyof typeof SPRING; use: string }[] = [
  { id: 'snappy', use: 'Presses, toggles, the active pill, icon morphs' },
  { id: 'smooth', use: 'Sheets, drawers, pages, shared elements (mini player → Now Playing, tile → album)' },
  { id: 'gentle', use: 'Parallax, lyrics following the song, slow soft moves' },
];

const CLASSES = ['compact', 'medium', 'expanded', 'large'] as const;

const DURATIONS = Object.entries(DURATION) as [keyof typeof DURATION, number][];

const STAGGER_ITEMS = ['Morning acoustic', 'Telugu hits', 'Lo-fi focus', 'Road trip', 'Late night', 'Devotional'];

export function MotionSection() {
  const [run, setRun] = useState(0);
  const springsRef = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(0);
  const [toast, setToast] = useState(false);
  const [menu, setMenu] = useState(false);
  const reduced = useReducedMotionPref();
  const tokens = useMotionTokens();
  const [playing, setPlaying] = useState(false);
  const [liked, setLiked] = useState(false);
  const [shuffled, setShuffled] = useState(false);
  const [loading, setLoading] = useState(false);

  return (
    <Section
      id="motion"
      title="Motion"
      lead="Motion (formerly Framer Motion) on three shared springs (snappy, smooth, gentle), loaded after first paint. No linear easing. Animate transform and opacity only; things leave faster than they arrive; nothing loops on its own. Reduced motion, from the OS or Settings, turns movement off."
    >
      <Sub title="Springs">
        <div className="vx-ds-springs" ref={springsRef}>
          {SPRINGS.map((s) => (
            <div key={s.id} className="vx-ds-spring">
              <div className="vx-ds-curve-meta"><strong>{s.id}</strong><span>{s.use}</span><code>{`${SPRING[s.id].visualDuration}s · bounce ${SPRING[s.id].bounce}`}</code></div>
              <div className="vx-ds-track">
                <m.span className="vx-ds-ball" animate={{ x: run }} transition={SPRING[s.id]} />
              </div>
            </div>
          ))}
        </div>
        <Button
          variant="tonal"
          size="sm"
          onClick={() => {
            const track = springsRef.current?.querySelector<HTMLElement>('.vx-ds-track');
            setRun((x) => (x ? 0 : Math.max(0, (track?.clientWidth ?? 0) - 28)));
          }}
        >
          {run ? 'Spring back' : 'Spring'}
        </Button>
      </Sub>
      <Sub title="Durations">
        <div className="vx-ds-durs">
          {DURATIONS.map(([k, ms]) => (
            <div key={k} className="vx-ds-dur"><code>--dur-{k}</code><span>{ms} ms</span></div>
          ))}
        </div>
      </Sub>
      <Sub title="By layout class">
        <table className="vx-ds-table">
          <thead><tr><th scope="col">Class</th><th scope="col">Stagger</th><th scope="col">Up to</th><th scope="col">Route travel</th><th scope="col">Parallax</th></tr></thead>
          <tbody>
            {CLASSES.map((c) => {
              const t = motionSet({ layout: c });
              return (
                <tr key={c} data-current={tokens.stagger.step === t.stagger.step && tokens.distance.route === t.distance.route ? '' : undefined}>
                  <th scope="row">{c}</th><td>{Math.round(t.stagger.step * 1000)} ms</td><td>{t.stagger.max} items</td><td>{t.distance.route} px</td><td>{t.parallax}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Sub>
      <Sub title="Icon morph and skeleton swap">
        <div className="vx-ds-row-demo">
          <IconButton label={playing ? 'Pause' : 'Play'} variant="solid" onClick={() => setPlaying((p) => !p)}>
            <IconMorph state={playing ? 'pause' : 'play'}>{playing ? <PauseIcon /> : <PlayIcon />}</IconMorph>
          </IconButton>
          <IconButton label={liked ? 'Unlike' : 'Like'} pressed={liked} onClick={() => setLiked((l) => !l)}>
            <IconMorph state={liked ? 'liked' : 'like'}><HeartIcon filled={liked} /></IconMorph>
          </IconButton>
          <IconButton label="Shuffle" pressed={shuffled} onClick={() => setShuffled((v) => !v)}>
            <IconMorph state={shuffled ? 'on' : 'off'}>{shuffled ? <ShuffleIcon filled /> : <ShuffleIcon />}</IconMorph>
          </IconButton>
          <Button variant="tonal" size="sm" onClick={() => setLoading((l) => !l)}>{loading ? 'Show content' : 'Show skeleton'}</Button>
        </div>
        <SkeletonSwap loading={loading} className="vx-ds-swapdemo" skeleton={<div className="vx-ds-swap-sk" />}>
          <div className="vx-ds-swap-content">Content takes the skeleton’s place without moving anything below it.</div>
        </SkeletonSwap>
      </Sub>
      <Sub title="Staggered reveal">
        <Stagger key={round} className="vx-ds-stagger" role="list">
          {STAGGER_ITEMS.map((t, i) => (
            <StaggerItem key={t} index={i} role="listitem" className="vx-ds-stagger-item">
              <span className="vx-ds-art" data-art={i % 6} aria-hidden />{t}
            </StaggerItem>
          ))}
        </Stagger>
        <Button variant="tonal" size="sm" onClick={() => setRound((r) => r + 1)}>Replay</Button>
      </Sub>
      <Sub title="Enter and exit">
        <div className="vx-ds-row-demo">
          <m.button type="button" className="vx-btn vx-btn--secondary vx-btn--sm" whileTap={{ scale: PRESS_SCALE }} transition={SPRING.snappy} onClick={() => setToast((t) => !t)} aria-pressed={toast}>
            {toast ? 'Hide toast' : 'Show toast'}
          </m.button>
          <div className="vx-ds-menu-wrap">
            <Button variant="secondary" size="sm" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>Menu</Button>
            <AnimatePresence>
              {menu && (
                <m.ul key="menu" className="vx-ds-menu" variants={pop} initial="hidden" animate="shown" exit="gone" aria-label="Demo menu">
                  {['Play next', 'Add to playlist', 'Share'].map((t) => <li key={t}>{t}</li>)}
                </m.ul>
              )}
            </AnimatePresence>
          </div>
        </div>
        <div className="vx-ds-toast-stage" aria-live="polite">
          <AnimatePresence>
            {toast && (
              <m.div key="toast" className="vx-ds-toast" variants={pop} initial="hidden" animate="shown" exit="gone">
                Added to Liked songs
              </m.div>
            )}
          </AnimatePresence>
        </div>
        {reduced && <p className="vx-ds-note">Reduced motion is on: things appear and go without moving.</p>}
      </Sub>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Mini player → Now Playing: one shared-element move (layoutId).
// ---------------------------------------------------------------------------

function fmt(s: number) {
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

export function PlayerDemo() {
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [liked, setLiked] = useState(false);
  const [pos, setPos] = useState(74);

  const heart = (
    <m.span key={String(liked)} initial={{ scale: liked ? 0.6 : 1 }} animate={{ scale: 1 }} transition={SPRING.bouncy} className="vx-ds-heart">
      <HeartIcon filled={liked} />
    </m.span>
  );

  return (
    <Section id="player" title="Player" lead="The mini player opens into Now Playing as one continuous move: the artwork and the title travel (layoutId), the rest slides up as a sheet.">
      <div className="vx-ds-stage">
        <LayoutGroup>
          {!open && (
            <m.div layout className="vx-ds-mini vx-mat-chrome">
              <button type="button" className="vx-ds-mini-open" onClick={() => setOpen(true)} aria-label="Open Now Playing">
                <m.span layoutId="ds-art" className="vx-ds-art" data-art={1} aria-hidden transition={SPRING.gentle} />
                <span className="vx-ds-mini-text">
                  <m.strong layoutId="ds-title" transition={SPRING.gentle}>Hridayam</m.strong>
                  <span>Hesham Abdul Wahab</span>
                </span>
              </button>
              <IconButton label={liked ? 'Unlike' : 'Like'} pressed={liked} onClick={() => setLiked((l) => !l)} className="vx-ds-like">{heart}</IconButton>
              <IconButton label={playing ? 'Pause' : 'Play'} variant="solid" onClick={() => setPlaying((p) => !p)}>
                {playing ? <PauseIcon /> : <PlayIcon />}
              </IconButton>
              <span className="vx-ds-mini-progress" style={{ ['--p' as string]: `${(pos / 222) * 100}%` }} aria-hidden />
            </m.div>
          )}
          <AnimatePresence>
            {open && (
              <m.div key="full" className="vx-ds-full" role="region" aria-label="Now Playing" variants={fade} initial="hidden" animate="shown" exit="gone">
                <div className="vx-ds-full-bg" aria-hidden />
                <div className="vx-ds-full-top">
                  <IconButton label="Close Now Playing" variant="tonal" size="sm" onClick={() => setOpen(false)}><ChevronDownIcon /></IconButton>
                  <span className="vx-ds-overline">Playing from Malayalam Hits</span>
                  <span className="w-9" />
                </div>
                <m.span layoutId="ds-art" className="vx-ds-art vx-ds-art--xl" data-art={1} aria-hidden transition={SPRING.gentle} />
                <m.div variants={sheet} initial="hidden" animate="shown" exit="gone" className="vx-ds-full-sheet">
                  <div className="vx-ds-full-meta">
                    <div className="min-w-0">
                      <m.strong layoutId="ds-title" transition={SPRING.gentle}>Hridayam</m.strong>
                      <span>Hesham Abdul Wahab</span>
                    </div>
                    <IconButton label={liked ? 'Unlike' : 'Like'} pressed={liked} onClick={() => setLiked((l) => !l)} className="vx-ds-like">{heart}</IconButton>
                  </div>
                  <div className="vx-ds-seek">
                    <Slider label="Position" value={pos} max={222} onChange={setPos} format={fmt} className="vx-ds-seek-slider" />
                    <div className="vx-ds-seek-times" aria-hidden><span>{fmt(pos)}</span><span>-{fmt(222 - pos)}</span></div>
                  </div>
                  <div className="vx-ds-controls">
                    <IconButton label="Shuffle"><ShuffleIcon /></IconButton>
                    <IconButton label="Previous" size="lg"><PrevIcon /></IconButton>
                    <IconButton label={playing ? 'Pause' : 'Play'} variant="solid" size="xl" onClick={() => setPlaying((p) => !p)}>
                      {playing ? <PauseIcon /> : <PlayIcon />}
                    </IconButton>
                    <IconButton label="Next" size="lg"><NextIcon /></IconButton>
                    <IconButton label="Repeat"><RepeatIcon /></IconButton>
                  </div>
                </m.div>
              </m.div>
            )}
          </AnimatePresence>
        </LayoutGroup>
      </div>
    </Section>
  );
}
