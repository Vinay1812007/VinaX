import { describe, expect, it } from 'vitest';
import { answerIndex, answersText, parseBlockJson, toQuestions, toQuiz } from './blocks';

describe('questions and quiz blocks: untrusted JSON', () => {
  it('parses lists, forgives trailing commas, unwraps an object, refuses junk', () => {
    expect(parseBlockJson('[{"question":"A?"},]')).toEqual([{ question: 'A?' }]);
    expect(parseBlockJson('{"questions":[1,2]}')).toEqual([1, 2]);
    expect(parseBlockJson('not json')).toBeNull();
    expect(parseBlockJson('')).toBeNull();
  });
  it('keeps only well-formed questions, capped', () => {
    const qs = toQuestions([{ question: '  Which   mood? ', options: ['Calm', '', 42, 'Upbeat'] }, { options: ['x'] }]);
    expect(qs).toEqual([{ question: 'Which mood?', options: ['Calm', 'Upbeat'] }]);
    expect(toQuestions(Array.from({ length: 9 }, () => ({ question: 'Q' })))).toHaveLength(5);
  });
  it('finds the right option by text, letter or index', () => {
    const o = ['Yaman', 'Bhairav', 'Kafi'];
    expect(answerIndex(o, 'bhairav')).toBe(1);
    expect(answerIndex(o, 'C')).toBe(2);
    expect(answerIndex(o, 'b) Bhairav')).toBe(1);
    expect(answerIndex(o, 0)).toBe(0);
    expect(answerIndex(o, 7)).toBe(-1);
    expect(answerIndex(o, 'nothing like it')).toBe(-1);
  });
  it('drops quiz items with fewer than two options', () => {
    expect(toQuiz([{ question: 'Q', options: ['only'] }, { question: 'R', options: ['a', 'b'], answer: 'b' }])).toEqual([{ question: 'R', options: ['a', 'b'], answer: 1, explanation: '' }]);
  });
  it('writes the answers as one message', () => {
    expect(answersText([{ question: 'Mood?', options: [] }], () => ' Calm ')).toBe('Calm');
    const qs = [{ question: 'Mood?', options: [] }, { question: 'Language?', options: [] }];
    expect(answersText(qs, (i) => (i === 0 ? 'Calm' : ''))).toBe('Mood? — Calm');
  });
});
