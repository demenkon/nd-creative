/**
 * Блог — карусели из Instagram (@nkdemenko). Добавить пост:
 *  1) первый слайд карусели → src/assets/blog/<код поста>.jpg (код — часть ссылки instagram.com/p/<код>/);
 *  2) строка в posts ниже (новые — сверху): код, рубрика, заголовок, дата.
 * Обложку сайт сам пережимает в лёгкий webp под нужные размеры.
 */

export const rubrics = [
  { id: 'raboty', label: 'Работы' },
  { id: 'biznesu', label: 'Бизнесу' },
  { id: 'ii', label: 'ИИ и тренды' },
  { id: 'lichnoe', label: 'Личное' },
] as const;

export type RubricId = (typeof rubrics)[number]['id'];

export type Post = {
  /** код поста: instagram.com/p/<code>/ */
  code: string;
  rubric: RubricId;
  title: string;
  /** дата публикации, ГГГГ-ММ-ДД */
  date: string;
};

export const posts: Post[] = [
  { code: 'Df5nWjPDCFN', rubric: 'ii', title: 'GTA VI — последний шедевр, созданный людьми', date: '2026-11-18' },
  { code: 'DfzkulAjEL1', rubric: 'biznesu', title: 'Проверка на кликбейт', date: '2026-11-16' },
  { code: 'DfpgCvYDKIt', rubric: 'ii', title: 'Котики захватили интернет', date: '2026-11-12' },
  { code: 'DfnM9VjDNDu', rubric: 'raboty', title: 'Айдентика для NEXVOLT Group', date: '2026-11-11' },
  { code: 'DfiJ8A9FynW', rubric: 'biznesu', title: 'Как заработать 1 000 000 $ в Instagram за 2 часа', date: '2026-11-09' },
  { code: 'DfcZbUYl3AX', rubric: 'ii', title: 'ИИ — пузырь, и он может лопнуть', date: '2026-11-07' },
  { code: 'DfUM7EAl9Lc', rubric: 'biznesu', title: 'Сайты за 10 000 $ не работают', date: '2026-11-04' },
  { code: 'DfR95bHF6N3', rubric: 'raboty', title: 'Сайт для диджея и ведущего мероприятий', date: '2026-11-03' },
  { code: 'DfDUoonl96M', rubric: 'lichnoe', title: 'А кто сказал, что у тебя должно получиться?', date: '2026-10-28' },
  { code: 'De_YNe6l-_r', rubric: 'biznesu', title: 'Зачем платить дизайнеру в 2026 году?', date: '2026-10-27' },
  { code: 'De7jYRJl2Eg', rubric: 'lichnoe', title: '5 лет в дизайне', date: '2026-10-25' },
];

export const postUrl = (code: string) => `https://www.instagram.com/p/${code}/`;
