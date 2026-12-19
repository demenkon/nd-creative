/**
 * Отправка заявки (калькулятор и будущие формы).
 *
 * Сайт статичный (GitHub Pages), поэтому заявку принимает внешний обработчик —
 * адрес задаётся в PUBLIC_LEAD_ENDPOINT (см. .env.example). План: небольшой Cloudflare Worker,
 * который пересылает заявку в Telegram-бота и на почту; ключи бота и почты живут только там,
 * в коде сайта их нет.
 *
 * Пока адрес не задан, sendLead честно возвращает ошибку — форма показывает сообщение об ошибке.
 */
export type Lead =
  | {
      source: 'calculator';
      siteType: string;
      brief: string;
      timing: string;
      name: string;
      method: string;
      contact: string;
      page: string;
    }
  | {
      /** форма на странице «Контакты» */
      source: 'contact';
      topics: string[];
      name: string;
      contact: string;
      message: string;
      page: string;
    };

const ENDPOINT = import.meta.env.PUBLIC_LEAD_ENDPOINT as string | undefined;

/** Страница «Спасибо» — появится позже отдельной страницей */
export const THANKS_URL = `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}spasibo/`;

export async function sendLead(lead: Lead): Promise<void> {
  if (!ENDPOINT) throw new Error('[lead] PUBLIC_LEAD_ENDPOINT не задан — отправка ещё не подключена');
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(lead),
  });
  if (!res.ok) throw new Error(`[lead] обработчик ответил ${res.status}`);
}
