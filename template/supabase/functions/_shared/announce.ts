// 「發公告給顧客：…」 on the secretary account (領航者版). The owner confirms once; the words
// then go over the link to their 事業官方帳號, which broadcasts them and reports back.
import { ANNOUNCE_MARK, BODY_MAX } from './broadcast-model.ts';
import { listLinks, sendErrorText, sendLink } from './links.ts';
import { noticeCard } from './onboarding.ts';
import { apricoStatus } from './outward.ts';
import { setPending, takePending } from './store.ts';

const ASK = /^發公告給顧客\s*[:：]\s*([\s\S]+)$/;

/** The owner's text. Returns true when it was an announcement request (answered here). */
export async function announceAsk(text: string, userId: string, reply: (...m: unknown[]) => Promise<unknown>) {
  const body = text.trim().match(ASK)?.[1]?.trim().slice(0, BODY_MAX);
  if (!body) return false;
  if ((await apricoStatus())?.navigatorMember !== true) {
    await reply(noticeCard('領航者版才能使用', '開通領航者版並打造事業官方帳號後，就能在這裡發公告給顧客。'));
    return true;
  }
  const link = (await listLinks().catch(() => [])).find((l) => l.status === 'active' && l.auto === true);
  if (!link) {
    await reply(noticeCard('還沒有連結事業官方帳號', '兩個帳號都更新到最新版並各打開一次，就會自動連結。'));
    return true;
  }
  await setPending(userId, { announce: { linkId: link.id, text: body } });
  await reply({
    ...noticeCard('📣 發公告給顧客', `${body}\n\n會發給事業官方帳號的所有好友，並使用那個帳號的 LINE 訊息額度。確認送出嗎？`),
    quickReply: {
      items: [
        { type: 'action', action: { type: 'postback', label: '送出', data: 'announce-ok', displayText: '送出' } },
        { type: 'action', action: { type: 'postback', label: '取消', data: 'announce-no', displayText: '取消' } },
      ],
    },
  });
  return true;
}

/** The owner's tap on 送出 / 取消. Returns the reply card, or null when the postback is not ours. */
export async function announcePostback(data: string, userId: string) {
  if (data !== 'announce-ok' && data !== 'announce-no') return null;
  const p: any = await takePending(userId);
  if (data === 'announce-no') return noticeCard('已取消', '公告沒有發出。');
  if (!p?.announce) return noticeCard('已經過期', '請再傳一次「發公告給顧客：內容」。');
  try {
    await sendLink(p.announce.linkId, 'notices', ANNOUNCE_MARK + p.announce.text);
    return noticeCard('已交給事業官方帳號', '群發的結果會再通知你。');
  } catch (e) {
    return noticeCard('沒有送出', sendErrorText((e as Error).message));
  }
}
