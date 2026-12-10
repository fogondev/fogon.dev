import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('../src/components/Faq.astro', import.meta.url), 'utf8');
const questions = [...source.matchAll(/^\s+q: '(.*)',$/gm)].map((m) => m[1]);
const answers = [...source.matchAll(/^\s+a: '(.*)',$/gm)].map((m) => m[1]);

describe('Faq items', () => {
  it('adds the follow-progress entry last, right after "Can I use it today?"', () => {
    expect(questions.at(-2)).toBe('Can I use it today?');
    expect(questions.at(-1)).toBe('How do I follow progress?');
  });

  it('uses the exact answer text', () => {
    expect(answers.at(-1)).toBe(
      'Read the devlog and star fogondev/fogon on GitHub; every release is announced there.',
    );
  });

  it('keeps the existing entries in order', () => {
    expect(questions.slice(0, 6)).toEqual([
      'Is Fogón open source?',
      'What does Fogón do?',
      'Which AI providers does it support?',
      'Where does it run?',
      'Is it free?',
      'Can I use it today?',
    ]);
  });
});
