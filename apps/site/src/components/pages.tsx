import { ENQUIRY_NAMES, ENQUIRY_TOPICS, SITE_PAGES, sitePage } from '@s360/contracts';
import { FEATURES } from '@/content/features';
import { FILM } from '@/content/film';
import { GUIDES } from '@/content/guides';
import { SOLUTIONS } from '@/content/solutions';
import type { Part } from '@/content/types';
import { FAQ, STEPS, TOUR, WORDS } from '@/content/words';
import { APP_URL, getSite, trackers } from '@/lib/site';
import { Ask, Head, icons, Parts, Related } from './blocks';
import { Calculator } from './calculator';
import { Film } from './film';
import { Doors, PANELS } from './home';
import { Arrow, Button, Icon, Questions, Rich, Section, Shot, vars } from './ui';

const Article = ({ parts, aside }: { parts: (Part & { sum?: string })[]; aside?: React.ReactNode }) => (
  <div className="band white">
    <div className="wrap article">
      {aside}
      <Parts parts={parts} />
    </div>
  </div>
);

const PAGES: Record<string, () => React.ReactNode> = {
  '/platform': () => (
    <>
      <Head
        path="/platform"
        hue="violet"
        way="burst"
        show={icons('folder-kanban', 'user-search', 'rocket', 'chart-column')}
        h1="Market research fieldwork software that does the legwork"
        lead="Between a finished questionnaire and a finished sample lies a lot of small work. Here is what Samp360 DIY takes off your hands, step by step."
      >
        <div className="row">
          <Button href="/demo">Try the demo</Button>
        </div>
      </Head>
      {FEATURES.map((f, i) => (
        <section key={f.path} className={`band feature hue-${f.hue} ${i % 2 ? 'light' : 'white'}`}>
          <div className={`wrap feature-row ${i % 2 ? 'turned' : ''}`}>
            <div>
              <span className="does-icon">
                <Icon name={f.icon} size={30} />
              </span>
              <h2>{sitePage(f.path)!.name}</h2>
              <dl className="tells">
                <div>
                  <dt>What it does</dt>
                  <dd>{f.card.does}</dd>
                </div>
                <div>
                  <dt>What it ends</dt>
                  <dd>{f.card.solves}</dd>
                </div>
                <div>
                  <dt>What you get</dt>
                  <dd>{f.card.gives}</dd>
                </div>
              </dl>
              <a className="more" href={f.path}>
                How it works
                <Arrow />
              </a>
            </div>
            <Shot name={f.shot} sizes="(min-width: 1000px) 680px, 94vw" note={false} />
          </div>
        </section>
      ))}
      <Related title="Good to know" paths={['/integrations', '/data-security', '/coverage', '/solutions']} />
    </>
  ),
  '/how-it-works': () => (
    <>
      <Head
        path="/how-it-works"
        hue="royal"
        way="march"
        show={icons('lock', 'folder-kanban', 'user-search', 'rocket', 'radar', 'chart-column')}
        h1="A research workflow in six steps"
        lead="Two of them happen once. One happens by itself. The other three take minutes, and the tool shows you which one is next."
      />
      <div className="band white">
        <ol className="wrap ways">
          {STEPS.map((s, i) => (
            <li key={s.title} className={`hue-${s.hue}`}>
              <div>
                <b className="ways-n" aria-hidden>
                  {i + 1}
                </b>
                <h2>{s.title}</h2>
                <p>{s.text}</p>
                <a className="more" href={s.more[1]}>
                  {s.more[0]}
                  <Arrow />
                </a>
              </div>
              <Shot name={s.shot} sizes="(min-width: 1000px) 680px, 94vw" note={false} />
            </li>
          ))}
        </ol>
      </div>
      <Ask items={[FAQ[2]!.items[0]!, FAQ[2]!.items[1]!, FAQ[0]!.items[3]!, FAQ[2]!.items[4]!]} />
      <Related paths={['/demo', '/platform', '/guides/soft-launch-survey']} />
    </>
  ),
  '/demo': () => (
    <>
      <Head
        path="/demo"
        hue="navy"
        way="fly"
        show={icons('rocket', 'users', 'check')}
        h1="A survey platform demo on the real screens"
        lead="Follow one sample project, a study about coffee and tea, from its arrival to its report. Six stops. All people and numbers in it are made up."
      />
      <section className="band light">
        <div className="wrap tour" data-tour>
          <div className="tour-stops">
            {TOUR.map((t, i) => (
              <section
                key={t.title}
                data-stop
                className={i === 0 ? 'on' : ''}
                aria-label={`Stop ${i + 1} of ${TOUR.length}`}
              >
                <div className={`tour-screen ${t.shot === 'launch' ? 'tour-high' : ''}`}>
                  <Shot name={t.shot} plain first={i === 0} sizes="(min-width: 1240px) 840px, 94vw" />
                  <span
                    className="spot"
                    aria-hidden
                    style={vars({
                      '--x': `${t.spot[0]}%`,
                      '--y': `${t.spot[1]}%`,
                      '--w': `${t.spot[2]}%`,
                      '--h': `${t.spot[3]}%`,
                    })}
                  />
                </div>
                <div className="tour-text">
                  <p className="tour-n">
                    {i + 1} of {TOUR.length}
                  </p>
                  <h2>{t.title}</h2>
                  <p>{t.text}</p>
                </div>
              </section>
            ))}
          </div>
          <div className="tour-nav">
            <button type="button" className="btn btn-line-ink" data-back>
              Back
            </button>
            <ol>
              {TOUR.map((t, i) => (
                <li key={t.title}>
                  <button type="button" data-go={i} aria-label={`Stop ${i + 1}: ${t.title}`} />
                </li>
              ))}
            </ol>
            <button type="button" className="btn btn-ink" data-next>
              Next
            </button>
          </div>
        </div>
      </section>
      <Section>
        <div className="what-row">
          <h2>Want to press the buttons yourself?</h2>
          <div>
            <p className="big">
              This tour shows pictures of a demo workspace, so nobody can reach real projects or people through it.
            </p>
            <p>
              For a live walk-through, with a project like yours, write to us. We show it on demo data and answer what
              the pictures leave open.
            </p>
            <div className="row">
              <Button href="/contact" kind="ink">
                Ask for a walk-through
              </Button>
            </div>
          </div>
        </div>
      </Section>
      <Related paths={['/platform/survey-launch', '/platform/find-survey-respondents', '/film']} />
    </>
  ),
  '/get-started': () => (
    <>
      <Head
        path="/get-started"
        hue="royal"
        way="magnet"
        show={icons('lock', 'users', 'rocket')}
        h1="Log in to Samp360 DIY, or ask for access"
        lead="Pick the line that fits you. The first two take you to the application, the third one to us."
      />
      <Section>
        <h2 className="sr">Three ways in</h2>
        <Doors />
      </Section>
      <Article
        parts={[
          {
            title: 'What you need to sign in',
            text: ['The first time takes about as long as reading this. After that, it is one code.'],
            list: [
              [
                'Your work e-mail and password',
                'Forgot the password? The sign-in page sends you a link that works once, for 30 minutes.',
              ],
              [
                'Your workspace',
                'Only if the page asks for it: the short name your company uses. A colleague who signs in already knows it.',
              ],
              [
                'Your phone',
                'With any authenticator app, such as Google Authenticator or Microsoft Authenticator. You scan a picture once, and from then on the app shows a new 6-digit code.',
              ],
            ],
          },
          {
            title: 'What happens when you ask for access',
            text: [
              'You write to us through the [contact form](/contact). We ask what kind of studies you run, show you the tool, and create a workspace for your team. You then invite your colleagues yourself and give each of them a role.',
              'What a project costs, we tell you in writing before you decide to launch it.',
            ],
          },
        ]}
      />
      <Ask items={FAQ[1]!.items} />
    </>
  ),
  '/panels': () => (
    <>
      <Head
        path="/panels"
        hue="teal"
        way="rain"
        show={['map', { icon: 'users' }, { icon: 'heart-pulse' }]}
        h1="Online survey panels: consumers, professionals and health"
        lead="A panel is a group of people who agreed to be asked. Three of them stand behind Samp360 DIY, and you search them together."
      />
      <div className="panels panels-page">
        {PANELS.map((p) => (
          <div key={p.key} className={`panel hue-${p.hue}`}>
            <div className="wrap panel-row">
              <span className="panel-logo">
                <img src={`/brands/${p.key}.png`} alt={p.name} width={108} height={108} loading="lazy" />
              </span>
              <h2>{p.name}</h2>
              <p>
                <b>{p.who}</b> {p.text}
              </p>
            </div>
          </div>
        ))}
      </div>
      <Article
        parts={[
          {
            title: 'Who you can ask for',
            text: [
              'When you count people, you choose a type and an age group before anything else. That keeps a study on school lunches from reaching people without children.',
            ],
            list: [
              ['Consumers', 'For products, shopping, media, travel and everyday life.'],
              ['Business professionals', 'For work topics. Read more about [B2B research](/solutions/b2b-research).'],
              [
                'Healthcare professionals, patients and caregivers',
                'For health topics. Read more about [healthcare research](/solutions/healthcare-research).',
              ],
              ['Adults, parents and teens', 'Each can be chosen on its own.'],
            ],
          },
          {
            title: 'One person, one survey',
            text: [
              'Some people are members of several panels. Choose all three, and each person still gets the survey only once.',
              'A member who got one survey can get another. What limits it is how many mails a person may receive in a week and in a month, so that nobody is worn out.',
            ],
          },
          {
            title: 'How large are they?',
            text: [
              'We do not print a number here, because it is the wrong one for you. What counts is how many people fit your study, in your country, and can be invited today. [Count them](/platform/find-survey-respondents), or [ask us](/contact) to count them for you.',
            ],
          },
        ]}
      />
      <Ask
        items={[
          {
            q: 'Do members know that they take part in market research?',
            a: 'Yes. They joined the panel for it, accepted its terms, and can stop the mails at any time.',
          },
          {
            q: 'Can I bring my own panel?',
            a: 'Not today. People come from the three panels through their shared database.',
          },
          {
            q: 'Who pays out the rewards?',
            a: 'The panel. Samp360 DIY tells it how many points a member has earned once the client has approved the complete.',
          },
        ]}
      />
      <Related paths={['/platform/find-survey-respondents', '/coverage', '/data-security']} />
    </>
  ),
  '/solutions': () => (
    <>
      <Head
        path="/solutions"
        hue="rust"
        way="wave"
        show={icons('building-complex', 'workflow', 'users', 'heart-pulse', 'briefcase-business')}
        h1="Survey sample solutions for five kinds of teams"
        lead="The tool is the same for everybody. What you do with it on a Monday morning is not. Find your team and see a day, or a week, with it."
      />
      <Section>
        <ul className="who who-page">
          {SOLUTIONS.map((s) => (
            <li key={s.path} className={`hue-${s.hue}`}>
              <a href={s.path}>
                <Icon name={s.icon} size={34} />
                <h2>{sitePage(s.path)!.name}</h2>
                <p>{s.lead}</p>
                <Arrow />
              </a>
            </li>
          ))}
        </ul>
      </Section>
      <Article
        parts={[
          {
            title: 'What all of them have in common',
            text: [
              'They know what they want to ask, and they lose time between the finished questionnaire and the finished sample. That is the part Samp360 DIY does.',
            ],
            list: [
              ['They promise less and keep more', 'Because they [count first](/platform/find-survey-respondents).'],
              ['They start the same day', 'Because [launching](/platform/survey-launch) is one window.'],
              [
                'They hear about trouble early',
                'Because the [field is live](/platform/fieldwork-management) and the forecast speaks up.',
              ],
            ],
          },
        ]}
      />
      <Related paths={['/demo', '/panels', '/how-it-works']} />
    </>
  ),
  '/coverage': () => (
    <>
      <Head
        path="/coverage"
        hue="navy"
        way="fly"
        show={['map', { icon: 'globe' }, { icon: 'clock' }]}
        h1="Multi-country survey fieldwork from one window"
        lead="One study, several countries, and a count, a quota and a survey link for each of them. And nobody gets a mail in the middle of the night."
      />
      <Article
        parts={[
          {
            title: 'Each country stands on its own feet',
            text: [
              'A project can hold as many countries as your study has. Every one keeps its own quotas and its own link to the survey, so a full quota in one country does not stop another.',
              'Progress and incidence rate are shown for each country too. The average of five countries hides the one that is in trouble.',
            ],
          },
          {
            title: 'Morning is morning there',
            text: [
              'If it is night in a country when you launch, the window tells you, and sends there in the morning. You can decide otherwise, but you have to decide it. Quiet hours do the same for reminders.',
            ],
            shot: 'launch',
          },
          {
            title: 'Which countries?',
            text: [
              'Leave the country field empty, and you count everywhere the panels have members. Choose one, and you see at once whether there are enough. We would rather let you count than print a list of flags.',
            ],
          },
          {
            title: 'Before you start in several countries',
            text: ['Three things go wrong most often, and none of them is technical:'],
            list: [
              ['The translation', 'Let somebody from that country read the survey, not only translate it.'],
              ['The answer lists', 'Brands, regions and school degrees differ. Check each list per country.'],
              [
                'The sample size',
                'Decide whether you want to compare countries. If so, each needs enough completes of its own. The [calculator](/tools/survey-sample-calculator) tells you how many.',
              ],
            ],
          },
        ]}
      />
      <Ask
        items={[
          {
            q: 'Can I launch all countries at once?',
            a: 'Yes. Each has its own row in the launch window. Where it is night, the mails wait for the morning.',
          },
          {
            q: 'Does every country need its own survey link?',
            a: 'That depends on the survey tool. The launch window has a place for one link per country, and the same link may stand in all of them.',
          },
          {
            q: 'Which languages can the invitation have?',
            a: 'Invitations are sent by the panels, in the way their members know from them. The name of the survey is what you type.',
          },
        ]}
      />
      <Related paths={['/panels', '/platform/survey-launch', '/guides/survey-quotas']} />
    </>
  ),
  '/integrations': () => (
    <>
      <Head
        path="/integrations"
        hue="violet"
        way="magnet"
        show={icons('network', 'folder-kanban', 'bell-ring')}
        h1="Integrations that save you the copying"
        lead="Projects come in by themselves, people come from the panel database, results come back on signed messages, and alerts go where your team already talks."
      />
      <Article
        parts={[
          {
            title: 'Where projects come from',
            text: [
              'An admin connects each source once, on the settings page. From then on, new and changed projects arrive by themselves.',
            ],
            list: [
              ['SampTrek', 'Projects with quotas, countries and target, and the outcome of every respondent.'],
              ['SampCode', 'Surveys that were made there, with their audience and links.'],
            ],
            shot: 'settings',
          },
          {
            title: 'Where people come from',
            text: [
              'MADP is the shared database of Turn2Opinion, MyFrequentRewards and MyHealthOpinions. Samp360 DIY asks it how many people fit and hands over whom to invite, by code. Names and addresses never leave it.',
            ],
          },
          {
            title: 'How results come back',
            text: [
              'When a respondent finishes, the source system reports it directly, server to server, with a signature that is checked. Besides, the two lists of sessions are compared, so a lost message does not become a lost complete.',
            ],
          },
          {
            title: 'Where alerts go',
            text: [
              'To mail, Slack, Google Chat or Microsoft Teams. Choose what matters to you: a project behind plan, a source that does not answer, a sign-up that waits. A summary every morning is there if you want it.',
            ],
          },
          {
            title: 'Test surveys, kept apart',
            text: [
              'SampIntel AI can run through a survey with made-up people to find broken routes before real people see it. Those answers are labelled as test answers and never mixed with real ones.',
            ],
          },
        ]}
      />
      <Ask
        items={[
          {
            q: 'Is there a public interface for developers?',
            a: 'Not as a product of its own. Connections are made by an admin on the settings page. If you need another source, [tell us](/contact) which one.',
          },
          {
            q: 'Does it work with my survey tool?',
            a: 'Projects arrive from SampTrek and SampCode today. SampTrek can hold surveys of other tools.',
          },
        ]}
      />
      <Related paths={['/data-security', '/platform/fieldwork-management', '/how-it-works']} />
    </>
  ),
  '/data-security': () => (
    <>
      <Head
        path="/data-security"
        hue="green"
        way="magnet"
        show={icons('shield-check', 'lock', 'badge-check')}
        h1="How respondent data stays private and safe"
        lead="The safest personal detail is one that is not there. That is why Samp360 DIY has no names, no addresses and no survey answers in it."
      />
      <Article
        parts={[
          {
            title: 'What is in it, and what is not',
            text: [
              'The tool has to know that somebody was invited and how it ended. It does not have to know who that is.',
            ],
            list: [
              ['It knows', 'A code for the member, which project, when invited, when reminded, and the outcome.'],
              ['It does not know', 'Name, mail address, phone number, or what was answered.'],
              ['It refuses', 'Filters on sensitive health attributes. They are not offered, whoever asks.'],
            ],
          },
          {
            title: 'Who gets in',
            text: [],
            list: [
              [
                'Two steps for everybody',
                'A password and a 6-digit code from an authenticator app. It cannot be switched off.',
              ],
              [
                'A lock after wrong tries',
                'Too many wrong passwords lock the account for a while, and sign-in attempts are limited.',
              ],
              ['Sessions that end', 'You see where you are signed in and can end any of those sessions yourself.'],
              [
                'Eleven roles',
                'From supply head to read-only. What a role may not do is refused by the server, not just hidden on the page.',
              ],
            ],
          },
          {
            title: 'How it is kept',
            text: [],
            list: [
              [
                'Workspaces apart from each other',
                'The database itself refuses to show one company the rows of another, whatever the page asks for.',
              ],
              [
                'Keys under seal',
                'Passwords and keys of connected systems are stored encrypted (AES-256-GCM) and are never shown again.',
              ],
              [
                'Signed messages',
                'Results from other systems count only with a valid signature and a fresh time stamp.',
              ],
              ['A log nobody can skip', 'Each change is written down with the person, the time and what it was.'],
              ['Backups', 'Scripts for backup and restore belong to the product and have been tried out.'],
            ],
          },
          {
            title: 'Who decides before something goes out',
            text: [
              'Counting people contacts nobody. Invitations go to as many people as a person typed. Copilot proposes and cannot send. And the emergency stop ends all sending for all projects at once.',
            ],
          },
          {
            title: 'What we do not claim',
            text: [
              'We hold no security certificate that we could show you here, and so we do not hint at one. If your company has a list of questions for suppliers, [send it to us](/contact), and you get straight answers.',
            ],
          },
        ]}
      />
      <Ask
        items={[
          FAQ[3]!.items[0]!,
          FAQ[3]!.items[1]!,
          {
            q: 'Can your AI see our data?',
            a: 'Copilot works without any outside AI. If an admin connects one, it is the one they chose, and it can be switched off on the same page.',
          },
          {
            q: 'Something looks wrong. Whom do I tell?',
            a: 'Your admin, who can end all sessions and lock an account at once. If you found a weakness in the product, [write to us](/contact).',
          },
        ]}
      />
      <Related paths={['/integrations', '/privacy', '/platform/survey-data-quality']} />
    </>
  ),
  '/tools/survey-sample-calculator': () => (
    <>
      <Head
        path="/tools/survey-sample-calculator"
        hue="royal"
        way="rain"
        show={[{ icon: 'calculator' }, { icon: 'users' }, { icon: 'send' }]}
        h1="Survey sample size calculator"
        lead="Two questions, one tool: how many completes you need, and how many people you have to invite to get them. Free, and nothing you type leaves your browser."
      />
      <section className="band hot">
        <div className="wrap">
          <h2 className="sr">The calculator</h2>
          <Calculator />
        </div>
      </section>
      <Article
        parts={[
          {
            title: 'How the sample size is worked out',
            text: [
              'The margin of error says how far a result may be off because you asked only some people. The confidence level says how sure you are of that. For a large population, the formula is short:',
              'z is 1.96 for 95 % confidence, 1.645 for 90 % and 2.576 for 99 %. 0.25 is the most careful assumption: that half of the people say yes and half say no.',
            ],
            sum: 'n = z² × 0.25 ÷ e²   →   1.96² × 0.25 ÷ 0.05² = 385',
          },
          {
            title: 'How the invitations are worked out',
            text: [
              'From the completes, the calculator walks backwards: divide by the completion rate, then by the incidence rate, then by the response rate. The [guide on invitations](/guides/how-many-people-to-invite) goes through it with one example.',
            ],
          },
          {
            title: 'Three habits for honest numbers',
            text: [],
            list: [
              [
                'Use your own rates',
                'A soft launch of thirty completes beats any rule of thumb. Here is [how to do one](/guides/soft-launch-survey).',
              ],
              [
                'Count groups, not totals',
                'If you want to compare men and women, each group needs its own sample size.',
              ],
              [
                'Mind who answers',
                'The margin of error covers chance. It does not repair a sample that leaves people out. [Quotas](/guides/survey-quotas) help there.',
              ],
            ],
          },
        ]}
      />
      <Ask
        items={[
          {
            q: 'How many completes do I need?',
            a: 'For a margin of 5 % at 95 % confidence, 385. For 3 %, 1,068. Halving the margin takes about four times as many people.',
          },
          {
            q: 'Does the size of the population matter?',
            a: 'Hardly, once it is larger than about 20,000 people. For a small group, such as the 1,000 customers of a shop, you need fewer: 278 in place of 385.',
          },
          {
            q: 'Does this show how many people Samp360 DIY can reach?',
            a: 'No, it is only arithmetic. A real count for your audience is made [inside the tool](/platform/find-survey-respondents).',
          },
        ]}
      />
      <Related paths={['/guides/how-many-people-to-invite', '/guides/incidence-rate', '/glossary']} />
    </>
  ),
  '/guides': () => (
    <>
      <Head
        path="/guides"
        hue="plum"
        way="swirl"
        show={icons('book-open', 'calculator', 'rocket')}
        h1="Survey fieldwork guides, in plain words"
        lead="What we explain most often to people who run their first field, and what some forget in their fiftieth. Each guide has one worked example and takes five minutes."
      />
      <Section>
        <ul className="shelf">
          {GUIDES.map((g) => (
            <li key={g.path} className={`hue-${g.hue}`}>
              <a href={g.path}>
                <Icon name={g.icon} size={34} />
                <h2>{g.h1}</h2>
                <p>{g.lead}</p>
                <small>{g.minutes} minutes to read</small>
              </a>
            </li>
          ))}
        </ul>
      </Section>
      <Related
        title="Tools for the same questions"
        paths={['/tools/survey-sample-calculator', '/glossary', '/platform']}
      />
    </>
  ),
  '/glossary': () => (
    <>
      <Head
        path="/glossary"
        hue="slate"
        way="wave"
        show={[{ text: 'IR' }, { text: 'LOI' }, { text: 'CPI' }]}
        h1="Market research glossary for the field"
        lead={`${WORDS.length} words you hear in every fieldwork call, each in one line. Where there is more to say, a link leads to it.`}
      />
      <Section>
        <Search label="Find a word" />
        <dl className="words" data-list>
          {WORDS.map((w) => (
            <div
              key={w.word}
              data-word
              id={w.word
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/-$/, '')}
            >
              <dt>{w.word}</dt>
              <dd>
                {w.means} {w.more && <a href={w.more}>{sitePage(w.more)!.name}</a>}
              </dd>
            </div>
          ))}
        </dl>
      </Section>
      <Related paths={['/guides', '/tools/survey-sample-calculator', '/faq']} />
    </>
  ),
  '/faq': () => (
    <>
      <Head
        path="/faq"
        hue="royal"
        way="burst"
        show={icons('message-circle-question-mark', 'check')}
        h1="Samp360 DIY: questions and answers"
        lead="Short answers, and a link where there is more. If yours is missing, [ask us](/contact)."
      />
      <Section>
        <Search label="Find a question" />
        <div className="faqs" data-list>
          {FAQ.map((g) => (
            <section key={g.group} data-group>
              <h2>{g.group}</h2>
              <Questions items={g.items} open />
            </section>
          ))}
        </div>
      </Section>
      <Related paths={['/contact', '/how-it-works', '/glossary']} />
    </>
  ),
  '/about': () => (
    <>
      <Head
        path="/about"
        hue="plum"
        way="swirl"
        show={['rings', { icon: 'users' }, { icon: 'globe' }]}
        h1="About Samp360 DIY, and what we stand for"
        lead="Behind every good answer there is a person. We build the tool that finds that person, asks politely, and says thank you."
      >
        <div className="row">
          <Button href="/film">Play film</Button>
        </div>
      </Head>
      <Article
        parts={[
          {
            title: 'Who we are',
            text: [
              'Samp360 DIY is made by a team that works in online sample and fieldwork every day. It belongs to a family of tools under the name Sampledge: SampTrek keeps projects and respondents in order, SampCode makes questionnaires, and SampIntel AI tests them before real people see them.',
              'Samp360 DIY is the one that brings the people. The name says what it should feel like: everything about your sample, all the way round, in your own hands.',
            ],
          },
          {
            title: 'Why we made it',
            text: [
              'Research has become fast. Questionnaires are written in hours, and results are charts a minute after the field closes. Only the part in between was still made of sheets, mails and waiting: who has people, how many, when do they start, why did it stop.',
              'We wanted one place where that is a matter of minutes, and where somebody without years in the field can do it well.',
            ],
          },
          {
            title: 'How we can support you',
            text: [],
            list: [
              ['Before you decide', 'We count people for your study and show you the tool on a project like yours.'],
              [
                'When you start',
                'We set up your workspace with you. Your admin invites the team and gives out the roles.',
              ],
              [
                'While you work',
                'Help is on every page, questions go to your admins inside the tool, and we are [one message away](/contact).',
              ],
            ],
          },
          {
            title: 'What we believe in',
            text: [],
            list: [
              [
                'A person decides',
                'The tool counts, warns and proposes. Sending, rewards and rejections are decided by people.',
              ],
              [
                'Members come first',
                "Somebody who is asked too often stops answering anybody. Limits and quiet hours protect everyone's next study.",
              ],
              [
                'Say what is so',
                'You find no invented customer voices, awards or growth numbers on this website. When we have some to show, they will be real.',
              ],
            ],
          },
        ]}
      />
      <Related title="Get to know us" paths={['/film', '/data-security', '/contact']} />
    </>
  ),
  '/film': () => (
    <>
      <section className="band ink film-page">
        <div className="wrap">
          <h1>The Samp360 DIY film</h1>
          <p className="lead">{FILM.about}</p>
          <Film first />
        </div>
      </section>
      <Section>
        <div className="what-row">
          <h2>What the film says</h2>
          <ol className="lines">
            {FILM.lines.map(([at, t]) => (
              <li key={at}>
                <time>0:{String(Math.floor(at)).padStart(2, '0')}</time>
                {t}
              </li>
            ))}
          </ol>
        </div>
      </Section>
      <Article
        parts={[
          {
            title: 'Why dots?',
            text: [
              'Each dot stands for one person. Alone, it says little. Thousands of them draw a map, a rocket, a result. That is what a sample is: many single people who together show a picture nobody could have drawn alone.',
              'You meet the same dots on this website and in the application.',
            ],
          },
          {
            title: 'Everything in it is real',
            text: [
              'The screens in the film are the application, with demo data. No actors, and no customers we do not have. The words stand on the screen, so it works without sound as well.',
              'After you [sign in](/get-started), the film is there once to welcome you. You can skip it, see it again under Help, or switch it off for good.',
            ],
          },
        ]}
      />
      <Related paths={['/about', '/how-it-works', '/demo']} />
    </>
  ),
  '/contact': async () => {
    const { company } = await getSite();
    return (
      <>
        <Head
          path="/contact"
          hue="royal"
          way="fly"
          show={icons('mail', 'message-circle-question-mark', 'hand-coins')}
          h1="Contact Samp360 DIY"
          lead="Tell us who you want to reach and by when. We answer by mail, and if you like, show you the tool on your own kind of project."
        />
        <Section>
          <div className="contact">
            <form className="form" data-enquiry action="/api/v1/site/enquiries" method="post">
              <h2>Write to us</h2>
              <p className="field">
                <label htmlFor="f-topic">What is it about?</label>
                <select id="f-topic" name="topic">
                  {ENQUIRY_TOPICS.map((t) => (
                    <option key={t} value={t}>
                      {ENQUIRY_NAMES[t]}
                    </option>
                  ))}
                </select>
              </p>
              <Field name="name" label="Your name" auto="name" />
              <Field name="email" label="Work e-mail" auto="email" type="email" />
              <Field name="company" label="Company (if you like)" auto="organization" />
              <p className="field">
                <label htmlFor="f-message">Your message</label>
                <textarea
                  id="f-message"
                  name="message"
                  rows={6}
                  maxLength={3000}
                  aria-describedby="e-message"
                  required
                  placeholder="For example: 300 parents in India and the UK, two weeks, ten minutes."
                />
                <small id="e-message" className="wrong" />
              </p>
              <p className="trap" aria-hidden="true">
                <label htmlFor="f-website">Leave this empty</label>
                <input id="f-website" name="website" tabIndex={-1} autoComplete="off" />
              </p>
              <button type="submit" className="btn btn-ink">
                Send message
              </button>
              <p data-say role="status" tabIndex={-1} />
              <noscript>
                <p>This form needs JavaScript.</p>
              </noscript>
              <p className="fine">
                We use this only to answer you. <a href="/privacy">Privacy</a>
              </p>
            </form>
            <div className="contact-side">
              <h2>Already using it?</h2>
              <p>
                Open <b>Help</b> in the application and ask there. Your admins see the question and answer in the same
                place. If you forgot your password, the <a href={`${APP_URL}/login`}>sign-in page</a> helps you right
                away.
              </p>
              {(company.email || company.phone || company.address) && (
                <>
                  <h2>Or directly</h2>
                  <address>
                    {company.email && <a href={`mailto:${company.email}`}>{company.email}</a>}
                    {company.phone && <a href={`tel:${company.phone.replace(/[^+\d]/g, '')}`}>{company.phone}</a>}
                    {company.address && <span>{company.address}</span>}
                  </address>
                </>
              )}
              <h2>It helps if you tell us</h2>
              <ul>
                <li>Who should answer, and in which countries</li>
                <li>How many completes you need, and by when</li>
                <li>How long the survey is</li>
                <li>What share of people you expect to qualify</li>
              </ul>
              <p>
                Not sure about the last one? Read about the <a href="/guides/incidence-rate">incidence rate</a>, or try
                the <a href="/tools/survey-sample-calculator">calculator</a>.
              </p>
            </div>
          </div>
        </Section>
        <Related title="While you wait" paths={['/demo', '/film', '/faq']} />
      </>
    );
  },
  '/privacy': async () => {
    const site = await getSite();
    const { company } = site;
    const stats = trackers(site);
    return (
      <>
        <Head
          path="/privacy"
          hue="slate"
          way="magnet"
          show={icons('lock', 'shield-check')}
          h1="Privacy on this website"
          lead="This page is about the website you are looking at. What happens to the data of survey respondents is on the [security page](/data-security)."
        />
        <Article
          parts={[
            {
              title: 'When you look around',
              text: [
                'You can read every page, use the calculator and watch the film without telling us who you are. The pages set no cookies for that, and the film comes from our own server, not from a video platform.',
                'Like every web server, ours writes down which address was opened and when, so that we can find faults and stop attacks.',
              ],
            },
            {
              title: 'When you write to us',
              text: [
                'The contact form sends us your name, your mail address, your company if you give it, your message, and the page you wrote from. We use them to answer you, and for nothing else. They are kept in our own system, where only the admins of our team can read them, and deleted when you ask us to.',
              ],
            },
            {
              title: 'Visitor statistics',
              text: [
                stats.ga4 || stats.gtm
                  ? 'If you agree, Google Analytics counts visits and sets cookies for it. If you say no, or nothing at all, nothing is loaded from Google. You can change your mind at any time with "Statistics" at the foot of each page.'
                  : 'There are none at the moment. If we ever add them, a question will appear first, and nothing is loaded before you say yes.',
              ],
            },
            {
              title: 'Your rights',
              text: [
                `You may ask what we have about you, have it corrected or have it deleted. Write to us through the [contact form](/contact)${company.email ? ` or to ${company.email}` : ''}.${company.legalName ? ` Responsible for this website: ${company.legalName}${company.address ? `, ${company.address}` : ''}.` : ''}`,
              ],
            },
          ]}
        />
      </>
    );
  },
};

const Field = ({ name, label, auto, type = 'text' }: { name: string; label: string; auto: string; type?: string }) => (
  <p className="field">
    <label htmlFor={`f-${name}`}>{label}</label>
    <input
      id={`f-${name}`}
      name={name}
      type={type}
      autoComplete={auto}
      aria-describedby={`e-${name}`}
      required={name !== 'company'}
      maxLength={name === 'email' ? 254 : 120}
    />
    <small id={`e-${name}`} className="wrong" />
  </p>
);
const Search = ({ label }: { label: string }) => (
  <p className="search" hidden>
    <label htmlFor="search">{label}</label>
    <input id="search" type="search" data-search autoComplete="off" />
    <span data-found role="status" />
  </p>
);

export function Body({ path }: { path: string }) {
  const own = PAGES[path];
  if (own) return own();
  const f = FEATURES.find((x) => x.path === path);
  if (f)
    return (
      <>
        <Head path={path} hue={f.hue} h1={f.h1} lead={f.lead} show={icons(f.icon, 'users', 'check')} way="swirl">
          <div className="row">
            <Button href="/get-started">Get started</Button>
          </div>
        </Head>
        <section className={`band hang hue-${f.hue}`}>
          <div className="wrap">
            <Shot name={f.shot} first tall={f.shot === 'launch'} />
          </div>
        </section>
        <Article parts={f.parts} />
        <Ask items={f.faqs} />
        <Related paths={f.related} />
      </>
    );
  const s = SOLUTIONS.find((x) => x.path === path);
  if (s)
    return (
      <>
        <Head path={path} hue={s.hue} h1={s.h1} lead={s.lead} show={icons(s.icon, 'users', 'check')} way="burst">
          <div className="row">
            <Button href="/contact">Talk about your study</Button>
          </div>
        </Head>
        <section className={`band white hue-${s.hue}`}>
          <div className="wrap days-row">
            <div>
              <h2>How it goes</h2>
              <ol className="days">
                {s.days.map(([when, text]) => (
                  <li key={when}>
                    <b>{when}</b>
                    <p>{text}</p>
                  </li>
                ))}
              </ol>
              <p className="fine">An example, to show the order of things.</p>
            </div>
            <Shot name={s.shot} sizes="(min-width: 1000px) 640px, 94vw" />
          </div>
        </section>
        <Article parts={s.parts} />
        <Ask items={s.faqs} />
        <Related paths={s.related} />
      </>
    );
  const g = GUIDES.find((x) => x.path === path);
  if (g)
    return (
      <>
        <Head path={path} hue={g.hue} h1={g.h1} lead={g.lead} show={icons(g.icon, 'book-open')} way="wave">
          <p className="by">
            By the Samp360 DIY team · {g.minutes} minutes ·{' '}
            <time dateTime={SITE_PAGES.find((p) => p.path === path)!.changed}>
              {new Date(SITE_PAGES.find((p) => p.path === path)!.changed).toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                timeZone: 'UTC',
              })}
            </time>
          </p>
        </Head>
        <Article
          parts={g.parts}
          aside={
            <div className={`short hue-${g.hue}`}>
              <h2>In short</h2>
              <p>
                <Rich>{g.short}</Rich>
              </p>
            </div>
          }
        />
        <Ask items={g.faqs} />
        <Related paths={g.related} />
      </>
    );
  throw new Error(`${path} has no content`);
}
