// The card a 定時提醒 sends for one day's events. An event with a place gets a line that
// opens Google Maps with that place searched (a search link: no key, no quota, no AI).
import { mapUrl } from './ics.ts';
import { BRAND } from './onboarding.ts';

export type DayEvent = { time: string; title: string; place?: string | null };

export function eventsCard(title: string, events: DayEvent[]) {
  const rows = events.slice(0, 20).flatMap((e) => [
    { type: 'text', text: `${e.time} ${e.title}`.trim().slice(0, 200), wrap: true, size: 'sm', color: BRAND.ink, margin: 'md' },
    ...(e.place
      ? [
          {
            type: 'text',
            text: `📍 ${e.place}（開地圖）`.slice(0, 120),
            wrap: true,
            size: 'sm',
            color: BRAND.button,
            decoration: 'underline',
            action: { type: 'uri', label: '開地圖', uri: mapUrl(e.place) },
          },
        ]
      : []),
  ]);
  const alt = events.map((e) => `${e.time} ${e.title}${e.place ? `＠${e.place}` : ''}`.trim()).join('、');
  return {
    type: 'flex',
    altText: `${title}：${alt}`.slice(0, 400),
    contents: {
      type: 'bubble',
      size: 'kilo',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: BRAND.accent,
        paddingAll: '12px',
        contents: [{ type: 'text', text: title, weight: 'bold', color: BRAND.ink }],
      },
      body: { type: 'box', layout: 'vertical', backgroundColor: BRAND.paper, contents: rows },
    },
  };
}
