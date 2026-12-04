import { describe, expect, it } from 'vitest';
import { chooseSkill, matchSkill, parseSkillMd, pickableSkills, skillMd, skillScore, slashName, slashSkill } from './skills';
import type { SkillsList } from './api';

const LIST: SkillsList = {
  max: 30,
  limits: { name: 64, description: 300, instructions: 20_000 },
  builtin: [
    { id: 'docs', name: 'Document writer', description: 'Reports and letters.', triggers: ['report', 'cover letter', 'letter'] },
    { id: 'slides', name: 'Presentation builder', description: 'Decks.', triggers: ['slides', 'pitch deck', 'presentation'] },
  ],
  items: [
    { id: '22222222-2222-4222-8222-222222222222', name: 'Haiku Poet', description: 'Haiku.', triggers: ['haiku'], instructions: 'x', enabled: true, createdAt: 'x', updatedAt: 'x' },
    { id: '33333333-3333-4333-8333-333333333333', name: 'Off one', description: 'Off.', triggers: ['report'], instructions: 'x', enabled: false, createdAt: 'x', updatedAt: 'x' },
  ],
};

describe('skills on the page', () => {
  it('lists the listener\'s switched-on skills first, then the built-in ones that are on', () => {
    const all = pickableSkills(LIST, ['slides']);
    expect(all.map((s) => s.slash)).toEqual(['haiku-poet', 'docs']);
    expect(pickableSkills(undefined, [])).toEqual([]);
    expect(slashName('Café Notes 2!')).toBe('cafe-notes-2');
  });

  it('matches whole words, prefers longer phrases, and leaves short or unrelated messages alone', () => {
    const all = pickableSkills(LIST, []);
    expect(skillScore('write a cover letter please', all[1])).toBeGreaterThan(skillScore('a letter', all[1]));
    expect(matchSkill('Write a report on our Q3 sales', all)?.id).toBe('docs');
    expect(matchSkill('Make a pitch deck for my startup', all)?.id).toBe('slides');
    expect(matchSkill('reporting is fun to think about', all)).toBeNull();
    expect(matchSkill('report', all)).toBeNull();
    expect(matchSkill('What is the capital of France?', all)).toBeNull();
  });

  it('a /command picks its skill and is taken off the message; a pin wins', () => {
    const all = pickableSkills(LIST, []);
    expect(slashSkill('/docs a leave policy for my team', all)).toMatchObject({ skill: { id: 'docs' }, text: 'a leave policy for my team' });
    expect(slashSkill('/nope hi', all)).toBeNull();
    expect(chooseSkill('/haiku-poet the sea at dawn', all, null)).toMatchObject({ skill: { name: 'Haiku Poet' }, text: 'the sea at dawn' });
    expect(chooseSkill('/docs', all, null).text).toBe('/docs');
    expect(chooseSkill('write a report on sales', all, 'slides').skill?.id).toBe('slides');
  });

  it('reads a SKILL.md file and writes one back', () => {
    const md = '---\nname: meeting-notes\ndescription: "Minutes from rough notes."\ntriggers: [minutes, action items]\n---\n\n# Meeting notes\n\n1. Decisions first.\n';
    expect(parseSkillMd(md)).toEqual({ name: 'Meeting notes', description: 'Minutes from rough notes.', triggers: 'minutes, action items', instructions: '# Meeting notes\n\n1. Decisions first.' });
    expect(parseSkillMd('# Tidy CSV\nClean a CSV file.\n\nSteps…')).toMatchObject({ name: 'Tidy CSV', description: 'Clean a CSV file.' });
    const back = parseSkillMd(skillMd({ name: 'Haiku Poet', description: 'Haiku.', triggers: ['haiku', 'poem'], instructions: 'Write 5-7-5.' }));
    expect(back).toEqual({ name: 'Haiku Poet', description: 'Haiku.', triggers: 'haiku, poem', instructions: 'Write 5-7-5.' });
  });
});

describe('a SKILL.md from a skills catalogue', () => {
  it('reads folded and list values in the front matter', () => {
    const md = '---\nname: boltz2-nim\ndescription: >\n  Use Boltz2 NIM for structure prediction\n  and binding affinity.\nlicense: Apache-2.0\ntriggers:\n  - boltz2\n  - "protein structure"\nallowed-tools: Bash, Read\n---\n\n# Boltz2 NIM\n\nPredict structures.\n';
    expect(parseSkillMd(md)).toEqual({ name: 'Boltz2 nim', description: 'Use Boltz2 NIM for structure prediction and binding affinity.', triggers: 'boltz2, protein structure', instructions: '# Boltz2 NIM\n\nPredict structures.' });
  });
});
