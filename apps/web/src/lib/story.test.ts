import { it, expect, vi, afterEach } from 'vitest';
import { storyConfigSchema, type StoryState } from '@fx/contracts';
import {
  best,
  record,
  settings,
  roles,
  parseChallenge,
  challenge,
  configOf,
  guided,
} from './story';
import { newId } from './id';

afterEach(() => vi.unstubAllGlobals());

it('preserves the character, setting, and all six digits even inside a shared scorecard', () => {
  const all = new Set<string>();
  for (const setting of settings)
    for (const role of roles)
      for (const code of ['000000', '000004', '202612', '999999']) {
        const value = { setting, role, code };
        const id = challenge(value);
        all.add(id);
        expect(parseChallenge('FX BATTLER · ' + id.toLowerCase() + ' · 收盘')).toEqual(value);
        expect(storyConfigSchema.parse(configOf({ ...value }))).toEqual(value);
      }
  expect(all.size).toBe(36);
  for (const input of [
    '',
    'AAH1-000004',
    'E4-111111',
    'Q3-00000',
    'H1-0000022',
    'E0-111111',
    'Q3-000002x',
  ])
    expect(parseChallenge(input)).toBeUndefined();
});
const config = { role: 'reporter', setting: 'quake', code: '019020' } as const;
const finish = (score: number, code = '019020') =>
  ({ ...config, code, result: { score, grade: 'A' } }) as StoryState;
it('keeps the highest result per role and scene and does not replace it when retrying', () => {
  const memory = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => memory.get(k),
    setItem: (k: string, s: string) => memory.set(k, s),
  });
  record(finish(80));
  record(finish(87, '113355'));
  record(finish(82));
  expect(best(config)).toEqual({ score: 87, grade: 'A', code: '113355' });
  expect(best({ ...config, role: 'clerk' })).toBeUndefined();
  expect(best({ ...config, setting: 'energy' })).toBeUndefined();
  expect(guided()).toBe(true);
  guided(false);
  expect(guided()).toBe(false);
});
it('tolerates corrupt or unavailable local storage without blocking a shift', () => {
  vi.stubGlobal('localStorage', { getItem: () => '{truncated' });
  expect(best(config)).toBeUndefined();
  vi.stubGlobal('localStorage', undefined);
  expect(record(finish(85))).toBeUndefined();
  expect(guided(false)).toBe(false);
});
it('generates valid distinct request IDs without the secure-context randomUUID convenience method', () => {
  const getRandomValues = crypto.getRandomValues.bind(crypto);
  vi.stubGlobal('crypto', { getRandomValues });
  const ids = Array.from({ length: 50 }, () => newId());
  expect(new Set(ids).size).toBe(50);
  for (const id of ids)
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
