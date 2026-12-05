import { describe, expect, it } from 'vitest';
import { escapeCurrency, normalizeMathDelimiters } from './mathText';

describe('escapeCurrency', () => {
  it.each([
    ['It costs $5 and $10.', 'It costs \\$5 and \\$10.'],
    ['Between $5 and $10 per month', 'Between \\$5 and \\$10 per month'],
    ['Euler: $e^{i\\pi} + 1 = 0$ holds.', 'Euler: $e^{i\\pi} + 1 = 0$ holds.'],
    ['Display $$\\int_0^1 x\\,dx$$ here', 'Display $$\\int_0^1 x\\,dx$$ here'],
    ['Use `echo $HOME` and $x$', 'Use `echo $HOME` and $x$'],
    ['A lone $ sign', 'A lone \\$ sign'],
    ['$x$5 is odd', '\\$x\\$5 is odd'],
    ['no dollars', 'no dollars'],
  ])('%s', (input, want) => {
    expect(escapeCurrency(input)).toBe(want);
  });

  it('leaves fenced code alone', () => {
    const md = '```sh\nprice=$5 and $10\n```\nCost $5 or $6';
    expect(escapeCurrency(md)).toBe('```sh\nprice=$5 and $10\n```\nCost \\$5 or \\$6');
  });
});

describe('normalizeMathDelimiters (LaTeX’s own \\( \\) and \\[ \\])', () => {
  it('turns \\( … \\) into inline maths and \\[ … \\] into a display block', () => {
    expect(normalizeMathDelimiters('The area is \\( \\pi r^2 \\) here.')).toBe('The area is $\\pi r^2$ here.');
    expect(normalizeMathDelimiters('So\n\\[\nx = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}\n\\]\nDone.')).toBe('So\n\n$$\nx = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}\n$$\n\nDone.');
  });
  it('leaves code alone, fenced or inline, and text without them', () => {
    const fenced = '```latex\n\\( a \\)\n```';
    expect(normalizeMathDelimiters(fenced)).toBe(fenced);
    expect(normalizeMathDelimiters('Write `\\(x\\)` for inline, like \\(x\\).')).toBe('Write `\\(x\\)` for inline, like $x$.');
    expect(normalizeMathDelimiters('Costs $5 and $10.')).toBe('Costs $5 and $10.');
  });
  it('still keeps prices as prices once converted', () => {
    expect(escapeCurrency(normalizeMathDelimiters('Pay $5 for \\(x+1\\).'))).toBe('Pay \\$5 for $x+1$.');
  });
});
