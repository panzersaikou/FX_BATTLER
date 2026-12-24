import type { StoryRole, StorySetting, StoryConfig, StoryState } from '@fx/contracts';

export const settings: StorySetting[] = ['harbor', 'energy', 'quake'];
export const roles: StoryRole[] = ['clerk', 'reporter', 'dealer'];
const prefix = (s: StoryConfig) => 'HEQ'[settings.indexOf(s.setting)] + (roles.indexOf(s.role) + 1);
export const challenge = (s: StoryConfig) => prefix(s) + '-' + s.code;
export const configOf = ({ setting, role, code }: StoryConfig): StoryConfig => ({
  setting,
  role,
  code,
});

// Accept a code on its own or the short, human-readable message from the results page.
export function parseChallenge(raw: string): StoryConfig | undefined {
  const m = raw.toUpperCase().match(/(?:^|[^A-Z0-9])([HEQ])([123])-([0-9]{6})(?![A-Z0-9])/);
  if (!m) return;
  return { setting: settings['HEQ'.indexOf(m[1])], role: roles[Number(m[2]) - 1], code: m[3] };
}
export function rollCode() {
  return String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
}
export const startingUnits = { clerk: 1000, reporter: 2000, dealer: 5000 };
export type Best = { score: number; grade: string; code: string };
const key = (s: StoryConfig) => 'fx-best-v1-' + prefix(s);
export function best(s: StoryConfig): Best | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(key(s)) ?? 'null');
    if (
      Number.isInteger(value?.score) &&
      value.score >= 0 &&
      value.score <= 100 &&
      /^[SABCD]$/.test(value.grade) &&
      typeof value.grade === 'string' &&
      typeof value.code === 'string' &&
      /^\d{6}$/.test(value.code)
    )
      return value;
  } catch {
    /* Results are playable without browser storage. */
  }
}
export function record(s: StoryState) {
  const value = s.result;
  if (!value) return;
  const prev = best(s);
  if (prev && prev.score >= value.score) return prev;
  const update = { score: value.score, grade: value.grade, code: s.code };
  try {
    localStorage.setItem(key(s), JSON.stringify(update));
    return update;
  } catch {
    return;
  }
}
export function guided(enabled?: boolean) {
  try {
    if (enabled !== undefined) localStorage.setItem('fx-play-guide', enabled ? 'on' : 'off');
    return localStorage.getItem('fx-play-guide') !== 'off';
  } catch {
    return enabled ?? true;
  }
}
