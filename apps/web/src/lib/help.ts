import type { ArtName } from './sections';
import type { Section } from './look';

/**
 * What the Help pages say. Everything here describes something that works in this build: change the text together with
 * the feature, and leave out what does not exist. help.test.ts checks that every link leads to a real page.
 */
export interface Faq {
  id: string;
  q: string;
  a: string;
  href?: string;
  go?: string;
}
export interface Topic {
  id: string;
  title: string;
  section: Section;
  art: ArtName;
  /** Also shown before signing in. */
  open?: boolean;
  faqs: Faq[];
}
export interface Guide {
  id: string;
  title: string;
  text: string;
  section: Section;
  art: ArtName;
  minutes: number;
  href: string;
  go: string;
  steps: { title: string; text: string }[];
  /** A picture of the real page, taken in the demo workspace (public/help). */
  shot?: string;
}

export const TOPICS: Topic[] = [
  {
    id: 'account',
    title: 'Account and sign-in',
    section: 'home',
    art: 'security',
    open: true,
    faqs: [
      {
        id: 'new-account',
        q: 'How do I get an account?',
        a: 'Press "Ask for one" on the sign-in page and fill in three short steps. An admin of your workspace sees the request, chooses what you may do and approves it. After that you sign in with the e-mail and password you gave. An admin can also add you directly under Settings, People and roles.',
      },
      {
        id: 'workspace',
        q: 'What do I write under Workspace?',
        a: 'The short name your company uses for Samp360 DIY, in small letters. A colleague who already signs in knows it, because they type it too. With "Remember me here" ticked, the sign-in page fills it in for you next time.',
      },
      {
        id: 'forgot',
        q: 'I forgot my password. What now?',
        a: 'Press "Forgot password?" on the sign-in page. If your workspace sends mail, you get a link that works once, for 30 minutes. If it does not, your admins get a notification and one of them gives you a link by hand.',
      },
      {
        id: 'code',
        q: 'Why does it ask for a 6-digit code?',
        a: 'It is the second step of signing in, and everybody has it. The first time, scan the picture with an authenticator app such as Google Authenticator or Microsoft Authenticator. After that, type the code the app shows at that moment.',
      },
      {
        id: 'lost-phone',
        q: 'I lost the phone with my authenticator app.',
        a: 'Tell your admin. The person who runs the Samp360 DIY server can reset the second step for your account, and you then scan a new picture at your next sign-in. A new password alone does not reset it.',
      },
      {
        id: 'wrong',
        q: 'It says "Workspace, e-mail or password is wrong". Which one?',
        a: 'Samp360 DIY does not say which, on purpose: otherwise a stranger could find out who has an account. Check all three. After several wrong tries the account is locked for a while.',
      },
    ],
  },
  {
    id: 'start',
    title: 'Getting started',
    section: 'projects',
    art: 'projects',
    open: true,
    faqs: [
      {
        id: 'what',
        q: 'What does Samp360 DIY do?',
        a: 'It takes a survey project from the moment it arrives to the finished answers: it finds the right panel members, invites them, reminds them, follows who completes the survey, and books their points once the client approves.',
      },
      {
        id: 'type-in',
        q: 'Where do I create a project?',
        a: 'You do not. Projects arrive by themselves from SampTrek or SampCode once an admin has connected them. You find them under Projects.',
      },
      {
        id: 'first',
        q: 'What do I do first in a new workspace?',
        a: 'Follow "Get set up" on Home. It lists the one-time work in order: connect where projects come from, connect MADP for the people, launch your first project, and add your team. It leaves the page once everything is done.',
      },
      {
        id: 'demo',
        q: 'What does the label "Demo data" mean?',
        a: 'That project or connection holds made-up examples for practising. Nobody real is contacted through it, and it is always labelled so that you do not mix it up with real work.',
      },
      {
        id: 'not-see',
        q: 'Why do I not see a page a colleague sees?',
        a: 'Each person has one or more roles, and the menu shows only what your roles allow. An admin can change them under Settings, People and roles.',
      },
    ],
  },
  {
    id: 'projects',
    title: 'Projects and launching',
    section: 'projects',
    art: 'projects',
    faqs: [
      {
        id: 'launch-sends',
        q: 'Does Launch send mails to people?',
        a: 'Only to as many people as you type. In the Launch window you see how many people can get the survey, type how many should, and press "Launch and send". With "Launch only, send later" the project goes live and nobody is contacted yet.',
        href: '/projects?state=new',
        go: 'Projects not launched',
      },
      {
        id: 'cannot-launch',
        q: 'Why can I not launch a project?',
        a: 'The project page says why. The usual reasons are that the project is not live at its source yet, or that nobody on the panels matches the audience. For a SampTrek project you also paste the survey link once for each country, because SampTrek does not send it. Some of these can be ignored: the window then says what that means, and the project launches without them.',
      },
      {
        id: 'code-s360',
        q: 'What is the project code that ends in -S360?',
        a: "It is SampTrek's own project ID with -S360 behind it, so that both tools talk about the same project and you still see which one you are in. Projects from SampCode start with SC.",
      },
      {
        id: 'name',
        q: 'Why do I see a topic and not the full project name?',
        a: 'Samp360 DIY makes a short topic from the project, such as "Grocery shopping". Members see only that, so neither the client nor the full name gets out.',
      },
      {
        id: 'hold',
        q: 'A project is on hold. How do I start it again?',
        a: 'On hold means that the source stopped it, and only the source can end that. When it does, the project comes back as Paused and you press Resume on its page.',
      },
      {
        id: 'close',
        q: 'How do I close or copy a project?',
        a: 'Open the project and press More. There you can close it for good, copy the setup of another project, or save this setup as a template. Its completes stay on record after closing.',
      },
    ],
  },
  {
    id: 'people',
    title: 'People and audiences',
    section: 'people',
    art: 'people',
    faqs: [
      {
        id: 'count',
        q: 'Does counting people contact anybody?',
        a: 'No. Find people only asks MADP how many match. Nobody is contacted.',
        href: '/audience/finder',
        go: 'Find people',
      },
      {
        id: 'names',
        q: 'Can I see the names or e-mails of members?',
        a: 'No. Samp360 DIY works with member codes only. Names, addresses and answers stay in MADP. Use the member code to find a person there.',
      },
      {
        id: 'nobody',
        q: 'The count is zero. What can I do?',
        a: 'Remove a filter or a country, or choose more than one type of person. A person must match every filter you add.',
      },
      {
        id: 'saved',
        q: 'Can I keep an audience for later?',
        a: 'Yes. Press "Save for later" under Find people. It then stands under Saved audiences, and you can start from it again.',
        href: '/audience/segments',
        go: 'Saved audiences',
      },
    ],
  },
  {
    id: 'invitations',
    title: 'Invitations and reminders',
    section: 'automation',
    art: 'invitations',
    faqs: [
      {
        id: 'ways',
        q: 'Full launch, soft launch or in batches: what is the difference?',
        a: 'Full launch: everyone you chose gets the survey at once. Soft launch: a few get it first, you look at the answers, and one press sends it to the rest. In batches: a group gets it, and the next group follows by itself after the time you set. When SampTrek ordered a soft launch or batches, that is already chosen for you.',
      },
      {
        id: 'how-many',
        q: 'Why can fewer people get the survey than the panels have?',
        a: 'MADP leaves out people who have not accepted the terms of the panel, asked not to get mails, have no working e-mail address, or got enough mails lately. Somebody who got another survey can get this one too. The Launch window shows each reason with its number. Nobody gets the same survey twice.',
      },
      {
        id: 'quiet',
        q: 'When are mails not sent?',
        a: 'During the quiet hours of the project, while it is paused or on hold, and while the emergency stop is on. You change quiet hours and limits under Automation.',
        href: '/automation',
        go: 'Automation',
      },
      {
        id: 'reminders',
        q: 'Do people get reminders?',
        a: 'Yes, at the hours set for the project, until they open the survey. The project page also lists the invited people, and "Send reminder" there sends one at once.',
      },
      {
        id: 'again',
        q: 'Can I invite people who took part before, or who dropped out?',
        a: 'Yes, under Recontact and reinvite. You filter by when they took part and how it ended, tick the people, and invite them into another project or send a drop-out the same link again.',
        href: '/invitations/recontact',
        go: 'Recontact and reinvite',
      },
      {
        id: 'stop',
        q: 'How do I stop everything at once?',
        a: 'Press "Emergency stop" under Automation. Nothing goes out for any project until someone with the right role lifts it. It asks for a reason, which is kept in the activity log.',
        href: '/automation',
        go: 'Automation',
      },
    ],
  },
  {
    id: 'results',
    title: 'Results, quality and rewards',
    section: 'reports',
    art: 'reports',
    faqs: [
      {
        id: 'where',
        q: 'Where do I see how a project is doing?',
        a: 'Open the project and choose Results: completes, screen-outs, how many people qualify and how long the survey takes. Live fieldwork shows all running projects together.',
        href: '/live',
        go: 'Live fieldwork',
      },
      {
        id: 'download',
        q: 'How do I download the results?',
        a: 'Under Reports, choose what you need and Excel, CSV or JSON. The file stays for 24 hours, and only you can open it.',
        href: '/reports',
        go: 'Reports',
      },
      {
        id: 'flags',
        q: 'What is a quality flag?',
        a: 'An answer that looks wrong, such as one that was much too fast. Nothing is rejected by itself: a person looks at each flag and decides.',
        href: '/quality',
        go: 'Quality flags',
      },
      {
        id: 'points',
        q: 'When do members get their points?',
        a: 'After the client has approved their complete. Samp360 DIY then sends the points to MADP by itself. The number of points is always typed by a person when the invitations start.',
        href: '/rewards',
        go: 'Rewards',
      },
      {
        id: 'questions',
        q: 'A member asked something about a survey. Where is it?',
        a: 'Under Member questions. Write down what you told the client, then write the answer. MADP sends it to the member.',
        href: '/survey-questions',
        go: 'Member questions',
      },
    ],
  },
  {
    id: 'look',
    title: 'Colours, film and notifications',
    section: 'settings',
    art: 'settings',
    faqs: [
      {
        id: 'theme',
        q: 'How do I change the colours?',
        a: 'Press the palette at the top. Choose one of ten themes, light, dark or the same as your computer, and your own colours if you like. You see it at once and it is kept when you press Apply. Only you see your choice, on every device.',
      },
      {
        id: 'story',
        q: 'Where is the Samp360 film?',
        a: 'It welcomes everybody once after signing in, and can be skipped at any moment. To see it again, press "Watch the film" at the top of Help or on the sign-in page. Under Settings, Greetings you switch it off for yourself, and an admin decides how often it comes, or that it never does.',
        href: '/settings/greetings',
        go: 'Greetings',
      },
      {
        id: 'website',
        q: 'How do I change the website?',
        a: 'An admin of the workspace that runs the website opens Settings, Website: titles, descriptions and keywords of every page, words for the pictures, old addresses, company details, statistics, an SEO check, and the messages people sent through the contact form.',
        href: '/settings/website',
        go: 'Website',
      },
      {
        id: 'film',
        q: 'Can I turn the greetings off?',
        a: 'Yes. "Go to my work" or Escape ends one at once. Under Settings, Greetings you choose which ones you want, add your birthday or first day at work, and switch a short sound on. An admin decides there what the whole workspace gets.',
        href: '/settings/greetings',
        go: 'Greetings',
      },
      {
        id: 'alerts',
        q: 'Can I get alerts by mail or in a chat?',
        a: 'Yes, an admin sets it up on the Notifications page: mail, Slack, Google Chat or Teams, and a summary every morning.',
        href: '/notifications',
        go: 'Notifications',
      },
      {
        id: 'copilot',
        q: 'What can I ask Copilot?',
        a: 'Questions about your projects, in English, Hindi or Hinglish. It reads and explains. It never sends invitations by itself: it proposes, and a person approves.',
        href: '/copilot',
        go: 'Copilot',
      },
    ],
  },
];

export const GUIDES: Guide[] = [
  {
    id: 'launch',
    title: 'Launch a project',
    text: 'From a new project to people answering, in one window.',
    section: 'projects',
    art: 'projects',
    minutes: 3,
    href: '/projects?state=new',
    go: 'Open the projects',
    shot: 'project',
    steps: [
      {
        title: 'Open the project',
        text: 'Home lists it under "What to do next". You also find it under Projects, Not launched.',
      },
      {
        title: 'Read what is needed',
        text: 'Who, which countries, how long the survey is and how many completes. The steps on top show where you are.',
      },
      {
        title: 'Press Launch',
        text: 'You see who fits each quota and how many people can get the survey now. Change the audience there if you like.',
      },
      {
        title: 'Paste the survey link if it asks',
        text: 'Once per country for SampTrek projects. SampCode projects bring theirs along. You can also launch without it and add it later.',
      },
      {
        title: 'Type how many, and the points',
        text: 'Any number you like, or press All. Then choose full launch, soft launch or batches.',
      },
      { title: 'Press Launch and send', text: 'The project is live and the survey goes out.' },
    ],
  },
  {
    id: 'invite',
    title: 'Send to more people',
    text: 'For a project that is live already.',
    section: 'automation',
    art: 'invitations',
    minutes: 2,
    href: '/projects?state=live',
    go: 'Open the live projects',
    steps: [
      { title: 'Open a live project', text: 'You see how many got the survey, opened it and finished.' },
      { title: 'Press Send to more people', text: 'The window shows how many more can get it.' },
      {
        title: 'Type how many, and the points',
        text: 'The name is what members read. Points are always your decision.',
      },
      { title: 'Send', text: 'The same place then shows the progress. You can stop it at any time.' },
    ],
  },
  {
    id: 'find',
    title: 'Find people',
    text: 'See how many people can be reached before you promise anything.',
    section: 'people',
    art: 'people',
    minutes: 2,
    href: '/audience/finder',
    go: 'Find people',
    shot: 'finder',
    steps: [
      { title: 'Choose panels and people', text: 'Leave a line empty when it does not matter.' },
      { title: 'Add countries and filters', text: 'A person must match every filter.' },
      {
        title: 'Press Count people',
        text: 'You see the total, and how it splits by panel, country and type of person.',
      },
      { title: 'Save it if you need it again', text: 'It then stands under Saved audiences.' },
    ],
  },
  {
    id: 'connect',
    title: 'Connect your tools',
    text: 'For admins, once per workspace.',
    section: 'settings',
    art: 'connect',
    minutes: 10,
    href: '/settings',
    go: 'Open the settings',
    shot: 'settings',
    steps: [
      {
        title: 'SampTrek or SampCode',
        text: 'Make a read-only key there, press Add connection here, choose LIVE, and paste the address and the key.',
      },
      {
        title: 'Copy the addresses back',
        text: 'The page then shows the webhook address to paste on the other side. Projects arrive by themselves from then on.',
      },
      {
        title: 'MADP',
        text: 'Make a service client for Samp360 DIY in MADP, add it here, and press Check. Now people can be found and invited.',
      },
      {
        title: 'Only practising?',
        text: 'Choose demo data in the same window. It is labelled everywhere and contacts nobody.',
      },
    ],
  },
  {
    id: 'team',
    title: 'Let your team in',
    text: 'For admins: add people, answer requests, help with passwords.',
    section: 'settings',
    art: 'security',
    minutes: 2,
    href: '/users',
    go: 'People and roles',
    shot: 'users',
    steps: [
      {
        title: 'Look at the requests',
        text: 'Whoever asked for an account on the sign-in page stands under Requests.',
      },
      {
        title: 'Check who it is',
        text: 'If the address is not confirmed, ask the person on another way before you approve.',
      },
      { title: 'Approve and choose the roles', text: 'You can only give roles that you may give yourself.' },
      {
        title: 'Password forgotten?',
        text: 'Press "Password link" next to the person and give them the link. It works once.',
      },
    ],
  },
  {
    id: 'watch',
    title: 'Follow the results',
    text: 'See whether a project gets there in time, and take the file with you.',
    section: 'reports',
    art: 'reports',
    minutes: 3,
    href: '/live',
    go: 'Live fieldwork',
    shot: 'home',
    steps: [
      {
        title: 'Start on Home',
        text: 'What waits for you stands on top. Below it are the last 14 days and what ends next.',
      },
      {
        title: 'Open Results in a project',
        text: 'Completes against the target, who qualifies, and the length of the survey.',
      },
      { title: 'Decide about quality flags', text: 'Under Quality and rewards. Nothing is rejected without you.' },
      { title: 'Download the file', text: 'Under Reports, as Excel, CSV or JSON.' },
    ],
  },
];

/** What changed lately, newest first. */
export const NEWS: { title: string; text: string }[] = [
  {
    title: 'The Samp360 film',
    text: 'One minute about what we do. It welcomes you once, and is always here under "Watch the film".',
  },
  {
    title: 'A completely new design',
    text: 'Thousands of dots draw the map, your numbers and a picture for every section. Colours and dark mode are under the palette at the top.',
  },
  {
    title: 'Ask for an account',
    text: 'New people ask on the sign-in page, and an admin approves them under People and roles.',
  },
  { title: 'Forgot password', text: 'A one-time link by mail, or from an admin.' },
  {
    title: 'Charts on Home',
    text: 'Invitations, starts and completes of the last 14 days, projects by state, and what ends next.',
  },
  { title: 'Help and support', text: 'These answers and guides, and a way to write to your admins.' },
];

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N} ]/gu, ' ');
/** Every word must appear somewhere in the answer; an answer whose question has them all comes first. */
export function searchHelp(text: string, open = false): { faqs: (Faq & { topic: Topic })[]; guides: Guide[] } {
  const w = words(text).split(/\s+/).filter(Boolean);
  if (!w.length) return { faqs: [], guides: [] };
  const all = (hay: string) => {
    const h = words(hay);
    return w.every((x) => h.includes(x));
  };
  return {
    faqs: TOPICS.filter((t) => !open || t.open)
      .flatMap((topic) => topic.faqs.map((f) => ({ ...f, topic })))
      .filter((f) => all(`${f.q} ${f.a} ${f.topic.title}`))
      .sort((a, b) => Number(all(b.q)) - Number(all(a.q))),
    guides: GUIDES.filter((g) => all(`${g.title} ${g.text} ${g.steps.map((s) => `${s.title} ${s.text}`).join(' ')}`)),
  };
}
