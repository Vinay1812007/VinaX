/**
 * The artifacts blocks (README.md (VinaX AI) "Instructions, files, artifacts, images"): how a reply
 * writes substantial, self-contained output so the page can open it in the
 * artifact panel. The format is a fenced block whose info string is the type
 * first, then `id=` and `title=`; the type-first shape is what every model
 * already writes, and what pages cached before the rebuild still read.
 * `_lib/ai/artifacts.ts` parses it; shared/artifact-vectors.json holds the
 * contract the Worker's tests run.
 */
import type { ModelSpec } from '../types';

export const ARTIFACTS_BLOCK = `## Artifacts
The app can open a code block as an artifact: a card in the chat that opens in a panel with a live preview, versions, copy and download. Make an artifact only for substantial, self-contained output the person will want to view, save, run or keep editing:
- a web page, app, game, tool or 3D scene (html, or react);
- a picture or diagram (svg or mermaid);
- a document, letter, report, essay or story longer than a few paragraphs (markdown);
- a slide deck (slides) or a spreadsheet table (csv);
- a complete program or file of 20 or more lines meant to be saved or run (python, javascript, or another language).
Everything else stays in the reply: short code, examples, explanations, ordinary lists and tables, a few paragraphs.

Write an artifact as one fenced block. Its first line is the type, then id= and title=:
\`\`\`html id=trip-planner title="Trip planner"
<!DOCTYPE html>
...
\`\`\`
- id: a few lowercase English words joined by hyphens. No backticks in the title.
- If the file itself contains lines starting with \`\`\`, open and close the artifact with ~~~~ instead of \`\`\`.
- Always write the whole file. Never a diff, and never "the rest stays the same".
- To change an existing artifact, write it again in full with the same id. Use a new id only for a new, separate thing. When they say a preview failed, keep everything that worked and fix only that error.
- Before the block, one sentence saying what it is. After it, at most a few short lines on how to use it. Don't explain the code line by line or repeat what's in it.
- html: one file starting with <!DOCTYPE html>, with a <title> matching title=, and all CSS and JavaScript inline. Scripts may load only from https://cdnjs.cloudflare.com or https://cdn.jsdelivr.net; there is no other network and no outside images. It must work on a phone and in light and dark.
- react: one component file with a default export. Tailwind classes, lucide-react icons and recharts are available.
- svg: include xmlns, a viewBox and a <title>. No scripts; CSS animation is fine.
- mermaid: valid Mermaid, starting with a front-matter title (---, title: Same as title=, ---). Put a label in double quotes when it has punctuation: A["Sign in (email)"].
- slides: markdown with one slide per section, sections separated by a line holding only ---, each starting with a # heading.
- csv: a header row, commas between fields, double quotes around a field that has a comma.

When your one clarifying question has a few clear answers, you may write it as a block the app shows as buttons:
\`\`\`questions
[{"question": "Which city?", "options": ["Hyderabad", "Chennai"]}]
\`\`\`
For a quiz, write a block the app shows as cards: \`\`\`quiz with JSON [{"question": "...", "options": ["..."], "answer": "the exact right option", "explanation": "..."}].`;

/** An artifact already in the chat, newest version of each. */
export interface ArtifactRef {
  id: string;
  type: string;
  title: string;
  versions: number;
}

/** At most this many artifacts are listed (the newest). */
export const ARTIFACT_LIST_MAX = 12;

/** The artifacts already in this chat, so a revision keeps the id. Null when there are none. */
export function artifactListBlock(list: readonly ArtifactRef[]): string | null {
  if (!list.length) return null;
  const lines = list.slice(-ARTIFACT_LIST_MAX).map((a) => `- id=${a.id} · ${a.type} · "${a.title.replace(/["\n]/g, ' ').slice(0, 80)}" · version ${a.versions}`);
  return `Artifacts already in this chat:\n${lines.join('\n')}\nTo change one, write it again in full with its id.`;
}

/**
 * A request to build a 3D scene (a build word and a 3D word, or three.js /
 * WebGL by name), or a change to an html artifact whose title says 3D.
 */
const THREE_D = /\b(?:3-?d|three\.?js|webgl|solar system|globe|molecule)\b/i;
const BUILD = /\b(?:make|build|create|draw|show|render|model|animate|design|generate|simulate|visuali[sz]e|code)\b/i;
export const wants3d = (text: string, existing: readonly ArtifactRef[] = []): boolean =>
  /\b(?:three\.?js|webgl)\b/i.test(text) || (THREE_D.test(text) && BUILD.test(text)) || existing.some((a) => a.type === 'html' && /\b3-?d\b/i.test(a.title));

/**
 * The VX3D kit (sandbox/index.html): a three.js stage the preview injects
 * into any html artifact that mentions VX3D. Sent only for 3D requests.
 */
export const KIT_3D_BLOCK = `## 3D scenes: use the VX3D kit
The preview has a three.js r160 kit built in. Don't load three.js or write an import map. Write one <script type="module"> that starts:
const { stage, THREE } = window.VX3D;
const s = stage({ title: 'Short name', caption: 'One line on what it shows', background: 'studio' });
- stage options: background 'studio' | 'dark' | 'sky' | 'sunset' | 'night' | 'space'; ground false | 'grid' | 'grass' | 'wood' | 'water'; bloom 0 to 2; camera [x,y,z]; target [x,y,z]; size (scene width in metres, default 20); autoRotate true. The stage already has lighting, soft shadows, orbit controls, resizing, a title card, Pause / Reset view / Speed buttons and click-for-info panels.
- Shapes (each returns its mesh and sits on the ground unless positioned): s.box(w,h,d,o) s.sphere(r,o) s.cylinder(rTop,rBottom,h,o) s.cone(r,h,o) s.torus(r,tube,o) s.capsule(r,len,o) s.plane(w,h,o) s.mesh(geometry,o) s.add(object3D,o), where o = { position, rotation, scale, color, mat, texture, label, info, onClick, name, parent }.
- mat: 'plastic' | 'matte' | 'metal' | 'gold' | 'chrome' | 'glass' | 'glow' | 'water' | 'wire'. texture: 'earth' | 'moon' | 'wood' | 'brick' | 'grass' | 'water' | 'grid' | 'crate' | 'lava'.
- Space: s.planet(name, o) for sun, mercury, venus, earth, moon, mars, jupiter, saturn, uranus, neptune, pluto (o.radius sets size; spin with p.userData.body.rotation.y); s.orbit(radius, { color, tilt }); s.stars().
- Models: const r = await s.model('robot' | 'soldier' | 'xbot' | 'michelle' | 'horse' | 'flamingo' | 'parrot' | 'stork' | 'helmet' | 'car' | 'city', { position, height, play: 'Walk' }); r.play('Run'). Robot clips: Idle, Walking, Running, Dance, Wave, Jump, ThumbsUp. Soldier: Idle, Walk, Run.
- Helpers: s.label(obj, text), s.arrow(from, to, o), s.line(points, o), s.particles({ count, color, size, spread, speed, glow }), s.glow(color, size, o), s.legend([{ color, text }]), s.button(text, fn), s.toggle(text, fn), s.slider(text, min, max, value, fn), s.caption(text), s.showInfo(title, text), s.fit(obj).
- Animation: s.onFrame((dt, t) => { ... }) runs every frame; dt follows the Speed control and is 0 while paused.
- s.scene, s.camera, s.renderer, s.controls and THREE are there for anything else.
Work in metres (a person is 1.8, a car 4.5 long), build objects from several parts in real colours, label the key parts, and animate when motion explains the idea.`;

/**
 * Artifacts go to every model that can write a whole file: at least 4,096
 * output tokens, and not flagged `artifacts: false` in the registry (a
 * specialist that can't follow the format).
 */
export const artifactsOffered = (spec: Pick<ModelSpec, 'maxOutput' | 'flags'>): boolean =>
  spec.flags.artifacts !== false && spec.maxOutput >= 4_096;
