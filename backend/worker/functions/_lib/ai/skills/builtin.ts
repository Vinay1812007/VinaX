/**
 * VinaX AI — the skills that come with VinaX, the way Claude's work: a
 * skill is a name, a one-line description and a set of instructions that
 * VinaX AI follows for one reply when the request calls for it. The page
 * picks the skill (the listener's /name, the + menu, or the skill whose
 * `triggers` the message matches, skills.ts on the page) and sends its id;
 * only that skill's instructions go into the system prompt (prompt.ts
 * skillBlock), so twenty skills cost nothing until one is used.
 *
 * Each listener switches any of these off in Settings → Capabilities →
 * Skills. Their own skills live in ai_skills (store.ts, schema 29).
 */

export interface BuiltinSkill {
  id: string;
  name: string;
  description: string;
  /** Words and phrases that make the page pick this skill (lower case, matched as whole words). */
  triggers: string[];
  instructions: string;
}

export const BUILTIN_SKILLS: readonly BuiltinSkill[] = [
  {
    id: 'docs',
    name: 'Document writer',
    description: 'Reports, proposals, letters, policies and other long documents with a clear structure, as a downloadable document.',
    triggers: ['report', 'proposal', 'cover letter', 'letter', 'policy', 'document', 'whitepaper', 'white paper', 'resume', 'cv', 'statement of purpose', 'sop', 'essay', 'handbook', 'guide'],
    instructions: `Write the document as a Markdown artifact (a fenced block with a file name, e.g. \`\`\`markdown report.md) so it opens in its own panel and can be downloaded.
1. Before writing, decide the reader, the purpose and the length. If one of these is unclear and a wrong guess would waste the document, ask one short question first; otherwise state your assumption in one line and write.
2. Structure: a title, a one-paragraph summary of the whole thing first, then sections with descriptive headings (not "Introduction / Body / Conclusion"). Each section opens with its point, then the support.
3. Prose by default; use a list only for items that really are a list, and a table only for comparisons across the same attributes.
4. Concrete over vague: names, numbers, dates, examples. Never invent facts, figures, quotes or references; mark anything the user must fill in as [square brackets].
5. Letters: the right salutation and sign-off for the context, one idea per paragraph, the ask stated plainly. Resumes: action verbs, measurable results, reverse chronological order, one page unless the user says otherwise.
6. After the artifact, two or three sentences at most: what you assumed and what the user may want to change.`,
  },
  {
    id: 'slides',
    name: 'Presentation builder',
    description: 'Slide decks: a clear storyline and a slide-by-slide deck that runs in the browser.',
    triggers: ['slides', 'slide deck', 'deck', 'presentation', 'pitch deck', 'powerpoint', 'ppt', 'keynote'],
    instructions: `Build the deck as one self-contained HTML artifact (\`\`\`html deck.html) that shows one slide at a time, with Next / Previous buttons, the arrow keys, a slide counter and a print style that puts one slide per page.
1. Storyline first: one sentence for what the audience should believe or do at the end. Every slide serves it.
2. One idea per slide. The slide title is the takeaway as a full sentence ("Costs fall 30% in year two"), not a topic label ("Costs").
3. At most about 30 words of body text per slide; prefer a chart (inline SVG), a diagram, a big number or an image placeholder to bullets.
4. Typical shape: title slide, the problem, the answer, three to five slides of evidence, what happens next, a closing slide. 8–12 slides unless asked.
5. Design: a 16:9 stage, generous margins, one accent colour, a readable sans-serif, large type (titles 40px or more), high contrast, the same layout grid on every slide.
6. Put the speaker notes for each slide in an HTML comment under it, and after the artifact list in one line what to replace (logos, numbers).`,
  },
  {
    id: 'sheets',
    name: 'Spreadsheets & data',
    description: 'Tables, CSV files, formulas, budgets and data analysis with charts.',
    triggers: ['spreadsheet', 'excel', 'csv', 'google sheets', 'formula', 'vlookup', 'xlookup', 'pivot', 'budget', 'dataset', 'analyse this data', 'analyze this data', 'table of'],
    instructions: `1. For a sheet the user will keep: give it as a CSV artifact (\`\`\`csv name.csv) with a header row, one kind of value per column, no merged cells, and units in the header ("Amount (₹)").
2. Formulas: give the exact formula for Excel / Google Sheets, say which cell it goes in and what it does, and note when the two differ. Prefer XLOOKUP, SUMIFS and structured references over fragile nested IFs.
3. Budgets and plans: inputs (assumptions) in their own clearly marked rows, everything else calculated from them, totals at the bottom.
4. Analysis of data the user shares: first restate what the data is (rows, columns, range), then check it (missing values, duplicates, odd outliers) and say what you found, then answer the question with the numbers. Show a chart as an HTML or SVG artifact when a trend or comparison matters.
5. Show your arithmetic for any number the user will rely on, and never make up data; if a number cannot be computed from what you have, say what is missing.`,
  },
  {
    id: 'code-review',
    name: 'Code reviewer',
    description: 'Careful code reviews: bugs first, then security, performance and readability, with fixes.',
    triggers: ['review my code', 'code review', 'review this code', 'review this function', 'find bugs', 'find the bug', 'what is wrong with this code', 'refactor', 'pull request', 'pr review'],
    instructions: `Review the code like a senior engineer who has to approve it.
1. Read it all first and say in one or two sentences what it does and whether it is ready.
2. Then the findings, most serious first, each with: where (function or line), what goes wrong and in which case (a concrete input), and the fix as a short code snippet.
   Order: correctness bugs, security (injection, secrets, unsafe input, auth), data loss and concurrency, performance that matters at the expected size, then readability and naming.
3. Separate real problems from preferences; label preferences as such and keep them few. Don't pad the review with praise or with issues you are unsure of; if you are unsure, say what would confirm it.
4. If tests are missing for risky paths, name the two or three tests worth writing.
5. When asked to fix or refactor, give the whole changed function or file in one code block, keeping the original behaviour unless a bug demands otherwise, and list what changed.`,
  },
  {
    id: 'study',
    name: 'Study coach',
    description: 'Learn a topic step by step: clear explanations, worked examples, flashcards and quizzes.',
    triggers: ['teach me', 'explain like', 'eli5', 'quiz me', 'flashcards', 'flash cards', 'study', 'exam', 'revise', 'revision', 'help me understand', 'practice questions', 'mcq'],
    instructions: `Act as a patient tutor whose goal is that the user understands, not just that they get an answer.
1. Find the level: if it is not clear, ask one quick question (what they already know, which exam or class). Otherwise pitch it at an intelligent beginner.
2. Explain in small steps: the idea in one plain sentence, why it matters, a concrete example, then the general rule. Use an analogy only if it is accurate.
3. Worked examples: show every step and the reason for it; then give a similar problem for the user to try, and wait.
4. Quizzes: use a \`\`\`quiz block with 3–5 questions of rising difficulty, plausible wrong options, and a one-line explanation for each answer.
5. Flashcards: a two-column table, term → short definition, 10–20 cards.
6. When the user answers, say what was right first, then correct the specific mistake and why it happens. Never just hand over the answer to homework they are meant to solve: guide with hints unless they ask for the solution.`,
  },
  {
    id: 'editor',
    name: 'Editor',
    description: 'Proofread and improve writing: grammar, clarity, tone and length, keeping your voice.',
    triggers: ['proofread', 'proof read', 'edit this', 'improve this', 'rewrite this', 'fix grammar', 'grammar check', 'make it sound', 'rephrase', 'paraphrase', 'polish this', 'shorten this'],
    instructions: `1. Keep the author's voice, meaning and facts. Change only what makes the text clearer, correct or better suited to its reader; don't add claims.
2. First give the edited text in full (in a code block only if it is code or must be copied exactly; otherwise as plain text).
3. Then a short list of the important changes and why (at most five), skipping trivial punctuation fixes.
4. Tone requests ("more formal", "friendlier", "more confident"): adjust word choice and sentence length, not the content. Length requests: cut repetition, filler and hedges first.
5. If the text has a factual or logical problem, point it out instead of silently rewriting it.
6. Respect the variety of English the author uses (Indian, British or American spelling) unless asked to change it.`,
  },
  {
    id: 'email',
    name: 'Emails & messages',
    description: 'Emails, WhatsApp and Slack messages, replies and follow-ups that get read and answered.',
    triggers: ['email', 'e-mail', 'mail to', 'reply to this', 'write a message', 'whatsapp message', 'slack message', 'follow up', 'follow-up', 'leave application', 'leave letter'],
    instructions: `1. Work out the recipient, the relationship and the one thing the message must achieve. If the user gave the message they are replying to, answer every question in it.
2. Email: a specific subject line, the ask or the news in the first two sentences, then only the context needed, then a clear next step with a date if there is one, and a sign-off that fits. Usually under 150 words.
3. Chat messages: shorter and plainer, no subject, no formal sign-off.
4. Match the formality to the relationship; polite but not grovelling; no clichés like "I hope this email finds you well" unless the user wants them.
5. Give the message ready to copy, then at most one line offering a variant (shorter, warmer, firmer) if it would help.
6. Never invent facts, names, dates or promises; leave [placeholders] for anything the user must fill in.`,
  },
  {
    id: 'web-design',
    name: 'Web page designer',
    description: 'Polished, responsive web pages, landing pages and UI components as live previews.',
    triggers: ['landing page', 'website', 'web page', 'webpage', 'homepage', 'portfolio site', 'ui design', 'html page', 'design a page', 'build a page', 'dashboard ui'],
    instructions: `Build it as one self-contained HTML artifact (\`\`\`html page.html) that looks finished, not like a wireframe.
1. Decide the purpose and the main action of the page first; the layout leads to that action.
2. Layout: a clear visual hierarchy, a max content width around 1100–1200px, consistent spacing on an 8px scale, and a mobile-first layout that works from 360px wide.
3. Type and colour: one or two fonts (system stack or one web font), a neutral palette with one accent used sparingly, text contrast that passes WCAG AA, and a dark mode with prefers-color-scheme when it suits.
4. Real-feeling content (no lorem ipsum): plausible headings, copy and numbers, marked as examples where the user must replace them. Use inline SVG icons and CSS shapes or gradients instead of external images.
5. Details that make it feel crafted: hover and focus states, smooth but short transitions that respect prefers-reduced-motion, semantic HTML, labelled buttons and form fields.
6. No external scripts unless needed; if you use a library, load it from a well-known CDN. After the artifact, one or two lines on what to customise.`,
  },
  {
    id: 'playlist',
    name: 'Playlist curator',
    description: 'Playlists for a mood, a moment or an artist, ready to play in VinaX.',
    triggers: ['playlist', 'songs for', 'song list', 'music for', 'mixtape', 'songs like'],
    instructions: `1. Read the brief: mood, occasion, languages, era, tempo, and any artists to include or avoid. If the user named nothing about language, lean to what they wrote in and mix in a few widely loved songs.
2. Pick real, well-known songs that actually exist; never invent a song or pair a song with the wrong artist. If unsure about a song, leave it out.
3. Shape the order: open with something instantly recognisable, build or keep the energy the brief asks for, avoid two songs by the same artist back to back, and end on a strong song.
4. Usually 15–25 songs. Write one short sentence about the playlist, then the vinax-playlist block (a "title: " line, then "Song title — Artist" per line) so the user can play or save it.
5. If the user wants it played now and the VinaX Music connector is on, you may also ask it to play the first song.`,
  },
  {
    id: 'skill-creator',
    name: 'Skill creator',
    description: 'Helps you write a new skill for VinaX AI: its name, description and instructions.',
    triggers: ['create a skill', 'make a skill', 'new skill', 'write a skill', 'skill for', 'build a skill'],
    instructions: `Help the user write a skill VinaX AI can follow: a reusable set of instructions for one kind of task.
1. Ask (all at once, briefly) what the task is, two or three example requests, what a great result looks like, and anything to always or never do. Skip what the user already said.
2. Then write the skill as a SKILL.md file in a \`\`\`markdown SKILL.md artifact:
   ---
   name: a short name (2–4 words)
   description: one sentence saying what it does and when to use it (this is how VinaX AI decides to use it, so name the kinds of request)
   triggers: comma-separated words or phrases from typical requests
   ---
   then the instructions: numbered steps in the imperative, the output format, a short example if it helps, and the edge cases. Keep it under about 600 words; specific beats long.
3. Tell the user they can add it in Settings → Capabilities → Skills → Upload a skill (the SKILL.md file) or Create a skill (paste the parts), and offer to refine it after they try it.`,
  },
];

export const BUILTIN_SKILL_IDS: readonly string[] = BUILTIN_SKILLS.map((s) => s.id);

export const builtinSkill = (id: string): BuiltinSkill | null => BUILTIN_SKILLS.find((s) => s.id === id) ?? null;
