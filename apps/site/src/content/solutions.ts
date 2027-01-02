import type { Solution } from './types';

/** For whom. The examples of a day are examples, and contain no numbers that somebody could take for a promise. */
export const SOLUTIONS: Solution[] = [
  {
    path: '/solutions/market-research-agencies',
    hue: 'violet',
    icon: 'building-complex',
    h1: 'Survey sample for market research agencies',
    lead: 'Your client asks whether it can be done, and by when. Give an answer from a real count, and start the field the same day they say yes.',
    short: 'Answer feasibility from a count, launch the same day, keep the client out of sight.',
    shot: 'find-people',
    days: [
      [
        'The request',
        'A client wants people who drink oat milk in three countries. You count them while you are still on the phone.',
      ],
      ['The yes', 'The project arrives from SampTrek or SampCode with its quotas. You open the launch window.'],
      ['The start', 'A soft launch goes to a few. The answers look right, so one press sends it to the rest.'],
      ['The report', 'The field report is an Excel file, not an evening of copying.'],
    ],
    parts: [
      {
        title: 'Your client stays your client',
        text: [
          'Members see a short topic such as "Coffee and tea". The client and the full project name are not shown to them, and project pages leave the client out as well.',
        ],
      },
      {
        title: 'Say no early, or say yes safely',
        text: [
          'The expensive mistakes in an agency happen before the field: a promise made on a guess. [Counting people first](/platform/find-survey-respondents) and checking the sums with the [sample calculator](/tools/survey-sample-calculator) takes that guess away.',
        ],
      },
      {
        title: 'Copy what worked',
        text: [
          'Save the setup of a good project as a template, or copy it straight into the next one. The second wave of a tracker starts where the first one ended.',
        ],
      },
    ],
    faqs: [
      {
        q: 'Do respondents see our client?',
        a: 'No. They see the short name you type at launch. The client is left out of project pages too.',
      },
      {
        q: 'Can we build the questionnaire here?',
        a: 'No. Questionnaires are made in your survey tool, such as SampCode. Samp360 DIY finds the people, sends the survey and runs the field.',
      },
    ],
    related: ['/platform/survey-launch', '/solutions/b2b-research', '/guides/incidence-rate'],
  },
  {
    path: '/solutions/fieldwork-teams',
    hue: 'rust',
    icon: 'workflow',
    h1: 'For panel and fieldwork teams who run many projects',
    lead: 'Twenty projects, six countries, four deadlines this week. One list that always shows the next step of each.',
    short: 'One list for all projects, batches that follow by themselves, and alerts when one slips.',
    shot: 'projects',
    days: [
      ['8:30', 'The morning summary names two projects that are behind. You open them from the message.'],
      ['9:00', 'One needs more people. You type how many, and they get it today.'],
      ['13:00', 'A quota is full, so its invitations stop. The others go on.'],
      ['17:30', 'You go home. Reminders and batches keep to quiet hours without you.'],
    ],
    parts: [
      {
        title: 'The next step, for every project',
        text: [
          'The list shows state, countries, completes and one button: Launch, Open or Resume. Filter by what is live, paused, on hold or not launched yet.',
        ],
      },
      {
        title: 'Eleven roles, so nobody steps on a toe',
        text: [
          'From supply head to read-only. People see the pages their role allows and nothing else, and the [activity log](/data-security) remembers who changed what.',
        ],
      },
      {
        title: 'Questions of members, answered in one place',
        text: [
          'When a member asks about a survey, the question stands under Member questions. You write the answer there, and the panel sends it.',
        ],
      },
    ],
    faqs: [
      {
        q: 'Can sending run without us?',
        a: 'Yes, within limits you set for each project. It stops when something looks wrong, and the emergency stop ends all of it at once.',
      },
      {
        q: 'Which alerts are there?',
        a: 'By mail, Slack, Google Chat or Microsoft Teams, and a summary every morning if you want one.',
      },
    ],
    related: ['/platform/survey-invitations', '/platform/fieldwork-management', '/integrations'],
  },
  {
    path: '/solutions/insights-teams',
    hue: 'royal',
    icon: 'users',
    h1: 'DIY market research sample for insights teams',
    lead: 'You know what you want to ask. You should not need a fieldwork degree to get it answered by the right people.',
    short: 'Run your own fieldwork in four clear steps, in plain words.',
    shot: 'home',
    days: [
      ['Monday', 'Marketing wants to know what parents think of a new pack. The survey is ready.'],
      ['Tuesday', 'You count parents in your two markets and see that there are enough.'],
      ['Wednesday', 'You launch to a few, look at the answers, and send the rest.'],
      ['The week after', 'The target is full. You present answers, not excuses.'],
    ],
    parts: [
      {
        title: 'Plain words everywhere',
        text: [
          'The tool says "people can get it now", not "available sample after exclusions". Where a trade word is needed, our [glossary](/glossary) explains it in one line.',
        ],
      },
      {
        title: 'Hard to do wrong',
        text: [
          'Counting contacts nobody. Launching shows how many people you are about to reach. A soft launch protects you from a mistake in the questionnaire. And nothing is sent before you say so.',
        ],
      },
      {
        title: 'Learn it by using it',
        text: [
          'Every page has help. A demo workspace with made-up projects lets new colleagues practise, labelled so that nobody mixes it up with real work.',
        ],
      },
    ],
    faqs: [
      {
        q: 'Do we need our own panel?',
        a: 'No. The people come from Turn2Opinion, MyFrequentRewards and MyHealthOpinions.',
      },
      {
        q: 'How long until a new colleague can use it?',
        a: 'The path is four steps long, and the demo workspace is there to practise. Ask us for a walk-through and judge for yourself.',
      },
    ],
    related: ['/how-it-works', '/demo', '/tools/survey-sample-calculator'],
  },
  {
    path: '/solutions/healthcare-research',
    hue: 'teal',
    icon: 'heart-pulse',
    h1: 'Healthcare survey panel for patients and professionals',
    lead: 'Health is the most personal topic there is. MyHealthOpinions brings patients, caregivers and healthcare professionals, and the tool treats them with the care the topic needs.',
    short: 'Patients, caregivers and professionals, with health topics kept out of every invitation.',
    shot: 'find-people',
    days: [
      ['The briefing', 'A study looks for pharmacists in the United States.'],
      ['The count', 'You choose healthcare professionals and the country, and see how many can be reached.'],
      ['The invitation', 'The mail names a neutral topic. The condition is never in it.'],
      ['The field', 'Few people qualify in such studies, so you watch the incidence rate from the first day.'],
    ],
    parts: [
      {
        title: 'A topic that is never written down',
        text: [
          'The name a member reads must not reveal the client or a health topic, and the launch window says so right at the field. Whoever looks over a shoulder learns nothing.',
        ],
      },
      {
        title: 'Health details stay where they belong',
        text: [
          "Filters that touch sensitive health information are not offered in Samp360 DIY. Such answers stay with the panel, which holds the consent of its members. Nobody's health is guessed from being a member of a health panel.",
        ],
      },
      {
        title: 'Small groups, planned properly',
        text: [
          'Rare audiences need more invitations and more patience. Work out both with the [sample calculator](/tools/survey-sample-calculator), and read how to live with a [low incidence rate](/guides/incidence-rate).',
        ],
      },
    ],
    faqs: [
      {
        q: 'Can I filter by medical condition?',
        a: 'Not in Samp360 DIY. Sensitive health attributes are refused here on purpose. Use screening questions in the survey, where the member decides what to tell.',
      },
      {
        q: 'Which healthcare audiences are there?',
        a: 'Healthcare professionals, patients and caregivers can be chosen as types of people. Count them for your country before you plan.',
      },
    ],
    related: ['/panels', '/data-security', '/guides/incidence-rate'],
  },
  {
    path: '/solutions/b2b-research',
    hue: 'slate',
    icon: 'briefcase-business',
    h1: 'B2B survey respondents, planned with open eyes',
    lead: 'Business professionals are harder to find than shoppers, and more of them are screened out. The answer is to know that on day one.',
    short: 'Business professionals, and a plan that fits how rare they are.',
    shot: 'projects',
    days: [
      ['The wish', 'IT decision makers in companies with more than 500 people.'],
      ['The count', 'You choose business professionals and the profile questions that fit.'],
      ['The sums', 'If one in ten qualifies, a hundred completes need a thousand people who start.'],
      ['The batches', 'Groups go out one after the other, so you never send more than you need.'],
    ],
    parts: [
      {
        title: 'Filters do half of the screening',
        text: [
          'Every profile question you can filter by, such as employment, is one your survey does not have to screen for. Fewer people are turned away, and the incidence rate goes up.',
        ],
      },
      {
        title: 'Working hours matter',
        text: [
          'Professionals answer on working days, between meetings. Batches let you send on the days and at the hours that suit them, and quiet hours keep the weekend free.',
        ],
      },
      {
        title: 'Look twice at the fast ones',
        text: [
          'A reward for professionals attracts people who are none. [Quality flags](/platform/survey-data-quality) point at answers that came too fast, and a person decides about each.',
        ],
      },
    ],
    faqs: [
      {
        q: 'What is a normal incidence rate for B2B?',
        a: 'It depends wholly on who you look for, so we do not quote one. Run a soft launch and measure yours after the first answers.',
      },
      {
        q: 'Can I reach people by company size or role?',
        a: 'By the profile questions the panels ask. The filter list shows what is there for your country, with a count.',
      },
    ],
    related: [
      '/platform/find-survey-respondents',
      '/guides/how-many-people-to-invite',
      '/solutions/market-research-agencies',
    ],
  },
];
