// 確認時的五步檢查表 (pure, testable with Node). After the pieces have their settings, the owner is
// shown what the whole orb will do as five steps, written by this program from the settings (not
// by the AI), and asked whether it is right. Things that are missing but break nothing come as
// questions (`hints`); an answer becomes a new piece or is added to an existing one.
import { FACE_NAME, GROUP_ONLY, ME_ONLY, type Orb, type Piece, type PieceType } from './orb-model.ts';

export type Step = { n: number; title: string; lines: string[] };
export type Hint = { code: string; ask: string; example: string; add?: PieceType; edit?: number };

const SHOW: Record<string, string> = { calendar: '接下來 7 天的行程', list: '待辦清單', summary: '行程和待辦的整理', stats: '統計結果' };
const done = (o: Orb, t: PieceType) => o.pieces.filter((p) => p.type === t && p.params) as (Piece & { params: Record<string, any> })[];

/**
 * The five steps. `where` turns a target ('me' or a group id) into a name; `persona` says
 * whether the owner wrote a shared 秘書性格. Only what the owner set appears under 界線: the
 * system's own limits are not listed.
 */
export function orbSteps(orb: Orb, where: (target: string) => string, persona = false): Step[] {
  const rec = done(orb, 'record'),
    cmd = done(orb, 'command'),
    push = done(orb, 'push'),
    stats = done(orb, 'stats'),
    answer = done(orb, 'answer').length > 0,
    study = done(orb, 'study'),
    divine = done(orb, 'divine').length > 0,
    announce = done(orb, 'announce').length > 0;
  const places = orb.targets.map(where).filter(Boolean);
  const groups = orb.targets.filter((t) => t !== 'me').map(where).filter(Boolean);
  const when = [
    ...cmd.map((p) => `你說「${p.params.word}」的時候`),
    ...push.map((p) => `每天 ${p.params.time}`),
    ...rec.map((p) => `每晚 ${p.params.time || '9 點'}（整理）`),
    ...(answer ? ['每一則訊息'] : []),
    ...stats.flatMap((p) => [`有人說「${p.params.word}」的時候`, ...(p.params.close ? [`每天 ${p.params.close}（統計截止）`] : [])]),
    ...study.flatMap((p) => [`每天 ${p.params.time}（小考）`, `每天 ${p.params.review}（複習）`]),
    ...(divine ? ['你說「卜卦」的時候'] : []),
    ...(announce ? ['你在個人對話說「發到群組：…」的時候'] : []),
  ];
  const what = [
    ...rec.map((p) => (p.params.topic ? `對話裡和「${p.params.topic}」有關的內容` : '對話裡所有的文字訊息')),
    ...stats.map((p) => `群組成員登記的「${p.params.subject}」`),
    ...(study.length ? ['你上傳的學習資料'] : []),
  ];
  const how = [
    ...rec.map((p) => `整理成行程、記帳、待辦、生活四類${p.params.how ? `，參考你的分類方式「${p.params.how}」` : ''}`),
    ...stats.map((p) => `統計誰、什麼、幾份${p.params.measures?.length ? `，並估算${p.params.measures.map((m: any) => m.name).join('、')}` : ''}；同一個人${p.params.dedupe === 'sum' ? '多次登記會加總' : '以最後一次為準'}`),
    ...(answer ? ['AI 依秘書性格回覆'] : []),
    ...(study.length ? ['AI 依資料出選擇題，答錯的隔天複習'] : []),
    ...(divine ? ['依你點的六次龜殼成一卦'] : []),
  ];
  const out = [
    ...push.map((p) => `${p.params.time} 傳${p.params.say ? `這句話：「${p.params.say}」` : p.params.day ? `${p.params.day === 'tomorrow' ? '明天' : '今天'}的行程` : (SHOW[p.params.show] ?? '整理')}到${places.join('、') || '這個對話'}`),
    ...(cmd.length ? ['指令的回覆出現在說指令的那個對話'] : []),
    ...(orb.face ? [`LINE 選單按鈕打開「${FACE_NAME[orb.face]}」頁`] : []),
    ...stats.filter((p) => p.params.close).map(() => '統計截止時，結果私訊給你'),
    ...(announce ? [`公告發到${groups.join('、') || '群組'}`] : []),
    ...(answer ? ['回覆出現在同一個對話'] : []),
  ];
  const mixed = orb.targets.includes('me') && groups.length > 0;
  const limits = [
    places.length ? `用在：${places.join('、')}` : '還沒有選對話對象',
    ...rec.filter((p) => p.params.topic).map((p) => `只記「${p.params.topic}」，其他不記`),
    ...(mixed && orb.pieces.some((p) => GROUP_ONLY.includes(p.type)) ? ['「統計」「公告」只在群組運作'] : []),
    ...(mixed && orb.pieces.some((p) => ME_ONLY.includes(p.type)) ? ['「學習」「卜卦」只在個人對話運作'] : []),
    ...(orb.persona ? ['這顆光球有自己的秘書性格'] : persona ? ['依你寫的秘書性格說話'] : []),
  ];
  const fill = (lines: string[], empty: string) => (lines.length ? [...new Set(lines)] : [empty]);
  return [
    { n: 1, title: '什麼時候動', lines: fill(when, '沒有任何時候會動') },
    { n: 2, title: '看哪些內容', lines: fill(what, '不記下任何內容') },
    { n: 3, title: '怎麼處理', lines: fill(how, '不需要處理') },
    { n: 4, title: '結果送到哪', lines: fill(out, '不會主動送出任何東西') },
    { n: 5, title: '你設的界線', lines: fill(limits, '沒有另外設定限制') },
  ];
}

/**
 * Fixed questions about what looks missing but breaks nothing. `organizeAt` is when the nightly
 * run starts for this account ('' = just before 21:00). At most three.
 */
export function orbHints(orb: Orb, organizeAt = ''): Hint[] {
  const rec = done(orb, 'record'),
    push = done(orb, 'push'),
    stats = done(orb, 'stats');
  const has = (t: PieceType) => orb.pieces.some((p) => p.type === t);
  const out: Hint[] = [];
  const reads = push.some((p) => !p.params.say);
  if (rec.length && !has('command') && !reads && !orb.face)
    out.push({ code: 'no_view', ask: '記下來的內容，你想怎麼看？現在沒有指令、提醒或顯示介面可以看到它。', example: '例如：說「行程」就給我看', add: 'command' });
  if (rec.some((p) => p.params.as === 'calendar' || /行程|日程|約/.test(String(p.params.topic))) && !reads)
    out.push({ code: 'no_remind', ask: '要不要在固定時間提醒你記下的行程？', example: '例如：每天早上七點提醒我今天的行程', add: 'push' });
  for (const p of stats)
    if (!p.params.close) out.push({ code: 'no_close', ask: `「${p.params.subject}」的統計沒有截止時間，要設一個嗎？到時間會把結果私訊給你。`, example: '例如：每天 11 點截止', edit: p.id });
  const at = organizeAt || '20:55';
  const late = push.find((p) => !p.params.say && String(p.params.time) >= '12:00' && String(p.params.time) < at);
  if (late && rec.length)
    out.push({ code: 'early_push', ask: `${late.params.time} 的提醒比每晚整理（${organizeAt || '9 點前'}）早，當天才說的內容不會出現在那則提醒裡。要調整整理時間嗎？`, example: '例如：整理改成每天晚上六點', edit: rec[0].id });
  return out.slice(0, 3);
}
