/**
 * Общие данные сайта: навигация, соцсети, факты.
 * Тексты на русском. Имя — всегда латиницей: Nikita Demenko.
 */

export const NAME = 'Nikita Demenko';

/** Корень сайта с учётом base ('/nd-creative/'). Ссылки на блоки главной — HOME + '#id':
 *  на главной это плавная прокрутка (scripts/smooth-anchors), с других страниц — переход. */
export const HOME = import.meta.env.BASE_URL.replace(/\/?$/, '/');
export const CONTACTS_URL = `${HOME}kontakty/`;
export const WORKS_URL = `${HOME}raboty/`;
export const SERVICES_URL = `${HOME}uslugi/`;
/** Калькулятор стоимости сайта на главной */
export const CALC_URL = `${HOME}#calculator`;

export const nav = [
  { label: 'Работы', href: WORKS_URL },
  { label: 'Услуги', href: SERVICES_URL },
  { label: 'Блог', href: `${HOME}blog/` },
  { label: 'Контакты', href: CONTACTS_URL },
];

/** Телефон для Viber (международный формат) */
export const PHONE = '+359877611376';
export const EMAIL = 'demenkonikita@gmail.com';
const VIBER = `viber://chat?number=%2B${PHONE.slice(1)}`;

/** Соцсети в меню и футере. Viber — чат в приложении, не сайт (поэтому без новой вкладки и не в sameAs). */
export const socials = [
  { label: 'Instagram', href: 'https://www.instagram.com/nkdemenko/' },
  { label: 'Telegram', href: 'https://t.me/nkdemenko' },
  { label: 'Facebook', href: 'https://www.facebook.com/nikita.demenko.50' },
  { label: 'LinkedIn', href: 'https://www.linkedin.com/in/nikita-demenko/' },
  { label: 'Viber', href: VIBER, app: true },
];

/** Threads пока только на странице 404 (в «Соцсетях» он помечен «Скоро») */
export const THREADS_URL = 'https://www.threads.com/@nkdemenkoo';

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
