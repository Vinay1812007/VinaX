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
 * 3D scenes: plain three.js, which every model already knows. The preview
 * (sandbox/index.html) maps `three` and `three/addons/` to three.js r160 for
 * any page that imports them, and reports errors for Fix. Sent only for 3D
 * requests. Pages from before 2026-12-21 that use the old VX3D helper still
 * run (the preview keeps it); a change to one is written in plain three.js.
 */
export const SCENE_3D_BLOCK = `## 3D scenes
Write one html artifact that uses three.js as ES modules. The preview supplies three.js r160 under these names, so don't add an import map, a CDN link or a build step:
<script type="module">
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 1000);
camera.position.set(6, 4, 8);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { const dt = clock.getDelta(); controls.update(); renderer.render(scene, camera); });
</script>
- Fill the window (body margin 0, overflow hidden) and frame the subject so it is in view at the start.
- Light it properly: a HemisphereLight plus a DirectionalLight that casts shadows, or RoomEnvironment through PMREMGenerator for metal and glass. Use MeshStandardMaterial or MeshPhysicalMaterial in real colours.
- Work in real proportions (metres), build each object from several parts, group them, and label key parts with CSS2DRenderer when labels help.
- Animate when motion explains the idea, scaled by dt; when prefers-reduced-motion is set, start still.
- Controls the person needs (pause, speed, a slider, a toggle) go in a small HTML panel over the canvas; Raycaster picks clicked objects.
- r160 only: BufferGeometry (no THREE.Geometry), add-ons from 'three/addons/…'. Models and textures may come only from https://cdn.jsdelivr.net (for example three's own examples under npm/three@0.160.0/examples/); nothing else loads.
- A scene in this chat that calls window.VX3D is the older format: when asked to change it, write the whole page again this way.`;

/**
 * Artifacts go to every model that can write a whole file: at least 4,096
 * output tokens, and not flagged `artifacts: false` in the registry (a
 * specialist that can't follow the format).
 */
export const artifactsOffered = (spec: Pick<ModelSpec, 'maxOutput' | 'flags'>): boolean =>
  spec.flags.artifacts !== false && spec.maxOutput >= 4_096;
