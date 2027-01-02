import { z } from 'zod';
import { Role } from './roles.js';

/**
 * Greetings: one system for all of them. A kind says when a greeting comes, a scene how it moves, a sky which colours
 * it has. A new kind, scene or sky is one more line here, and no page has to change.
 */
export const GREETING_KINDS = [
  'story',
  'first',
  'login',
  'back',
  'daily',
  'milestone',
  'arrived',
  'live',
  'closed',
  'birthday',
  'anniversary',
  'occasion',
  'account',
  'access',
] as const;
export const GreetingKind = z.enum(GREETING_KINDS);
export type GreetingKind = z.infer<typeof GreetingKind>;

export const GREETING_SCENES = ['reveal', 'sunrise', 'path', 'confetti', 'cake', 'lights', 'launch', 'seal'] as const;
export const GreetingScene = z.enum(GREETING_SCENES);
export type GreetingScene = z.infer<typeof GreetingScene>;
export const SCENE_NAMES: Record<GreetingScene, string> = {
  reveal: 'Logo reveal',
  sunrise: 'Sun and moon',
  path: 'Path back',
  confetti: 'Cup and confetti',
  cake: 'Cake and balloons',
  lights: 'Festive lights',
  launch: 'Lift-off',
  seal: 'Seal of approval',
};

export const GREETING_SKIES = ['auto', 'royal', 'morning', 'day', 'evening', 'night', 'gold', 'festive'] as const;
export const GreetingSky = z.enum(GREETING_SKIES);
export type GreetingSky = z.infer<typeof GreetingSky>;
export const SKY_NAMES: Record<GreetingSky, string> = {
  auto: 'Fits the moment',
  royal: 'Royal blue',
  morning: 'Morning',
  day: 'Clear day',
  evening: 'Evening',
  night: 'Night',
  gold: 'Gold',
  festive: 'Festive',
};

/** How often a kind may come, whatever happens. `event` is once for each thing it is about. */
export const GREETING_EVERY = ['event', 'signin', 'day', 'week', 'month'] as const;
export const GreetingEvery = z.enum(GREETING_EVERY);
export type GreetingEvery = z.infer<typeof GreetingEvery>;

export const GreetingRule = z.object({
  on: z.boolean(),
  scene: GreetingScene,
  sky: GreetingSky,
  every: GreetingEvery,
  /** Only these roles see it; empty is everyone. */
  roles: z.array(Role),
});
export type GreetingRule = z.infer<typeof GreetingRule>;

const rule = (scene: GreetingScene, sky: GreetingSky, every: GreetingEvery): GreetingRule => ({
  on: true,
  scene,
  sky,
  every,
  roles: [],
});
export const DEFAULT_RULES: Record<GreetingKind, GreetingRule> = {
  story: rule('reveal', 'royal', 'event'),
  first: rule('reveal', 'royal', 'event'),
  login: rule('reveal', 'auto', 'signin'),
  back: rule('path', 'royal', 'event'),
  daily: rule('sunrise', 'auto', 'day'),
  milestone: rule('confetti', 'gold', 'event'),
  arrived: rule('launch', 'day', 'event'),
  live: rule('launch', 'royal', 'event'),
  closed: rule('seal', 'day', 'event'),
  birthday: rule('cake', 'festive', 'event'),
  anniversary: rule('seal', 'gold', 'event'),
  occasion: rule('lights', 'festive', 'event'),
  account: rule('seal', 'royal', 'event'),
  access: rule('seal', 'royal', 'event'),
};

export const KIND_TEXT: Record<GreetingKind, { name: string; when: string }> = {
  story: { name: 'The Samp360 film', when: 'After signing in, once for each person unless you choose more often' },
  first: { name: 'First visit', when: 'The very first time someone signs in' },
  login: { name: 'Signing in', when: 'After signing in' },
  back: { name: 'Welcome back', when: 'After three days or more away' },
  daily: { name: 'Every day', when: 'On Home, by the time of day' },
  milestone: { name: 'Achievement', when: 'When a project reached its target in the last week' },
  arrived: { name: 'New project', when: 'The first time someone opens a project that arrived this week' },
  live: { name: 'Project live', when: 'On a project that went live in the last day' },
  closed: { name: 'Project closed', when: 'On a project that was closed in the last week' },
  birthday: { name: 'Birthday', when: 'On the birthday a person entered themselves' },
  anniversary: { name: 'Work anniversary', when: 'On the start date a person entered themselves' },
  occasion: { name: 'Special day', when: 'On the dates of the message' },
  account: { name: 'Account ready', when: 'At the first sign-in after an account was approved' },
  access: { name: 'Access changed', when: 'At the next sign-in after an admin changed the roles' },
};
/** Those that may fill the screen after signing in. The others are a small card that covers no work. */
export const FILM_KINDS: readonly GreetingKind[] = [
  'story',
  'first',
  'login',
  'back',
  'birthday',
  'anniversary',
  'occasion',
  'account',
  'access',
];

/** `{greeting}` is Good morning, afternoon or evening. The others only fit where there is a project or a year count. */
export const GREETING_WORDS = ['name', 'greeting', 'project', 'years'] as const;
export const wordsFor = (kind: GreetingKind): (typeof GREETING_WORDS)[number][] => [
  'name',
  'greeting',
  ...(['milestone', 'arrived', 'live', 'closed'].includes(kind) ? ['project' as const] : []),
  ...(kind === 'anniversary' ? ['years' as const] : []),
];
const Text = z.string().trim().min(3).max(90);
const Line = z.string().trim().max(160);
const Day = z.iso.date().nullable();
export const GreetingInput = z
  .object({
    kind: GreetingKind,
    title: Text,
    line: Line,
    /** First and last day it may come, every year when `yearly`. Special days need both. */
    from: Day,
    to: Day,
    yearly: z.boolean(),
  })
  .refine((g) => g.kind !== 'occasion' || (g.from && g.to), {
    path: ['from'],
    message: 'A special day needs its dates',
  })
  .refine((g) => !g.from === !g.to, { path: ['to'], message: 'Give both days, or none' })
  .refine((g) => !g.from || !g.to || g.from <= g.to, { path: ['to'], message: 'The last day is before the first' })
  .superRefine((g, ctx) => {
    const fits = wordsFor(g.kind);
    for (const field of ['title', 'line'] as const)
      for (const [all, word] of g[field].matchAll(/\{(.*?)\}/g))
        if (!fits.includes(word as 'name'))
          ctx.addIssue({
            code: 'custom',
            path: [field],
            message: `${all} can't be filled in here. Use ${fits.map((w) => `{${w}}`).join(' or ')}`,
          });
  });
export type GreetingInput = z.infer<typeof GreetingInput>;
export interface GreetingMessage extends GreetingInput {
  /** The key of a built-in message, or the id of one's own. */
  id: string;
  builtIn: boolean;
  edited: boolean;
  archived: boolean;
}

const m = (kind: GreetingKind, list: [title: string, line: string][]) =>
  list.map(([title, line], i) => ({ id: `${kind}-${i + 1}`, kind, title, line, from: null, to: null, yearly: false }));
const day = (id: string, date: string, title: string, line: string) => ({
  id: `occasion-${id}`,
  kind: 'occasion' as const,
  title,
  line,
  from: `2026-${date}`,
  to: `2026-${date}`,
  yearly: true,
});

/**
 * The messages every workspace starts with. Only holidays with a fixed date are built in: the date of Diwali, Holi or
 * Eid moves every year, so an admin adds those with the right day.
 */
export const BUILT_IN_GREETINGS: (GreetingInput & { id: string })[] = [
  ...m('story', [['Welcome, {name}. This is Samp360 DIY.', 'Who we are and how we help, in one minute.']]),
  ...m('first', [
    ['Welcome to Samp360 DIY, {name}', 'Projects arrive by themselves. You choose the people and press Launch.'],
    ['Good to have you here, {name}', 'Home always tells you what to do next. Start there.'],
  ]),
  ...m('login', [
    ['{greeting}, {name}', "Let's make today productive."],
    ['Welcome, {name}', 'Your workspace is ready.'],
    ['{greeting}, {name}', 'Everything is where you left it.'],
    ['Great to see you, {name}', "Let's get things moving."],
    ['{greeting}, {name}', 'Your projects are waiting for you.'],
    ['Hello, {name}', 'A clear plan and a fresh start.'],
    ['Ready when you are, {name}', 'One look at Home shows what needs you.'],
    ['{greeting}, {name}', 'Good research starts with the right people.'],
    ['Welcome, {name}', 'Small steps finish big projects.'],
    ['Nice to see you, {name}', "Let's turn questions into answers."],
    ['{greeting}, {name}', 'Focus on what matters. The rest runs by itself.'],
    ['Hello again, {name}', 'Pick up right where you stopped.'],
  ]),
  ...m('back', [
    ['Welcome back, {name}', 'Home shows what changed while you were away.'],
    ['Great to see you again, {name}', "Let's get things moving."],
    ['You were missed, {name}', 'The latest updates are on Home.'],
    ['Good to have you back, {name}', 'Start with what waits for a decision.'],
  ]),
  ...m('daily', [
    ['{greeting}, {name}', 'A new day, new opportunities.'],
    ['{greeting}, {name}', "Let's make today productive."],
    ['{greeting}, {name}', 'Start with the one thing that matters most.'],
    ['{greeting}, {name}', 'Steady progress beats a perfect plan.'],
    ['{greeting}, {name}', 'Every answer brings a decision closer.'],
    ['{greeting}, {name}', 'Clear goals make light work.'],
    ['{greeting}, {name}', 'Good questions deserve good people.'],
    ['{greeting}, {name}', 'One project at a time.'],
    ['{greeting}, {name}', 'Quality first, speed follows.'],
    ['{greeting}, {name}', 'Finish something small before lunch.'],
    ['{greeting}, {name}', 'The best time to check on a project is now.'],
    ['{greeting}, {name}', 'Good work is quiet work.'],
    ['{greeting}, {name}', 'Every complete counts.'],
    ['{greeting}, {name}', 'Plan it once, and let it run.'],
  ]),
  ...m('milestone', [
    ['{project} reached its target', 'Congratulations, {name}. Another milestone done.'],
    ['Target reached: {project}', 'Well done to everyone who worked on it.'],
    ['That is a wrap for {project}', 'Every complete it needed is in.'],
  ]),
  ...m('arrived', [
    ['New here: {project}', 'Look at what is asked, then choose the people.'],
    ['{project} has arrived', 'The steps below take you to the launch.'],
  ]),
  ...m('live', [
    ['{project} is live', 'Nobody is invited until the first batch goes out.'],
    ['Lift-off for {project}', 'Follow it here, step by step.'],
  ]),
  ...m('closed', [
    ['{project} is closed', 'Its results stay here whenever you need them.'],
    ['{project} is complete', 'Thank you, {name}. On to the next one.'],
  ]),
  ...m('birthday', [
    ['Happy birthday, {name}', 'Have a wonderful day.'],
    ['Many happy returns, {name}', 'Here is to a great year.'],
  ]),
  ...m('anniversary', [
    ['{years} with the team, {name}', 'Thank you for everything you do.'],
    ['Happy work anniversary, {name}', '{years} of good work. Thank you.'],
  ]),
  ...m('account', [
    ['Your account is ready, {name}', 'An admin approved your request. Everything you may do is in the menu.'],
  ]),
  ...m('access', [['Your access has changed, {name}', 'An admin updated your roles, so the menu may look different.']]),
  day('new-year', '01-01', 'Happy New Year, {name}', 'May it bring good projects and good people.'),
  day('republic', '01-26', 'Happy Republic Day, {name}', 'Wishing you a proud and joyful day.'),
  day('independence', '08-15', 'Happy Independence Day, {name}', 'Wishing you a proud and joyful day.'),
  day('christmas', '12-25', 'Merry Christmas, {name}', 'Peace and joy to you and your family.'),
];

/** A greeting ready to be shown. */
export interface Greeting {
  key: string;
  kind: GreetingKind;
  scene: GreetingScene;
  sky: Exclude<GreetingSky, 'auto'>;
  title: string;
  line: string;
  film: boolean;
}

/** What the browser says about the moment: only it knows the person's clock. */
export const GreetingMoment = z.object({
  at: z.enum(['signin', 'open', 'project']),
  /** The person's own date and hour. */
  date: z.iso.date(),
  hour: z.number().int().min(0).max(23),
  projectId: z.uuid().optional(),
});
export type GreetingMoment = z.infer<typeof GreetingMoment>;

/** What a person decides about their own greetings. The birthday has no year, and only they see both dates. */
export const GreetingPrefs = z.object({
  off: z.array(GreetingKind),
  birthday: z
    .string()
    .regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
    .nullable(),
  startedOn: Day,
  sound: z.boolean(),
  volume: z.number().int().min(0).max(100),
});
export type GreetingPrefs = z.infer<typeof GreetingPrefs>;
export const DEFAULT_PREFS: GreetingPrefs = { off: [], birthday: null, startedOn: null, sound: false, volume: 40 };

/** What an admin sets for the workspace. */
export const GreetingSetup = z.object({
  /** Off: nobody is greeted at all. */
  on: z.boolean(),
  /** The most a person gets on one day, sign-in included. */
  perDay: z.number().int().min(1).max(10),
  rules: z.record(GreetingKind, GreetingRule),
});
export type GreetingSetup = z.infer<typeof GreetingSetup>;
export const DEFAULT_SETUP: GreetingSetup = { on: true, perDay: 5, rules: DEFAULT_RULES };
/** Kinds that can come again have a choice of how often; the rest come once for each thing they are about. */
export const KIND_EVERY: Partial<Record<GreetingKind, readonly GreetingEvery[]>> = {
  story: ['event', 'month', 'week', 'day', 'signin'],
  login: ['signin', 'day', 'week', 'month'],
  daily: ['day', 'week', 'month'],
};
export interface GreetingAdmin {
  setup: GreetingSetup;
  messages: GreetingMessage[];
}

export const partOfDay = (hour: number) =>
  hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'day' : hour >= 17 && hour < 21 ? 'evening' : 'night';
export const greetingOf = (hour: number) =>
  ({ morning: 'Good morning', day: 'Good afternoon', evening: 'Good evening', night: 'Good evening' })[partOfDay(hour)];
export const fillGreeting = (text: string, words: Partial<Record<(typeof GREETING_WORDS)[number], string>>) =>
  text.replace(/\{(\w+)\}/g, (all, w: string) => words[w as 'name'] ?? all);

/** Puts a message, a scene and a sky together. */
export function compose(
  kind: GreetingKind,
  rule: Pick<GreetingRule, 'scene' | 'sky'>,
  message: Pick<GreetingMessage, 'title' | 'line'>,
  words: { name: string; hour: number; project?: string; years?: number },
): Omit<Greeting, 'key'> {
  const fill = (t: string) =>
    fillGreeting(t, {
      name: words.name.trim().split(/\s+/)[0] ?? '',
      greeting: greetingOf(words.hour),
      ...(words.project ? { project: words.project } : {}),
      ...(words.years ? { years: words.years === 1 ? 'One year' : `${words.years} years` } : {}),
    });
  return {
    kind,
    scene: rule.scene,
    sky: rule.sky === 'auto' ? partOfDay(words.hour) : rule.sky,
    title: fill(message.title),
    line: fill(message.line),
    film: FILM_KINDS.includes(kind),
  };
}
