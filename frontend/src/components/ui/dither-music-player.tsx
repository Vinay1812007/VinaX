import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { AnimatePresence, useSpring } from 'motion/react';
import * as m from 'motion/react-m';
import { SPRING, staggerDelay, TWEEN } from '@/motion/presets';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';
import { cn } from '@/utils/cn';
import { formatDuration } from '@/utils/format';
import { DitherBackground } from './dither/DitherBackground';
import { PlayPauseMorph, SkipDotButton } from './dither/DotButtons';
import { ProgressDots } from './dither/ProgressDots';
import type { Spectrum } from './dither/spectrum';
import { Squircle } from './dither/Squircle';
import { useRafLoop } from './dither/useRafLoop';

/**
 * A music player drawn in dots: the cover dithered behind the song, a line
 * of dots that is both the scrubber and an equalizer, and buttons whose dots
 * rearrange themselves. A dark card in both themes.
 *
 * It plays nothing itself. Whoever mounts it hands over the song, the
 * controls and a `clock` the dots read every frame (features/player/
 * DottedPlayer.tsx wires it to VinaX's player). One animation loop runs all
 * of it, and stops when the player is paused, off screen or in a hidden tab.
 */
export interface DitherTrack {
  /** Changes with the song: it starts the dissolve and the new title. */
  id: string;
  title: string;
  artist: string;
  /** Read into a canvas, so its server must allow cross-origin use; without that the card stays plain. */
  artwork: string;
}

/** Read inside the animation loop, never through React. */
export interface DitherClock {
  getCurrentTime: () => number;
  /** How much of the song has loaded, 0 to 1. */
  getBufferedRatio: () => number;
  sampleSpectrum: (dt: number) => Spectrum;
  getBass: () => number;
}

export interface DitherMusicPlayerProps {
  track: DitherTrack;
  clock: DitherClock;
  isPlaying: boolean;
  isBuffering?: boolean;
  /** Seconds that can be sought in; 0 until the song has loaded. */
  duration: number;
  /** The length to show (the catalogue's, before the song has loaded). */
  length?: number;
  onTogglePlay: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  /** Words for the controls, already translated. */
  labels: { player: string; play: string; pause: string; previous: string; next: string; seek: string };
  /** The line under the title; `track.artist` when left out. */
  artist?: ReactNode;
  /** Beside the title (a like button). */
  action?: ReactNode;
  /** Colour of the dots. */
  color?: string;
  /** Dither cell in CSS px. */
  grain?: number;
  className?: string;
  style?: CSSProperties;
}

/** The time, only the digit that changed sliding. The scrubber says it to a screen reader. */
function RollingTime({ seconds, instant }: { seconds: number; instant: boolean }) {
  const chars = [...formatDuration(seconds)];
  if (instant) return <span>{chars.join('')}</span>;
  return (
    <span className="inline-flex">
      {chars.map((char, i) => (
        <span key={chars.length - i} className="relative inline-block h-[1.25em] overflow-hidden align-top leading-[1.25]">
          <AnimatePresence mode="popLayout" initial={false}>
            <m.span
              key={char}
              initial={{ y: 6, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -6, opacity: 0 }}
              transition={TWEEN.base}
              className="inline-block"
            >
              {char}
            </m.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}

/** The title, word by word; one too long for its line glides to its end and back. Under reduced motion it wraps instead. */
function TitleText({ text, trackKey, reducedMotion }: { text: string; trackKey: string; reducedMotion: boolean }) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [overflowPx, setOverflowPx] = useState(0);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const diff = Math.max(0, inner.scrollWidth - outer.clientWidth);
    setOverflowPx(diff > 2 ? diff : 0);
  }, [text, trackKey]);

  useEffect(() => {
    const inner = innerRef.current;
    if (!inner || overflowPx <= 0 || reducedMotion) return;

    const travelMs = (overflowPx / 28) * 1000;
    const totalMs = 1500 + travelMs + 2000 + travelMs + 2000;
    const t1 = 1500 / totalMs;
    const t2 = (1500 + travelMs) / totalMs;
    const t3 = (1500 + travelMs + 2000) / totalMs;
    const t4 = (1500 + travelMs + 2000 + travelMs) / totalMs;

    const anim = inner.animate(
      [
        { transform: 'translateX(0px)', offset: 0 },
        { transform: 'translateX(0px)', offset: t1 },
        { transform: `translateX(-${overflowPx}px)`, offset: t2 },
        { transform: `translateX(-${overflowPx}px)`, offset: t3 },
        { transform: 'translateX(0px)', offset: t4 },
        { transform: 'translateX(0px)', offset: 1 },
      ],
      { duration: totalMs, iterations: Infinity, easing: 'linear' },
    );
    return () => anim.cancel();
  }, [overflowPx, reducedMotion]);

  const words = text.split(' ');

  return (
    <div
      ref={outerRef}
      className="relative w-full overflow-hidden"
      style={
        overflowPx > 0 && !reducedMotion
          ? {
              maskImage: 'linear-gradient(to right, #000 calc(100% - 16px), transparent 100%)',
              WebkitMaskImage: 'linear-gradient(to right, #000 calc(100% - 16px), transparent 100%)',
            }
          : undefined
      }
    >
      <div
        ref={innerRef}
        className={cn('text-[22px] sm:text-[26px]', reducedMotion ? 'line-clamp-2' : 'inline-block whitespace-nowrap')}
        style={{
          fontFamily: 'var(--font-display)',
          lineHeight: 1.15,
          letterSpacing: '-0.03em',
          fontWeight: 800,
          color: '#ffffff',
        }}
      >
        {words.map((word, idx) => (
          <m.span
            key={`${trackKey}-w-${idx}`}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, filter: 'blur(6px)' }}
            animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={reducedMotion ? TWEEN.quick : { ...TWEEN.enter, delay: staggerDelay(idx) }}
            className="inline-block"
          >
            {word}
            {idx < words.length - 1 ? '\u00A0' : ''}
          </m.span>
        ))}
      </div>
    </div>
  );
}

export function DitherMusicPlayer({
  track,
  clock,
  isPlaying,
  isBuffering = false,
  duration,
  length = duration,
  onTogglePlay,
  onPrevious,
  onNext,
  onSeek,
  labels,
  artist,
  action,
  color = '#ffffff',
  grain = 2.5,
  className,
  style,
}: DitherMusicPlayerProps) {
  const still = useReducedMotionPref();
  const cardRef = useRef<HTMLElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLButtonElement>(null);
  const raf = useRafLoop(cardRef);

  const [artError, setArtError] = useState(false);
  const [hovered, setHovered] = useState(false);
  /** One ring through the dots per press on play. */
  const [ring, setRing] = useState(0);
  const [second, setSecond] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);
  const [finePointer, setFinePointer] = useState(false);
  const [centers, setCenters] = useState({ thumb: { x: 66, y: 66 }, play: { x: 190, y: 260 } });

  useEffect(() => {
    setArtError(false);
    setSecond(0);
  }, [track.id, track.artwork]);

  // A mouse tips the card by up to 2 degrees and slides the dots by up to 6px.
  const shiftX = useSpring(0, SPRING.smooth);
  const shiftY = useSpring(0, SPRING.smooth);
  const tiltX = useSpring(0, SPRING.smooth);
  const tiltY = useSpring(0, SPRING.smooth);
  const lean = (x: number, y: number) => {
    shiftX.set(-x * 6);
    shiftY.set(-y * 6);
    tiltX.set(-y * 2);
    tiltY.set(x * 2);
  };

  useEffect(() => {
    const query = window.matchMedia?.('(pointer: fine)');
    if (!query) return;
    const update = () => setFinePointer(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  // Where the dissolve and the ring start from.
  useEffect(() => {
    const card = cardRef.current;
    if (!card || typeof ResizeObserver === 'undefined') return;
    const centre = (el: HTMLElement | null, box: DOMRect) => {
      const r = el?.getBoundingClientRect();
      return r ? { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 } : { x: 0, y: 0 };
    };
    const measure = () => {
      const box = card.getBoundingClientRect();
      setCenters({ thumb: centre(thumbRef.current, box), play: centre(playRef.current, box) });
    };
    const watch = new ResizeObserver(measure);
    watch.observe(card);
    return () => watch.disconnect();
  }, []);

  // The thumbnail breathes with the bass (up to 1.2% larger), outside React.
  useEffect(
    () =>
      raf.subscribe('thumb', () => {
        const node = thumbRef.current;
        if (!node) return false;
        const moving = isPlaying && !still;
        node.style.transform = moving ? `scale(${(1 + clock.getBass() * 0.012).toFixed(4)})` : '';
        return moving;
      }),
    [clock, isPlaying, raf, still],
  );

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (!finePointer || still || raf.getQuality().disablePointerDepth) return;
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) lean(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
  };
  const onPointerLeave = () => {
    setHovered(false);
    lean(0, 0);
  };
  const toggle = () => {
    setRing((n) => n + 1);
    onTogglePlay();
  };

  const timeClass = 'text-[13px] font-medium tabular-nums text-white/70';
  return (
    <m.section
      ref={cardRef}
      aria-label={labels.player}
      onPointerEnter={() => setHovered(true)}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className={cn('relative w-full max-w-[440px] select-none rounded-[50px] text-white', className)}
      // A box shadow, not a filter: a filter would be drawn again with every frame of the dots.
      style={{ boxShadow: '0 30px 60px -20px rgba(0, 0, 0, 0.8)', transformPerspective: 900, rotateX: still ? 0 : tiltX, rotateY: still ? 0 : tiltY, ...style }}
    >
      <Squircle
        radius={40}
        strokeColor="rgba(255, 255, 255, 0.08)"
        topHighlightColor="rgba(255, 255, 255, 0.14)"
        className="w-full overflow-hidden"
        style={{ backgroundColor: '#0b0b0b' }}
      >
        <m.div aria-hidden className="pointer-events-none absolute inset-0" style={{ x: still ? 0 : shiftX, y: still ? 0 : shiftY }}>
          <DitherBackground
            artworkSrc={track.artwork}
            color={color}
            grain={grain}
            isPlaying={isPlaying}
            isHovered={hovered}
            reducedMotion={still}
            shockwaveKey={ring}
            getBass={clock.getBass}
            thumbCenter={centers.thumb}
            playCenter={centers.play}
            raf={raf}
          />
        </m.div>

        <div className="relative z-10 flex flex-col p-5 sm:p-7">
          <div className="flex items-center gap-4">
            <div ref={thumbRef} className="h-[92px] w-[92px] shrink-0">
              <Squircle radius={24} strokeColor="rgba(255, 255, 255, 0.1)" className="h-full w-full overflow-hidden bg-white/5">
                <AnimatePresence initial={false}>
                  {!artError && track.artwork && (
                    <m.img
                      key={track.id}
                      src={track.artwork}
                      alt=""
                      draggable={false}
                      onError={() => setArtError(true)}
                      initial={{ opacity: 0, scale: still ? 1 : 1.04 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={still ? TWEEN.quick : TWEEN.enter}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  )}
                </AnimatePresence>
              </Squircle>
            </div>
            <div className="min-w-0 flex-1">
              <h1 aria-label={track.title}>
                <TitleText key={track.id} text={track.title} trackKey={track.id} reducedMotion={still} />
              </h1>
              <div className="mt-1.5 truncate text-sm font-medium text-white/70">{artist ?? track.artist}</div>
            </div>
            {action}
          </div>

          <div className="mt-6">
            <ProgressDots
              label={labels.seek}
              color={color}
              duration={duration}
              isPlaying={isPlaying}
              reducedMotion={still}
              getCurrentTime={clock.getCurrentTime}
              getBufferedRatio={clock.getBufferedRatio}
              sampleSpectrum={clock.sampleSpectrum}
              onSeek={onSeek}
              onScrubStateChange={(on, t) => setScrub(on ? t : null)}
              onDisplayTimeTick={setSecond}
              raf={raf}
            />
          </div>

          <div className="mt-5 grid h-16 grid-cols-[minmax(34px,1fr)_auto_minmax(34px,1fr)] items-center">
            <div aria-hidden className={timeClass}>
              <RollingTime seconds={scrub ?? second} instant={scrub != null || still} />
            </div>
            <div className="flex items-center justify-center gap-1 sm:gap-2">
              <SkipDotButton label={labels.previous} direction="prev" disabled={false} reducedMotion={still} onClick={onPrevious} raf={raf} />
              <PlayPauseMorph
                label={isPlaying ? labels.pause : labels.play}
                buttonRef={playRef}
                isPlaying={isPlaying}
                isBuffering={isBuffering}
                color={color}
                reducedMotion={still}
                onClick={toggle}
                raf={raf}
              />
              <SkipDotButton label={labels.next} direction="next" disabled={false} reducedMotion={still} onClick={onNext} raf={raf} />
            </div>
            <div aria-hidden className={cn(timeClass, 'justify-self-end')}>
              {formatDuration(length)}
            </div>
          </div>
        </div>
      </Squircle>
    </m.section>
  );
}
