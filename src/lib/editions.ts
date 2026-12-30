const STASH = '5d484fc0654e76006657e0ab';
const CULTIST_CIRCLE = '667298e75ea6b4493c08f266';

/** 各游戏版本开局自带的设施等级，依据 Tarkov Wiki 的 Hideout 页面 */
export const EDITIONS = [
  { id: 'standard', name: 'Standard', base: { [STASH]: 1 } },
  { id: 'left-behind', name: 'Left Behind', base: { [STASH]: 2 } },
  { id: 'prepare-for-escape', name: 'Prepare for Escape', base: { [STASH]: 3 } },
  { id: 'edge-of-darkness', name: 'Edge of Darkness', base: { [STASH]: 4 } },
  { id: 'unheard', name: 'The Unheard', base: { [STASH]: 4, [CULTIST_CIRCLE]: 1 } },
] as const satisfies readonly { id: string; name: string; base: Record<string, number> }[];

export type EditionId = (typeof EDITIONS)[number]['id'];

export const DEFAULT_EDITION: EditionId = 'standard';

export function isEditionId(value: unknown): value is EditionId {
  return EDITIONS.some((e) => e.id === value);
}

export function editionName(edition: EditionId): string {
  return EDITIONS.find((e) => e.id === edition)!.name;
}

export function baseLevel(edition: EditionId, stationId: string): number {
  const base: Record<string, number> = EDITIONS.find((e) => e.id === edition)!.base;
  return base[stationId] ?? 0;
}
