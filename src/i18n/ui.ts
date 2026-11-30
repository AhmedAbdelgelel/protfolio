/**
 * One dictionary per language. Add a language by adding an entry here, a content
 * file (about.<lang>.md, work/<lang>/<slug>.md) and letting the routes pick it up.
 *
 * The Arabic here is written as Arabic, not as English in Arabic letters: same
 * meaning, same dry voice, natural sentence order.
 */
export const locales = ['en', 'ar'] as const;
export type Lang = (typeof locales)[number];
export const defaultLang: Lang = 'en';

export const localesInfo = {
  en: { label: 'English', htmlLang: 'en', dir: 'ltr' as const },
  ar: { label: 'العربية', htmlLang: 'ar', dir: 'rtl' as const }
} satisfies Record<Lang, { label: string; htmlLang: string; dir: 'ltr' | 'rtl' }>;

const en = {
  personName: 'Ahmed Abdelgelel',
  jobTitle: 'Backend-Focused Software Engineer',
  navWork: 'Work',
  navAbout: 'About',
  navContact: 'Contact',
  navGithub: 'GitHub',
  otherLanguage: 'العربية',
  otherLanguageShort: 'AR',
  themeLabel: 'Colour theme',
  themeSystem: 'Follow the system',
  themeLight: 'Light',
  themeDark: 'Dark',
  homeTitle: 'Ahmed Abdelgelel — Backend-Focused Software Engineer',
  homeDescription:
    'Software engineer in Cairo. I design backend systems and work with the teams that use them. I’m moving toward forward-deployed engineering and agentic systems.',
  homeIntro:
    'I’m a software engineer in Cairo, and most of my work is on the backend. I like working out how a team gets things done, then building systems they can understand and pick up when something goes wrong.',
  homeMore: 'More about me',
  aboutHeading: 'About',
  aboutTitle: 'Ahmed Abdelgelel',
  aboutDescription:
    'Ahmed Abdelgelel on designing backends, working with customers through launch, and deciding what work to hand off to an agent.',
  onThisPage: 'On this page',
  playFlow: 'Play the flow',
  pauseFlow: 'Pause',
  contact: 'Contact',
  email: 'Email',
  resume: 'Résumé'
} as const;

const ar = {
  personName: 'أحمد عبد الجليل',
  jobTitle: 'مهندس برمجيات يركّز على الباك إند',
  navWork: 'أعمالي',
  navAbout: 'عني',
  navContact: 'تواصل',
  navGithub: 'GitHub',
  otherLanguage: 'English',
  otherLanguageShort: 'EN',
  themeLabel: 'المظهر',
  themeSystem: 'حسب النظام',
  themeLight: 'فاتح',
  themeDark: 'غامق',
  homeTitle: 'أحمد عبد الجليل — مهندس برمجيات يركّز على الباك إند',
  homeDescription:
    'مهندس برمجيات في القاهرة. أصمّم أنظمة الباك إند وأعمل مع الفرق التي تستخدمها. أتجه نحو الهندسة الميدانية وأنظمة الوكلاء.',
  homeIntro:
    'أنا مهندس برمجيات في القاهرة، ومعظم شغلي في الباك إند. أحب أن أفهم كيف ينجز الفريق شغله، ثم أبني نظامًا يستطيع الفريق فهمه والتدخّل عندما يتعطّل شيء.',
  homeMore: 'المزيد عني',
  aboutHeading: 'نبذة عني',
  aboutTitle: 'أحمد عبد الجليل',
  aboutDescription:
    'أحمد عبد الجليل يكتب عن تصميم الباك إند والعمل مع العملاء حتى الإطلاق وكيف يحدّد المهام التي يمكن إسنادها إلى وكيل.',
  onThisPage: 'في هذه الصفحة',
  playFlow: 'شغّل المسار',
  pauseFlow: 'إيقاف',
  contact: 'تواصل',
  email: 'البريد',
  resume: 'السيرة الذاتية'
} as const;

/** The shape of a dictionary, widened so every language can hold its own words. */
export type Dict = { readonly [K in keyof typeof en]: string };
export const ui: Record<Lang, Dict> = { en, ar };
export const dict = (lang: Lang): Dict => ui[lang] ?? ui[defaultLang];

export const isLang = (value: string): value is Lang => (locales as readonly string[]).includes(value);

/** '/' for the default language, '/<lang>/x/' for the others. */
export function localePath(lang: Lang, path = '/'): string {
  const clean = path.startsWith('/') ? path : '/' + path;
  return lang === defaultLang ? clean : '/' + lang + clean;
}

/** Drop a leading /<lang> so paths can be mapped between locales. */
export function stripLocale(pathname: string): string {
  const match = pathname.match(new RegExp('^/(' + locales.join('|') + ')(/.*)?$'));
  if (!match) return pathname === '' ? '/' : pathname;
  return match[2] || '/';
}

/** Which locale a path belongs to. */
export function localeFromPath(pathname: string): Lang {
  const match = pathname.match(new RegExp('^/(' + locales.join('|') + ')(/|$)'));
  const found = match?.[1];
  return found && isLang(found) ? found : defaultLang;
}
