// What a new release would touch in THIS owner's setup. A release lists its `impacts`; each
// names, with fixed matchers, the pieces or settings it concerns. This file only matches them
// against the owner's orbs: no AI, and nothing is changed here. Pure, testable with Node.
import { PIECE_NAME, PIECE_TYPES, type Orb, type PieceType } from './orb-model.ts';

export type Impact = {
  id: string;
  // convert: changed automatically, behaves the same. change: behaves differently afterwards.
  effect: 'convert' | 'change';
  text: string;
  match: {
    /** Orbs holding at least one piece of these types. */
    anyPiece?: PieceType[];
    /** Orbs holding all of these types together. */
    allPieces?: PieceType[];
    /** Concerns every account, whatever its orbs hold (a setting, a limit). */
    everyone?: boolean;
  };
};
export type Affected = { id: string; effect: Impact['effect']; text: string; where: { slot: number; name: string; pieces: string[] }[] };

const types = (v: unknown): PieceType[] =>
  (Array.isArray(v) ? v : []).filter((t): t is PieceType => (PIECE_TYPES as readonly string[]).includes(t)).slice(0, 9);

/** A release's impact list as received; anything malformed is dropped. */
export function cleanImpacts(v: unknown): Impact[] {
  return (Array.isArray(v) ? v : [])
    .flatMap((i: any) => {
      const id = typeof i?.id === 'string' && /^[a-z0-9-]{3,40}$/.test(i.id) ? i.id : '';
      const text = typeof i?.text === 'string' ? i.text.trim().slice(0, 200) : '';
      if (!id || !text || !['convert', 'change'].includes(i.effect)) return [];
      const match = { anyPiece: types(i.match?.anyPiece), allPieces: types(i.match?.allPieces), everyone: i.match?.everyone === true };
      if (!match.anyPiece.length && !match.allPieces.length && !match.everyone) return [];
      return [{ id, effect: i.effect as Impact['effect'], text, match }];
    })
    .slice(0, 20);
}

/** The impacts that concern these orbs, with the orbs and pieces they touch. */
export function affected(impacts: Impact[], orbs: Orb[]): Affected[] {
  const out: Affected[] = [];
  for (const i of impacts) {
    const want = [...(i.match.anyPiece ?? []), ...(i.match.allPieces ?? [])];
    const where = orbs
      .filter((o) => o.slot <= 3 && o.pieces.length)
      .filter((o) => {
        const has = (t: PieceType) => o.pieces.some((p) => p.type === t);
        const any = !i.match.anyPiece?.length || i.match.anyPiece.some(has);
        const all = !i.match.allPieces?.length || i.match.allPieces.every(has);
        return want.length > 0 && any && all;
      })
      .map((o) => ({
        slot: o.slot,
        name: o.name,
        pieces: [...new Set(o.pieces.filter((p) => want.includes(p.type)).map((p) => PIECE_NAME[p.type]))],
      }));
    if (where.length || i.match.everyone) out.push({ id: i.id, effect: i.effect, text: i.text, where });
  }
  return out;
}

/** Lines for the LINE card: what changes, and where in this owner's setup. */
export function impactLines(list: Affected[]) {
  return list.map((a) => {
    const where = a.where.map((w) => `${w.name}的「${w.pieces.join('、')}」`).join('、');
    return `${a.effect === 'change' ? '⚠️' : '🔁'} ${a.text}${where ? `（你的${where}）` : ''}`.slice(0, 260);
  });
}

/** What Aprico keeps so its update page can warn before updating: no words the owner wrote. */
export const impactReport = (list: Affected[]) =>
  list.map((a) => ({ id: a.id, effect: a.effect, where: a.where.map((w) => ({ slot: w.slot, name: w.name.slice(0, 12), pieces: w.pieces })) }));
