import type { Faq } from './types';

/** The glossary: one line each, and where there is more to read. */
export const WORDS: { word: string; means: string; more?: string }[] = [
  {
    word: 'Attribute',
    means: 'Something a panel knows about a member, such as age group or employment, that you can filter by.',
    more: '/platform/find-survey-respondents',
  },
  {
    word: 'B2B sample',
    means: 'Respondents who answer as professionals, about their work.',
    more: '/solutions/b2b-research',
  },
  {
    word: 'Batch',
    means: 'A group of invitations that goes out together. Batches keep a field from running past its target.',
    more: '/platform/survey-launch',
  },
  { word: 'Completes', means: 'People who qualified and answered the survey to the end.' },
  {
    word: 'Completion rate',
    means: 'The share of people who qualify and then reach the end.',
    more: '/guides/how-many-people-to-invite',
  },
  {
    word: 'Confidence level',
    means: 'How sure you can be that the true value lies within the margin of error. 95 % is the usual choice.',
    more: '/tools/survey-sample-calculator',
  },
  {
    word: 'CPI',
    means:
      'Cost per interview: what one complete costs, rewards and sample together. In advertising, the same letters mean something else.',
  },
  {
    word: 'Drop-out',
    means: 'Somebody who starts a survey and leaves before the end.',
    more: '/guides/reduce-survey-drop-out',
  },
  {
    word: 'Feasibility',
    means: 'The answer to the question whether enough of the right people can be reached in the time there is.',
    more: '/platform/find-survey-respondents',
  },
  {
    word: 'Fieldwork',
    means: 'The time between the first invitation and the last complete, and all the work in it.',
    more: '/platform/fieldwork-management',
  },
  {
    word: 'HCP',
    means: 'Healthcare professional, such as a doctor, nurse or pharmacist.',
    more: '/solutions/healthcare-research',
  },
  {
    word: 'Incidence rate (IR)',
    means: 'The share of screened people who qualify for the survey.',
    more: '/guides/incidence-rate',
  },
  {
    word: 'Length of interview (LOI)',
    means: 'How long a respondent needs for the survey, usually given as the median in minutes.',
    more: '/guides/length-of-interview',
  },
  {
    word: 'Margin of error',
    means: 'How far a result may lie from the truth because only a part of the people were asked.',
    more: '/tools/survey-sample-calculator',
  },
  {
    word: 'Panel',
    means: 'A group of people who agreed to be invited to surveys and told something about themselves.',
    more: '/panels',
  },
  {
    word: 'Quality flag',
    means: 'A mark on an answer that looks wrong. A person decides what happens to it.',
    more: '/platform/survey-data-quality',
  },
  { word: 'Quota', means: 'The number of completes one group may give.', more: '/guides/survey-quotas' },
  {
    word: 'Quota full',
    means: 'What a respondent hears when enough people of their group have answered.',
    more: '/guides/survey-quotas',
  },
  {
    word: 'Quiet hours',
    means: 'The hours in which no mail goes out, so that nobody is woken by a survey.',
    more: '/platform/survey-invitations',
  },
  {
    word: 'Recontact',
    means: 'Inviting people who took part in an earlier study into a new one.',
    more: '/platform/recontact-surveys',
  },
  {
    word: 'Reconciliation',
    means: 'Comparing your completes with those of the source system or the client until both agree.',
    more: '/platform/survey-data-quality',
  },
  {
    word: 'Response rate',
    means: 'The share of invited people who start the survey.',
    more: '/guides/how-many-people-to-invite',
  },
  { word: 'Sample', means: 'The people who are asked, standing for everybody you want to know about.' },
  {
    word: 'Screen-out',
    means:
      'Somebody whose answers to the first questions show that the survey is not for them. Also called a terminate.',
    more: '/guides/incidence-rate',
  },
  { word: 'Screener', means: 'The first questions of a survey, which find out who qualifies.' },
  {
    word: 'Soft launch',
    means: 'Sending a survey to a few people first, to check it before everybody gets it.',
    more: '/guides/soft-launch-survey',
  },
  {
    word: 'Speeder',
    means: 'Somebody who finishes so fast that they can hardly have read the questions.',
    more: '/platform/survey-data-quality',
  },
  { word: 'Tracker', means: 'A study that is repeated with the same questions, to see what changes over time.' },
];

/** The same question while the app is sold with plans (components/plans.tsx). */
export const COST_WITH_PLANS =
  'That depends on the plan: [see the plans](/#plans). What a single project costs, our team tells you in writing before you decide to launch it.';
export const COST =
  'Using Samp360 DIY is free. Describe a project, and our team answers with its price. You pay only when you decide to launch it.';
export const FAQ: { group: string; items: Faq[] }[] = [
  {
    group: 'About Samp360 DIY',
    items: [
      {
        q: 'What is Samp360 DIY?',
        a: 'A platform that runs the fieldwork of a survey: it finds the right panel members, sends them the survey, reminds them, follows who completes it, and books their points once the client approves. You run it yourself, in your browser.',
      },
      {
        q: 'Who can use it?',
        a: 'Market research agencies, panel and fieldwork teams, in-house insights teams, and researchers in healthcare and B2B. See [who it is for](/solutions).',
      },
      {
        q: 'Which features are there today?',
        a: 'Counting and finding people, launching in full, softly or in batches, automatic invitations and reminders, live results, a delivery forecast, quality flags, rewards, recontact, fourteen reports and an AI copilot. Each one has [its own page](/platform).',
      },
      {
        q: 'Can I build a questionnaire with it?',
        a: 'No. Questionnaires are made in a survey tool, such as SampCode. Samp360 DIY takes over from there, with the people and the field.',
      },
      {
        q: 'Is there a product demonstration?',
        a: 'Yes, two. The [demo](/demo) walks one sample project through the real screens, and the [film](/film) tells the story in one minute. For your own kind of project, ask for a walk-through.',
      },
    ],
  },
  {
    group: 'Getting in',
    items: [
      {
        q: 'How do I register?',
        a: 'If your company has a workspace, press "Ask for one" on the sign-in page and fill in three short steps. An admin of your workspace approves it. If your company is new here, [ask for access](/contact).',
      },
      {
        q: 'How do I log in?',
        a: 'With your workspace name, work e-mail and password, and then a 6-digit code from an authenticator app on your phone. Everybody has this second step.',
      },
      {
        q: 'What do I write under Workspace?',
        a: 'Only some sign-in pages ask for it. It is the short name your company uses, in small letters. A colleague who already signs in knows it.',
      },
      {
        q: 'I forgot my password. What now?',
        a: 'Press "Forgot password?" on the sign-in page. You get a link that works once, for 30 minutes. If your workspace sends no mails, one of your admins gives you the link.',
      },
      {
        q: 'What does it cost?',
        a: COST,
      },
    ],
  },
  {
    group: 'Running a project',
    items: [
      {
        q: 'How do I create a research project?',
        a: 'You do not have to. Projects arrive by themselves from SampTrek or SampCode once an admin has connected them, with quotas, countries and target. You check the audience and press Launch.',
      },
      {
        q: 'Is anybody contacted without me?',
        a: 'Not before you launch. In automatic mode the tool sends within the limits you set. Counting people never contacts anyone.',
      },
      {
        q: 'How many people can get my survey?',
        a: 'That depends on who you look for, so the tool counts them for you before you launch. To plan ahead, use the [sample calculator](/tools/survey-sample-calculator).',
      },
      { q: 'Can one person be a member of several panels?', a: 'Yes, and nobody gets the same survey twice.' },
      {
        q: 'How do I stop everything?',
        a: 'With the emergency stop under Automation. Nothing goes out for any project until somebody with the right role lifts it.',
      },
    ],
  },
  {
    group: 'Data and help',
    items: [
      {
        q: 'How is my information protected?',
        a: 'Two-step sign-in for everybody, eleven roles, a log of every change, and each workspace kept apart inside the database. Names and addresses of panel members are not in the tool at all. Details are on the [security page](/data-security).',
      },
      {
        q: 'Who gives the survey answers a home?',
        a: 'Your survey tool. Samp360 DIY keeps who was invited, by code, and how it ended, never the answers.',
      },
      {
        q: 'How can I get technical support?',
        a: 'Inside the tool, open Help and ask. Your admins see the question and answer there. If you cannot sign in, ask your admin or [write to us](/contact).',
      },
      {
        q: 'How can I ask for a demonstration?',
        a: 'Use the form on the [contact page](/contact) and choose "Show me the tool".',
      },
    ],
  },
];

/** The demo: one sample project on real screens. `spot` is the lit part of the picture, in hundredths. */
export const TOUR: {
  shot: 'home' | 'projects' | 'find-people' | 'launch' | 'soft-launch' | 'reports';
  spot: [x: number, y: number, w: number, h: number];
  title: string;
  text: string;
}[] = [
  {
    shot: 'home',
    spot: [43.8, 36, 54.6, 24],
    title: 'The project is waiting for you',
    text: 'A study about coffee and tea has arrived from SampCode by itself. Home puts it on top, because it is the next thing to do.',
  },
  {
    shot: 'projects',
    spot: [21.5, 68, 76.5, 11],
    title: 'One line says it all',
    text: 'In the project list you see who is asked, where, how many completes there are, and one button with the next step.',
  },
  {
    shot: 'find-people',
    spot: [21.5, 47, 77, 26],
    title: 'Who should answer?',
    text: 'The audience comes with the project. Want to try another one? Choose panels, people and countries here and count. Nobody is contacted.',
  },
  {
    shot: 'launch',
    spot: [2, 23, 96.5, 35],
    title: 'How many should get it?',
    text: 'The launch window shows who can get the survey right now: 609 women and 579 men in this sample project. Type a number for each, or press All.',
  },
  {
    shot: 'soft-launch',
    spot: [23.5, 67.5, 72.5, 22],
    title: 'A few first, then the rest',
    text: 'The soft launch went to 100 people. Look at their answers, and if they are fine, send the survey to the other 900 with one press.',
  },
  {
    shot: 'reports',
    spot: [21.5, 46, 76.5, 47],
    title: 'And out comes a report',
    text: 'Fourteen reports as Excel, CSV or JSON. The invitation funnel shows how the invited became completes.',
  },
];

/** From the first visit to the last report. */
export const STEPS: {
  icon: 'lock' | 'folder-kanban' | 'user-search' | 'rocket' | 'radar' | 'chart-column';
  hue: 'royal' | 'violet' | 'teal' | 'rust' | 'navy' | 'green';
  shot: 'settings' | 'projects' | 'find-people' | 'launch' | 'home' | 'reports';
  title: string;
  text: string;
  more: [string, string];
}[] = [
  {
    icon: 'lock',
    hue: 'royal',
    shot: 'settings',
    title: 'Sign in and connect, once',
    text: 'You sign in with a password and a code from your phone. An admin connects the sources of your projects and the panels. After that, nobody has to think about it again.',
    more: ['Three ways in', '/get-started'],
  },
  {
    icon: 'folder-kanban',
    hue: 'violet',
    shot: 'projects',
    title: 'Your project arrives by itself',
    text: 'SampTrek and SampCode send it over with its quotas, countries and target. It gets a short topic name, and it stands in your list with its next step.',
    more: ['What connects to what', '/integrations'],
  },
  {
    icon: 'user-search',
    hue: 'teal',
    shot: 'find-people',
    title: 'The right people are found',
    text: 'The tool reads from the project who is needed and counts who can be reached. You change what you want, and count again as often as you like.',
    more: ['Find survey respondents', '/platform/find-survey-respondents'],
  },
  {
    icon: 'rocket',
    hue: 'rust',
    shot: 'launch',
    title: 'You type a number and launch',
    text: 'How many people, how many points, and whether it goes to all, to a few first, or in batches. Invitations and reminders follow by themselves.',
    more: ['Everything about launching', '/platform/survey-launch'],
  },
  {
    icon: 'radar',
    hue: 'navy',
    shot: 'home',
    title: 'You watch it fill up',
    text: 'Completes, who qualifies, and how long it takes, for each quota. If a project falls behind, you hear it early enough.',
    more: ['Live fieldwork', '/platform/fieldwork-management'],
  },
  {
    icon: 'chart-column',
    hue: 'green',
    shot: 'reports',
    title: 'You check, close and report',
    text: 'A person decides on doubtful answers. The client approves, the members get their points, and the report is a file you can send on.',
    more: ['All reports', '/platform/survey-reports'],
  },
];
