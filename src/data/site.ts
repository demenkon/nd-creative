/**
 * Общие данные сайта: навигация, соцсети, факты.
 * Тексты на русском. Имя — всегда латиницей: Nikita Demenko.
 */

export const NAME = 'Nikita Demenko';

export const nav = [
  { label: 'Работы', href: '#work' },
  { label: 'Услуги', href: '#services' },
  { label: 'Обо мне', href: '#about' },
  { label: 'Блог', href: '#blog' },
  { label: 'Контакты', href: '#contact' },
];

export const socials = [
  { label: 'Instagram', href: 'https://www.instagram.com/nkdemenko/' },
  { label: 'Telegram', href: 'https://t.me/nkdemenko' },
  { label: 'Behance', href: 'https://www.behance.net/nikita_demenko' },
  { label: 'Facebook', href: 'https://www.facebook.com/nikita.demenko.50' },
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
