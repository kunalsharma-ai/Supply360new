import type { Feature } from './types';

/**
 * What the product does, one page each. Every sentence describes something that works in the application today
 * (compare apps/web/src/lib/help.ts). Change it together with the feature.
 */
export const FEATURES: Feature[] = [
  {
    path: '/platform/find-survey-respondents',
    hue: 'teal',
    icon: 'user-search',
    h1: 'Find survey respondents, and count them first',
    lead: 'Describe who you need and see how many people can be reached. Counting contacts nobody, so you can try as many versions as you like before you promise a number to a client.',
    shot: 'find-people',
    card: {
      does: 'Counts how many panel members match your audience.',
      solves: 'Promising a sample size before anyone has checked it.',
      gives: 'A real number, split by panel, country and type of person.',
    },
    parts: [
      {
        title: 'From a description to a number',
        text: [
          'Choose the panels, the kind of person, the countries and the filters. Press Count people. You see the total and how it splits, and you can change one filter and count again.',
          'A person has to match every filter you add, so the count falls with each one. That is the quickest way to see which wish of a briefing makes a study expensive.',
        ],
        list: [
          [
            'Kinds of people',
            'Consumers, business professionals, healthcare professionals, patients and caregivers. Adults, parents or teens.',
          ],
          ['Countries', 'One or many. None chosen means everywhere the panels are.'],
          ['Attributes', 'The profile questions the panels ask, such as gender, age or employment.'],
          [
            'Reachability',
            'Only members with a verified mail address, when a sure delivery matters more than a large number.',
          ],
        ],
      },
      {
        title: 'Why the number is honest',
        text: [
          'Some members match and still cannot be invited: they have not accepted the terms, asked for no mails, have no working address, or got enough mails lately. They are left out, and the launch window lists each reason with its number.',
          'You never see a name or an address here. The tool works with member codes, and personal details stay in the panel database. More about that on the [security page](/data-security).',
        ],
      },
      {
        title: 'Keep an audience for next time',
        text: [
          'Save an audience under a name and start the next study from it. Trackers and repeat studies begin with the same people definition each time, not with a copy from an old mail.',
        ],
      },
    ],
    faqs: [
      {
        q: 'Does counting people contact them?',
        a: 'No. It only asks how many match. Nobody is held, mailed or told.',
      },
      {
        q: 'What if the count is zero?',
        a: 'Remove a filter or a country, or choose more than one type of person. Each filter you add has to be met by everybody who is counted.',
      },
      {
        q: 'Can I see who the people are?',
        a: 'You see member codes, never names or addresses. Personal details stay in the panel database.',
      },
    ],
    related: ['/platform/survey-launch', '/panels', '/tools/survey-sample-calculator'],
  },
  {
    path: '/platform/survey-launch',
    hue: 'violet',
    icon: 'rocket',
    h1: 'Launch a survey from one window',
    lead: 'Who gets it, how many, for how many points, and how it goes out. Four answers in one window, and one button that does the rest.',
    shot: 'launch',
    card: {
      does: 'Sends a survey to as many people as you type.',
      solves: 'Separate lists, holds and hand-overs before a field start.',
      gives: 'A project that is live minutes after you open it.',
    },
    parts: [
      {
        title: 'Four answers, one button',
        text: [
          'The window fills itself in from the project. You check it, change what you want, and press Launch and send.',
        ],
        list: [
          [
            'Who gets it',
            'For every quota you see how many people can get the survey right now. Type how many should, or press All.',
          ],
          ['What they read', 'The name members see. Never the client, never the full project name.'],
          ['What they earn', 'Reward points, always typed by a person.'],
          ['How it goes out', 'Full launch, soft launch or batches. What the client ordered is already chosen.'],
        ],
      },
      {
        title: 'Full launch, soft launch or batches',
        text: [
          'A full launch sends the survey to everybody you chose at once. A soft launch sends it to a few, waits for you to look at the answers, and sends the rest with one press. In batches, a group gets it and the next group follows by itself after the time you set.',
          'Not sure which one? Our guide to the [soft launch of a survey](/guides/soft-launch-survey) says how many people are enough and what to check.',
        ],
        shot: 'soft-launch',
      },
      {
        title: 'It thinks of the night for you',
        text: [
          'When it is night in a country, the window says so and sends there in the morning, unless you decide otherwise. And nobody gets the same survey twice, even when they are a member of several panels you chose.',
        ],
      },
    ],
    faqs: [
      {
        q: 'Does launching always send mails?',
        a: 'Only to as many people as you type. With "Launch only, send later" the project goes live and nobody is contacted yet.',
      },
      {
        q: 'Can I send to more people later?',
        a: 'Yes. Open the live project, press "Send to more people", and type how many. You can stop a running send at any time.',
      },
      {
        q: 'Where do projects come from?',
        a: 'They arrive by themselves from SampTrek and SampCode once an admin has connected them. You do not type them in.',
      },
    ],
    related: ['/platform/survey-invitations', '/platform/find-survey-respondents', '/guides/soft-launch-survey'],
  },
  {
    path: '/platform/survey-invitations',
    hue: 'rust',
    icon: 'bell-ring',
    h1: 'Survey invitations and reminders that run themselves',
    lead: 'Decide once who may send, when and how often. The tool keeps to it, day after day, and stops the moment you say stop.',
    shot: 'automation',
    card: {
      does: 'Sends invitations and reminders within your limits.',
      solves: 'Sending by hand, at odd hours, to people who got three mails already.',
      gives: 'Members who are not annoyed, and a field that moves overnight.',
    },
    parts: [
      {
        title: 'Three ways to send, for three levels of trust',
        text: [
          'Choose for each project how much the tool may do alone. Most teams start by hand and move on after the first good project.',
        ],
        list: [
          ['Manual', 'You press a button for every batch. Good for the first project.'],
          ['Semi-automatic', 'Each batch is prepared for you and goes out after a person approves it.'],
          ['Automatic', 'Batches go out within your limits, and stop when something looks wrong.'],
        ],
      },
      {
        title: 'Reminders that know when to stop',
        text: [
          'Choose the days: one, two, three, five or seven after the survey was sent. A reminder goes only to people who have not opened the survey, and the series ends as soon as they do.',
          'Quiet hours hold everything back at night. A limit on mails per member keeps one busy person from being asked by everybody.',
        ],
      },
      {
        title: 'One button that stops everything',
        text: [
          'The emergency stop ends all sending for all projects until somebody with the right role lifts it. It asks for a reason and writes it into the activity log.',
        ],
      },
    ],
    faqs: [
      {
        q: 'How many reminders do people get?',
        a: 'As many as you tick for the project, until they open the survey. The project page lists who was invited, and you can send one reminder by hand.',
      },
      {
        q: 'When are mails held back?',
        a: 'During quiet hours, while a project is paused or on hold, and while the emergency stop is on.',
      },
      {
        q: 'Will a member get mails from several projects at once?',
        a: 'They can be invited to more than one survey, within the limit on mails per week and month that protects every member.',
      },
    ],
    related: ['/platform/survey-launch', '/platform/recontact-surveys', '/guides/how-many-people-to-invite'],
  },
  {
    path: '/platform/fieldwork-management',
    hue: 'navy',
    icon: 'radar',
    h1: 'Fieldwork management while it happens',
    lead: 'How many completes are in, who qualifies, how long the survey takes, and whether you get there in time. For one project, or for all of them together.',
    shot: 'home',
    card: {
      does: 'Shows completes, incidence rate and survey length live.',
      solves: 'Finding out on Friday that Monday was already too slow.',
      gives: 'A warning early enough to do something about it.',
    },
    parts: [
      {
        title: 'The first screen says what to do next',
        text: [
          'Home does not greet you with forty charts. It lists the projects that wait for a decision, then completes against the target, the last fourteen days, and what ends next.',
        ],
        shot: 'projects',
      },
      {
        title: 'Three numbers that decide a field',
        text: ['Every project page follows the same three numbers, because they explain nearly every delay.'],
        list: [
          ['Completes', 'Against the target, for each quota and country.'],
          [
            'Incidence rate',
            'How many of those who started qualify. Read [what incidence rate means](/guides/incidence-rate).',
          ],
          [
            'Length of interview',
            'How long people really take. Read [why the median matters](/guides/length-of-interview).',
          ],
        ],
      },
      {
        title: 'A forecast, not a feeling',
        text: [
          'From how the field behaves so far, the forecast estimates how many invitations are still needed and whether the target is at risk. Alerts go to mail, Slack, Google Chat or Teams, and a summary can come every morning.',
        ],
      },
    ],
    faqs: [
      {
        q: 'Can I see all running projects at once?',
        a: 'Yes. Live fieldwork shows all running projects together, and Home shows the ones that need you.',
      },
      {
        q: 'What does "On hold" mean?',
        a: 'That the source system stopped the project. When it goes on there, it comes back here as paused, and you press Resume.',
      },
      {
        q: 'Where do the completes come from?',
        a: 'From signed messages of the source system and from its own record of sessions. The two are compared, and differences are listed.',
      },
    ],
    related: ['/platform/survey-reports', '/platform/survey-data-quality', '/guides/survey-quotas'],
  },
  {
    path: '/platform/survey-data-quality',
    hue: 'green',
    icon: 'badge-check',
    h1: 'Survey data quality, decided by people',
    lead: 'The tool points at answers that look wrong. A person looks at each one and decides. Nobody loses a reward because of a rule they never saw.',
    shot: 'projects',
    card: {
      does: 'Flags doubtful completes and matches counts with the source.',
      solves: 'Arguments about which completes count, weeks after the field.',
      gives: 'One agreed number, and rewards that follow it.',
    },
    parts: [
      {
        title: 'Flags, not verdicts',
        text: [
          'A complete that was much too fast gets a flag. So do other patterns that deserve a second look. Each flag waits for a person, who keeps or rejects the complete. Nothing is rejected by itself.',
        ],
      },
      {
        title: 'Our count against the source',
        text: [
          'Reconciliation lays our completes next to those of the source system and names every difference. You settle it while everybody still remembers the project, not when the invoice is due.',
        ],
      },
      {
        title: 'Rewards after approval',
        text: ['The order is fixed, and it protects both sides.'],
        list: [
          ['The member completes', 'The complete is counted at once.'],
          ['The client approves', 'Approval comes from the source system.'],
          ['The points go out', 'The panel books them to the member, and confirms it here.'],
        ],
      },
    ],
    faqs: [
      {
        q: 'What is a quality flag?',
        a: 'A mark on an answer that looks wrong, such as one given much too fast. A person looks at it and decides.',
      },
      {
        q: 'When do members get their points?',
        a: 'After the client has approved their complete. The number of points is typed by a person when the survey is sent.',
      },
      {
        q: 'Are test answers mixed with real ones?',
        a: 'No. Test runs with made-up people are kept apart from real answers and are labelled everywhere.',
      },
    ],
    related: ['/platform/fieldwork-management', '/platform/survey-reports', '/guides/length-of-interview'],
  },
  {
    path: '/platform/recontact-surveys',
    hue: 'plum',
    icon: 'rotate-ccw-clock',
    h1: 'Recontact people, and win back those who left',
    lead: 'The best respondents for your next study may be the ones from your last. Find them by date and outcome, tick them, and invite them again.',
    shot: 'soft-launch',
    card: {
      does: 'Invites past participants again, and reopens the door for drop-outs.',
      solves: 'Searching old files for the people of an earlier wave.',
      gives: 'A second wave, or a rescued complete, in a few presses.',
    },
    parts: [
      {
        title: 'Two different things, one page',
        text: ['Both start from a list of people who took part, filtered by when it was and how it ended.'],
        list: [
          ['Recontact', 'Invites people from earlier projects into another one: a follow-up, a diary, a second wave.'],
          ['Reinvite', 'Sends the same link once more to somebody who stopped halfway, so they can carry on.'],
        ],
      },
      {
        title: 'Made for follow-up studies',
        text: [
          'Filter by last week, last month or last year. Choose completes for a longitudinal study, or screen-outs when the new study looks for exactly the people the last one did not.',
        ],
      },
      {
        title: 'Polite by design',
        text: [
          'A drop-out is reinvited at most three times, with a day between each. People whose survey ended for good, for example because the quota was full, are never sent back to it. How to keep people from leaving in the first place is in our guide on [survey drop-outs](/guides/reduce-survey-drop-out).',
        ],
      },
    ],
    faqs: [
      {
        q: 'Can I choose single people?',
        a: 'Yes. You filter the list, tick one, several or all, and invite them together.',
      },
      {
        q: 'Does a reinvited person start again?',
        a: 'They get the same personal link. Whether it continues where they stopped depends on the survey itself.',
      },
      {
        q: 'Do recontacts follow the same rules?',
        a: 'Yes. Consent, mail limits and quiet hours count for them like for everybody else.',
      },
    ],
    related: ['/platform/survey-invitations', '/guides/reduce-survey-drop-out', '/platform/find-survey-respondents'],
  },
  {
    path: '/platform/survey-reports',
    hue: 'slate',
    icon: 'chart-column',
    h1: 'Fieldwork reports, ready to send on',
    lead: 'Fourteen reports that answer the questions clients and managers really ask. Pick one, pick the days, and take the file with you.',
    shot: 'reports',
    card: {
      does: 'Exports fourteen reports as Excel, CSV or JSON.',
      solves: 'Copying numbers out of a screen into a sheet.',
      gives: 'The same report, built the same way, every time.',
    },
    parts: [
      {
        title: 'The reports',
        text: ['Each one covers a project, or all of them, for the days and the time zone you choose.'],
        list: [
          ['About the project', 'Project summary, quotas, allocations, delivery forecast.'],
          ['About the people', 'Invitation funnel, participation, audience selections, panel performance.'],
          ['About the answers', 'Incidence rate and survey length, quality flags, where people landed at the end.'],
          ['About the books', 'Reconciliation, reward confirmations, the activity log.'],
        ],
      },
      {
        title: 'Excel, CSV or JSON',
        text: [
          'Excel for people, CSV for statistics software, JSON for your own systems. A file is ready in a moment, stays for 24 hours, and only the person who made it can open it.',
        ],
      },
      {
        title: 'No names in any of them',
        text: [
          'Reports hold member codes and counts. Names, addresses and answers are not in them, because they are not in the tool.',
        ],
      },
    ],
    faqs: [
      { q: 'How long is a report kept?', a: 'For 24 hours. After that, make it again with the newest numbers.' },
      {
        q: 'Who can download reports?',
        a: 'People whose role allows it. There is a reporting role that can read and export, and change nothing.',
      },
      {
        q: 'Do reports contain survey answers?',
        a: 'No. Answers stay in the survey system. These reports are about the field: who was invited, who took part and how it went.',
      },
    ],
    related: ['/platform/fieldwork-management', '/platform/survey-data-quality', '/data-security'],
  },
  {
    path: '/platform/ai-copilot',
    hue: 'royal',
    icon: 'bot',
    h1: 'An AI copilot that knows your fieldwork',
    lead: 'Ask in your own words: which projects are late, why completes dropped, how many women in the UK could be reached. It reads, explains and proposes. You decide.',
    shot: 'home-dark',
    card: {
      does: 'Answers questions about your own projects.',
      solves: 'Opening six pages to answer one question.',
      gives: 'An answer in English, Hindi or Hinglish, and a next step.',
    },
    parts: [
      {
        title: 'Ask it the way you speak',
        text: ['Copilot understands English, Hindi and Hinglish, and answers from the numbers in your workspace.'],
        list: [
          ['About one project', 'How is the coffee study doing? Will it be full by Friday?'],
          ['About people', 'How many women in the UK and Germany can I reach?'],
          ['About today', 'Which projects need me?'],
        ],
      },
      {
        title: 'It proposes, a person approves',
        text: [
          'Copilot can read only what your own role can read. It never sends an invitation, changes a quota or closes a project by itself. Where something should change, it proposes, and a person presses the button.',
        ],
      },
      {
        title: 'Bring your own AI',
        text: [
          'It works without any outside AI. An admin can connect a model of their choice on the settings page, without a developer, and switch it off again at any time.',
        ],
      },
    ],
    faqs: [
      { q: 'Can Copilot send invitations?', a: 'No. It reads and explains. It proposes, and a person approves.' },
      { q: 'Which languages does it speak?', a: 'English, Hindi and Hinglish.' },
      {
        q: 'Does it need an outside AI service?',
        a: 'No. It answers from your numbers without one. An admin may connect a model if the team wants freer answers.',
      },
    ],
    related: ['/platform/fieldwork-management', '/data-security', '/platform/find-survey-respondents'],
  },
];
