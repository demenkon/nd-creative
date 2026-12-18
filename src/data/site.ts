/**
 * Общие данные сайта: навигация, соцсети, факты.
 * Тексты на русском. Имя — всегда латиницей: Nikita Demenko.
 */

export const NAME = 'Nikita Demenko';

export const nav = [
  { label: 'Работы', href: '#work' },
  { label: 'Услуги', href: '#services' },
  { label: 'Блог', href: '#blog' },
  { label: 'Контакты', href: '#contact' },
];

/** Телефон для Viber (международный формат) */
export const PHONE = '+359877611376';
export const EMAIL = 'demenkonikita@gmail.com';
const VIBER = `viber://chat?number=%2B${PHONE.slice(1)}`;

/** Линейные иконки соцсетей одной стилистики: 24×24, линия 1.6, без заливки.
 *  Появляются слева от ссылки при наведении (в меню и в футере). */
const ico = (d: string) =>
  `<svg class="ulink__arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const icons = {
  instagram: ico('<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="0.6" fill="currentColor"/>'),
  telegram: ico('<path d="M20.5 4 2.8 11.1l5.9 2.2 2 6.4 3.4-4.2 5 3.7L20.5 4Z"/><path d="m8.7 13.3 11.8-9.3-8.4 12"/>'),
  facebook: ico('<circle cx="12" cy="12" r="9"/><path d="M15 8h-1.4A2.6 2.6 0 0 0 11 10.6V21M8.5 13.5H14"/>'),
  linkedin: ico('<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 10.5v6M8 7.5v.01M12 16.5v-6M12 13.2c0-1.6 1-2.7 2.3-2.7s2.2.9 2.2 2.6v3.4"/>'),
  viber: ico('<path d="M12 3c-4.8 0-8 2.6-8 7.4 0 2.7 1 4.6 2.8 5.8V20l2.9-2.3c.7.1 1.5.2 2.3.2 4.8 0 8-2.6 8-7.5S16.8 3 12 3Z"/><path d="M9.7 8.1c.4-.3.9-.2 1.1.2l.6 1.1c.2.4.1.8-.2 1l-.4.3c.3.8 1 1.5 1.8 1.8l.3-.4c.3-.3.7-.4 1-.2l1.1.6c.4.2.5.7.2 1.1-.5.7-1.2 1-2 .8a5.6 5.6 0 0 1-4-4c-.2-.8.1-1.6.5-2.3Z"/>'),
};

/** Соцсети в меню и футере. Viber — чат в приложении, не сайт (поэтому без новой вкладки и не в sameAs). */
export const socials = [
  { label: 'Instagram', href: 'https://www.instagram.com/nkdemenko/', icon: icons.instagram },
  { label: 'Telegram', href: 'https://t.me/nkdemenko', icon: icons.telegram },
  { label: 'Facebook', href: 'https://www.facebook.com/nikita.demenko.50', icon: icons.facebook },
  { label: 'LinkedIn', href: 'https://www.linkedin.com/in/nikita-demenko/', icon: icons.linkedin },
  { label: 'Viber', href: VIBER, app: true, icon: icons.viber },
];

/** Секция «Контакты»: мессенджеры и почта */
export const contacts = [
  { label: 'Telegram', handle: '@nkdemenko', href: 'https://t.me/nkdemenko' },
  { label: 'Instagram', handle: '@nkdemenko', href: 'https://www.instagram.com/nkdemenko/' },
  { label: 'Viber', handle: '+359 877 611 376', href: VIBER, app: true },
  { label: 'Email', handle: EMAIL, href: `mailto:${EMAIL}`, app: true },
];

export const stats = [
  { value: '5+', label: 'лет в дизайне' },
  { value: '50+', label: 'сайтов' },
  { value: '100+', label: 'проектов' },
];

/** Языки сайта. Пока работает только русский, остальные помечены «скоро». */
export const languages = [
  { code: 'RU', label: 'Русский', ready: true },
  { code: 'BG', label: 'Български', ready: false },
  { code: 'EN', label: 'English', ready: false },
];
