import * as m from 'motion/react-m';
import { IconButton } from '@/components/ui';
import { PlayIcon } from '@/components/Icons';
import { CountUp, DEFAULT_MOTION, PRESS_SCALE, Reveal, SPRING, Stagger, StaggerItem, tween } from '@/motion';

/** A chart line draws in on the page-change duration. */
const DRAW = tween(DEFAULT_MOTION, 'page', 'enter');
import { Section } from './Foundations';

/**
 * One system, three flavours. The same tokens, type, shapes
 * and springs, tuned per surface:
 * - the listener app is expressive: glass over blue light, artwork is big;
 * - VinaX AI is calm: no light behind it, neutral surfaces, the accent only on send;
 * - the owner console is dense: tight spacing, no glass, numbers first.
 */

const MIXES = [
  { title: 'Daily Mix 1', sub: 'Anirudh, Thaman S', art: 1 },
  { title: 'Telugu hits', sub: 'Updated today', art: 4 },
  { title: 'Lo-fi focus', sub: '50 songs', art: 2 },
];

// A week of plays, for the console sparkline.
const WEEK = [42, 48, 45, 61, 58, 72, 80];

function sparkPaths(values: number[], w = 240, h = 56): [string, string] {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 4 - ((v - min) / (max - min || 1)) * (h - 8)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return [line, `${line} L${w} ${h} L0 ${h} Z`];
}

export function FlavoursSection() {
  const [line, area] = sparkPaths(WEEK);
  return (
    <Section id="flavours" title="Three flavours" lead="One design system everywhere. The music app is expressive, VinaX AI is calm and text-first, and the owner console is dense and data-first.">
      <div className="vx-ds-flavours">
        <article className="vx-ds-flavour vx-ds-flavour--user" aria-label="Music app flavour">
          <header>
            <strong>Music app</strong>
            <span>Expressive: glass over blue light, big artwork, springy</span>
          </header>
          <Stagger className="vx-ds-fl-cards">
            {MIXES.map((mix, i) => (
              <StaggerItem key={mix.title} index={i}>
                <m.button type="button" className="vx-ds-fl-card" whileHover={{ y: -3 }} whileTap={{ scale: PRESS_SCALE }} transition={SPRING.snappy}>
                  <span className="vx-ds-art vx-ds-art--fill" data-art={mix.art} aria-hidden />
                  <strong>{mix.title}</strong>
                  <span>{mix.sub}</span>
                </m.button>
              </StaggerItem>
            ))}
          </Stagger>
          <div className="vx-ds-row-demo">
            <IconButton label="Play Daily Mix 1" variant="solid" size="lg"><PlayIcon /></IconButton>
          </div>
        </article>

        <article className="vx-ds-flavour vx-ds-flavour--ai" aria-label="VinaX AI flavour">
          <header>
            <strong>VinaX AI</strong>
            <span>Calm: text first, the accent only on send</span>
          </header>
          <div className="vx-ds-fl-you">Make me a rainy evening playlist</div>
          <Reveal slideOnly className="vx-ds-fl-msg">
            <p>
              Here are 12 slow Telugu and Tamil songs for a rainy evening, starting soft and getting warmer<span className="vx-ds-fl-caret" aria-hidden />
            </p>
          </Reveal>
          <div className="vx-ds-fl-composer">
            <span>Reply to VinaX AI</span>
            <IconButton label="Send" variant="solid" size="sm">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M5 12l7-7 7 7" /></svg>
            </IconButton>
          </div>
        </article>

        <article className="vx-ds-flavour vx-ds-flavour--admin" aria-label="Owner console flavour">
          <header>
            <strong>Owner console</strong>
            <span>Dense: numbers first, no glass</span>
          </header>
          <div className="vx-ds-fl-stats">
            <div className="vx-ds-fl-stat"><span>Plays today</span><strong><CountUp value={18240} /></strong><em>+12%</em></div>
            <div className="vx-ds-fl-stat"><span>Listeners</span><strong><CountUp value={3412} /></strong><em>+4%</em></div>
          </div>
          <svg className="vx-ds-fl-spark" viewBox="0 0 240 56" preserveAspectRatio="none" role="img" aria-label="Plays this week, rising from 42 to 80 thousand">
            <m.path d={line} initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={DRAW} />
            <path d={area} />
          </svg>
        </article>
      </div>
    </Section>
  );
}
