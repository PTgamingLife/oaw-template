// 光球模板: ten ready-made sets of puzzle pieces for the most common jobs. A template carries
// each piece's settings already (the same shape the AI would produce, cleaned by the same
// code), so placing one costs no AI quota; the owner changes a piece's words afterwards if
// they want something different, and only that piece goes back to the AI.
// The cue words follow the family secretary's: 行程, 帳, 待辦, 瑣事.
import { cleanParams, cleanTemplate, type Face, type Orb, type Piece, type PieceType } from './orb-model.ts';

type Part = [type: PieceType, text: string, params: Record<string, unknown>];
export type OrbTemplate = {
  id: string;
  name: string;
  where: 'me' | 'group';
  blurb: string;
  face: Face | '';
  template: string;
  parts: Part[];
};

export const ORB_TEMPLATES: OrbTemplate[] = [
  {
    id: 'schedule', name: '行程秘書', where: 'me', blurb: '把行程傳給秘書，早上提醒今天、晚上提醒明天。', face: 'calendar', template: 'month',
    parts: [
      ['record', '記下跟行程有關的內容', { topic: '行程' }],
      ['organize', '做成行事曆放在介面', { as: 'calendar' }],
      ['command', '輸入「行程」就跳出行事曆', { word: '行程', show: 'calendar' }],
      ['push', '早上 07:00 提醒今天的行程', { time: '07:00', day: 'today' }],
      ['push', '晚上 21:00 提醒明天的行程', { time: '21:00', day: 'tomorrow' }],
    ],
  },
  {
    id: 'money', name: '記帳本', where: 'me', blurb: '花了什麼直接說，秘書記成帳，隨時看這個月花多少。', face: 'stats', template: 'total',
    parts: [
      ['record', '記下跟支出有關的內容', { topic: '支出' }],
      ['organize', '依支出類別整理', { as: 'summary', how: '依支出類別' }],
      ['command', '輸入「帳」就打開記帳統計', { word: '帳', show: 'summary' }],
    ],
  },
  {
    id: 'todo', name: '待辦清單', where: 'me', blurb: '想到要做的事就丟給秘書，早上把清單傳給你。', face: 'notes', template: 'todo',
    parts: [
      ['record', '記下要做的事', { topic: '待辦' }],
      ['organize', '整理成待辦清單', { as: 'list' }],
      ['command', '輸入「待辦」就跳出清單', { word: '待辦', show: 'list' }],
      ['push', '早上 08:30 傳待辦清單', { time: '08:30', show: 'list' }],
    ],
  },
  {
    id: 'chores', name: '生活瑣事', where: 'me', blurb: '什麼都可以記，秘書每晚整理成一張張卡片。', face: 'notes', template: 'wall',
    parts: [
      ['record', '記下這個對話裡的所有內容', { topic: '' }],
      ['organize', '整理成行程、記帳、待辦、生活', { as: 'summary' }],
      ['command', '輸入「瑣事」就跳出整理', { word: '瑣事', show: 'summary' }],
    ],
  },
  {
    id: 'family', name: '家庭群組秘書', where: 'group', blurb: '家人在群組聊到的行程和支出自動記下，早上在群組提醒今天的行程。', face: 'calendar', template: 'month',
    parts: [
      ['record', '記下群組裡跟行程和支出有關的內容', { topic: '行程和支出' }],
      ['organize', '做成行事曆放在介面', { as: 'calendar' }],
      ['command', '在群組輸入「行程」就跳出行事曆', { word: '行程', show: 'calendar' }],
      ['push', '早上 07:00 在群組提醒今天的行程', { time: '07:00', day: 'today' }],
    ],
  },
  {
    id: 'tally', name: '群組統計', where: 'group', blurb: '訂便當、團購、報名都能用：大家在群組說要什麼，秘書幫你統計。', face: 'stats', template: 'detail',
    parts: [
      ['stats', '統計便當，每天 11:00 截止，每人以最後一次為準', { subject: '便當', close: '11:00', dedupe: 'last', names: true, word: '統計' }],
    ],
  },
  {
    id: 'divine', name: '每日一卦', where: 'me', blurb: '說「卜卦」，點六次龜殼得到今天的一卦。不用 AI 額度。', face: '', template: '',
    parts: [['divine', '我說「卜卦」就給我今天的一卦', {}]],
  },
  {
    id: 'notice', name: '群組公告', where: 'group', blurb: '在個人對話說「發到群組：內容」，確認後秘書幫你發到群組；群組聊的事也會記下來。', face: 'notes', template: 'list',
    parts: [
      ['announce', '我說「發到群組：…」就發到這個群組', {}],
      ['record', '記下群組裡的重要內容', { topic: '' }],
      ['organize', '整理成條列清單', { as: 'list' }],
    ],
  },
  {
    id: 'remind', name: '每日固定提醒', where: 'me', blurb: '每天固定時間傳一句話給你，例如喝水、吃藥。想提醒別的就改那句話。', face: '', template: '',
    parts: [['push', '每天早上 09:00 提醒我「記得喝水」', { time: '09:00', say: '記得喝水' }]],
  },
  {
    id: 'study', name: '考試學習', where: 'me', blurb: '上傳教材，秘書每晚出選擇題考你，隔天早上複習答錯的。', face: '', template: '',
    parts: [['study', '每晚 21:00 考我上傳的資料，隔天早上 07:30 複習', { time: '21:00', review: '07:30' }]],
  },
];

/** What the page lists: no settings, only what the owner reads. */
export const templateList = () =>
  ORB_TEMPLATES.map((t) => ({ id: t.id, name: t.name, where: t.where, blurb: t.blurb, pieces: t.parts.map(([type, text]) => ({ type, text })) }));

/**
 * The orb after a template was placed on it: its pieces replaced, chained by links, dark until
 * the owner starts it. The conversations it serves are kept when they fit (a personal template
 * on an orb with none takes the owner's own chat); otherwise the owner picks them. Null: no such template.
 */
export function templateOrb(id: string, orb: Orb): Orb | null {
  const t = ORB_TEMPLATES.find((x) => x.id === id);
  if (!t) return null;
  const pieces: Piece[] = t.parts.map(([type, text, params], i) => ({
    id: i + 1,
    type,
    text,
    x: [0.22, 0.7, 0.46][i % 3],
    y: 0.2 + Math.floor(i / 3) * 0.3 + (i % 3 === 2 ? 0.15 : 0),
    params: cleanParams(type, params),
  }));
  const fits = orb.targets.filter((x) => (t.where === 'me' ? x === 'me' : x !== 'me'));
  const targets = fits.length ? fits : t.where === 'me' ? ['me'] : [];
  return {
    ...orb,
    on: false,
    targets,
    target: targets[0] ?? '',
    face: t.face,
    template: cleanTemplate(t.face, t.template),
    pieces,
    links: pieces.slice(1).map((p, i) => [pieces[i].id, p.id] as [number, number]),
  };
}
