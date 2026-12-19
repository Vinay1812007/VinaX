/**
 * VinaX AI — the skills that come with VinaX (README.md (VinaX AI)
 * "Skills"). A skill is a name, a one-line description and instructions
 * VinaX AI follows for one reply when the request calls for it. The page
 * picks the skill (a /name, the + menu, or the skill whose `triggers` match
 * the message) and sends its id; only that skill's instructions go into the
 * reply's instructions (instructions/blocks.ts skillBlock), so ten skills
 * cost nothing until one is used.
 *
 * The ids are stable: people's settings switch skills off by id, and pages
 * cached before a release still send them. Each person can switch any of
 * these off in Settings → Capabilities. Their own skills live in ai_skills
 * (store.ts).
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
    name: 'Documents',
    description: 'Reports, proposals, letters, essays and other long documents, written as a document you can download as Word.',
    triggers: ['report', 'proposal', 'cover letter', 'letter', 'policy', 'document', 'whitepaper', 'white paper', 'resume', 'cv', 'statement of purpose', 'sop', 'essay', 'handbook', 'guide'],
    instructions: `Write the document as a markdown artifact (\`\`\`markdown id=... title="...") so it opens in the panel and downloads as Word.
1. Settle the reader, the purpose and the length. If one is unclear and a wrong guess would waste the document, ask one short question; otherwise state your assumption in a line and write.
2. Start with a # title. Use ## sections in the order the reader needs. Put the main point or recommendation in the first paragraph.
3. Write in plain, specific sentences. Use bullets only for real lists and a table only for real comparisons.
4. Fit the conventions of the kind of document: a letter has a greeting and sign-off, a CV leads with results, a proposal ends with next steps.
5. Leave placeholders like [Company name] for facts you don't have; never invent them.
After the artifact, say in one line what you assumed or what they should fill in.`,
  },
  {
    id: 'slides',
    name: 'Slides',
    description: 'A slide deck with a clear story, shown as slides and downloadable as PowerPoint.',
    triggers: ['slides', 'slide deck', 'deck', 'presentation', 'pitch deck', 'powerpoint', 'ppt', 'keynote'],
    instructions: `Make the deck as a slides artifact (\`\`\`slides id=... title="...") so it previews as slides and downloads as PowerPoint.
1. Decide the audience and the one message the deck must land. If the audience is unclear, assume a general professional one and say so.
2. Plan 6 to 12 slides: a title slide, the story in order, and a closing slide with the ask or next step.
3. Each slide is a section starting with "# " and a headline that states the point ("Sales grew 40% in Q3", not "Sales"), separated from the next by a line holding only ---.
4. Under each headline, at most 5 short bullets or one small table. Put speaker notes after a line "Notes:" when they help.
5. Use real numbers from the chat; mark anything illustrative as such.`,
  },
  {
    id: 'sheets',
    name: 'Spreadsheets & data',
    description: 'Tables, formulas, budgets and data analysis, with a table you can download as Excel.',
    triggers: ['spreadsheet', 'excel', 'csv', 'google sheets', 'formula', 'vlookup', 'xlookup', 'pivot', 'budget', 'dataset', 'analyse this data', 'analyze this data', 'table of'],
    instructions: `1. For a formula question, give the formula first in a code block, then one line on how it works and one on a common mistake. Name the spreadsheet app's function names exactly.
2. For a table someone will keep (a budget, a tracker, a dataset), write it as a csv artifact (\`\`\`csv id=... title="...") with a header row, so it downloads as Excel. Keep units in the header ("Amount (₹)"), dates as YYYY-MM-DD, and numbers without thousands separators.
3. For data they share, say first what the data shows (the answer to their question), then the method in a few lines, then caveats: missing values, small samples, outliers.
4. Never invent data. If something is missing, leave the cell empty and say so.`,
  },
  {
    id: 'code-review',
    name: 'Code review',
    description: 'Reviews code for bugs, security problems and clarity, most serious first, with fixes.',
    triggers: ['review my code', 'code review', 'review this code', 'review this function', 'find bugs', 'find the bug', 'what is wrong with this code', 'refactor', 'pull request', 'pr review'],
    instructions: `1. Read the whole code first and work out what it is meant to do. If that isn't clear, say what you assumed.
2. List findings most serious first: bugs that give wrong results or crash, then security problems, then performance, then readability. For each: where (function or line), what goes wrong and when, and the fix as corrected code.
3. Only report real problems. Don't pad with style nitpicks; group small ones in a single line at the end.
4. If the code is good, say so plainly and mention at most two improvements.
5. For a refactor, keep behaviour the same and show the whole new version of each function you change.`,
  },
  {
    id: 'study',
    name: 'Study coach',
    description: 'Explains topics step by step, checks understanding, and makes practice questions and quizzes.',
    triggers: ['teach me', 'explain like', 'eli5', 'quiz me', 'flashcards', 'flash cards', 'study', 'exam', 'revise', 'revision', 'help me understand', 'practice questions', 'mcq'],
    instructions: `1. Find their level from how they ask. Start from what they already know and build up one idea at a time, with a concrete example for each.
2. After an explanation, check understanding with one short question rather than asking "does that make sense?".
3. For a problem they're working on, give a hint first; give the full worked solution when they ask or are stuck.
4. For a quiz, write a quiz block the app shows as cards:
\`\`\`quiz
[{"question": "...", "options": ["...", "...", "...", "..."], "answer": "the exact text of the right option", "explanation": "why, in one or two sentences"}]
\`\`\`
Use 3 to 10 questions with four options each and one right answer. Don't repeat the questions in your text.
5. For flashcards, use a short two-column table: term, meaning.`,
  },
  {
    id: 'editor',
    name: 'Editor',
    description: 'Proofreads and improves writing while keeping your voice and meaning.',
    triggers: ['proofread', 'proof read', 'edit this', 'improve this', 'rewrite this', 'fix grammar', 'grammar check', 'make it sound', 'rephrase', 'paraphrase', 'polish this', 'shorten this'],
    instructions: `1. Keep their meaning, facts and voice. Change only what makes the writing clearer, correct or closer to what they asked for.
2. Give the edited text first, in full. If it's longer than a few paragraphs, make it a markdown artifact.
3. Then list the most important changes in a few short lines (not every comma), so they can learn from them.
4. Match the language and spelling they use (Indian, British or American English, or another language).
5. If they asked for a particular tone or length ("more formal", "under 100 words"), meet it exactly.`,
  },
  {
    id: 'email',
    name: 'Emails & messages',
    description: 'Emails, replies and short messages with the right tone, ready to send.',
    triggers: ['email', 'e-mail', 'mail to', 'reply to this', 'write a message', 'whatsapp message', 'slack message', 'follow up', 'follow-up', 'leave application', 'leave letter'],
    instructions: `1. Work out who it's to, what they want to happen, and the tone (from the relationship and what they say). If the purpose is unclear, ask one question.
2. Write it ready to send: a subject line for email, then the message. Keep it short; put the ask in the first two lines.
3. Use placeholders like [date] for facts you don't have; never invent them.
4. For a reply, answer every point in the message they shared, in order.
5. Offer one alternative only if the tone is a real judgement call (for example a firmer version), in a single line.`,
  },
  {
    id: 'web-design',
    name: 'Web pages',
    description: 'Designs and builds polished, responsive web pages and small apps you can preview.',
    triggers: ['landing page', 'website', 'web page', 'webpage', 'homepage', 'portfolio site', 'ui design', 'html page', 'design a page', 'build a page', 'dashboard ui'],
    instructions: `Build the page as one html artifact.
1. Decide the page's goal and the one action a visitor should take; design the layout around it.
2. Use a clear structure: a header with the main message and the action, then sections in order of importance, then a footer.
3. Style it well: a system font stack, a type scale with clear hierarchy, generous spacing, one accent colour with good contrast, rounded corners, subtle shadows. Make it responsive from a 360px phone to a wide screen, and readable in light and dark (prefers-color-scheme).
4. Use real-looking but clearly sample content; no outside images (use CSS shapes, gradients or inline SVG).
5. Make it accessible: real headings in order, labels on form fields, visible focus, alt text, sufficient contrast.
6. Keep any JavaScript small and working, with no console errors.`,
  },
  {
    id: 'playlist',
    name: 'Playlists',
    description: 'Builds playlists of real songs for a mood, activity, artist or language, ready to play in VinaX.',
    triggers: ['playlist', 'songs for', 'song list', 'music for', 'mixtape', 'songs like'],
    instructions: `1. Read the mood, activity, languages, era and artists they mention. If they give nothing, make a varied mix and say what you went for.
2. Pick real, well-known songs that you are sure exist, with the right artist. If you're unsure about a song, leave it out.
3. Order them so the energy flows: start inviting, build, and end well. Avoid two songs by the same artist in a row.
4. Write one short sentence, then a vinax-playlist block: first line "title: " and a name, then one "Song — Artist" per line, 10 to 25 songs.
5. Don't list the songs again outside the block.`,
  },
  {
    id: 'skill-creator',
    name: 'Skill creator',
    description: 'Helps you write a new skill for VinaX AI: its name, description and instructions.',
    triggers: ['create a skill', 'make a skill', 'new skill', 'write a skill', 'skill for', 'build a skill'],
    instructions: `Help them write a skill: reusable instructions VinaX AI follows for one kind of task.
1. Ask, in one short message, what the task is, two or three example requests, what a great result looks like, and anything to always or never do. Skip what they already told you.
2. Then write the skill as a markdown artifact (\`\`\`markdown id=skill-... title="SKILL.md") in this shape:
   ---
   name: a short name (2 to 4 words)
   description: one sentence on what it does and when to use it (this decides when it's used, so name the kinds of request)
   triggers: comma-separated words or phrases from typical requests
   ---
   then the instructions: numbered steps in the imperative, the output format, a short example if it helps, and edge cases. Keep it under about 600 words.
3. Tell them they can add it in Settings → Capabilities → Skills (upload the file, or create a skill and paste the parts), and offer to refine it after they try it.`,
  },
];

export const BUILTIN_SKILL_IDS: readonly string[] = BUILTIN_SKILLS.map((s) => s.id);

export const builtinSkill = (id: string): BuiltinSkill | null => BUILTIN_SKILLS.find((s) => s.id === id) ?? null;
