import type { Hue, Shot as ShotName } from '@/content/types';
import { FEATURES } from '@/content/features';
import { SOLUTIONS } from '@/content/solutions';
import { Plans } from './plans';
import { FAQ, STEPS } from '@/content/words';
import { APP_URL, getPage } from '@/lib/site';
import { sitePage } from '@s360/contracts';
import { Calculator } from './calculator';
import { Film } from './film';
import { Arrow, Button, Dots, Icon, Questions, Section, Shot } from './ui';

const HERO: [ShotName, string][] = [
  ['home', 'What needs you today'],
  ['find-people', 'Who can answer'],
  ['soft-launch', 'Send a few first'],
  ['reports', 'Take the report'],
];
const BY_HAND: [string, string][] = [
  ['Ask each panel by mail how many people it has', 'Count all panels at once, while the client is on the phone'],
  ['Copy quotas from a mail into a sheet', 'They arrive with the project'],
  ['Stay up to send when it is morning in Chicago', 'It waits for the morning there'],
  ['Remind people who have answered already', 'Reminders stop as soon as somebody opens the survey'],
  ['Learn on the last day that it will not be enough', 'The forecast warns you while there is time'],
  ['Argue about which completes count', 'One list of differences, settled during the field'],
];
const GALLERY: [ShotName, string, string, string][] = [
  [
    'projects',
    'Projects',
    'Every project with its state, countries and completes, and the next step as a button.',
    '/platform/fieldwork-management',
  ],
  [
    'find-people',
    'Find people',
    'Panels, people, countries and filters. Press Count and see who is there.',
    '/platform/find-survey-respondents',
  ],
  [
    'automation',
    'Automation',
    'By hand, with approval, or by itself. And one button that stops everything.',
    '/platform/survey-invitations',
  ],
  ['reports', 'Reports', 'Fourteen reports, as Excel, CSV or JSON.', '/platform/survey-reports'],
  ['settings', 'Settings', 'Connections, people, roles and security in one place.', '/integrations'],
  [
    'home-dark',
    'Dark mode',
    'The same home screen for late evenings. Ten colour themes, each light and dark.',
    '/platform/ai-copilot',
  ],
];
export const PANELS: { key: string; name: string; who: string; text: string; hue: Hue }[] = [
  {
    key: 't2o',
    name: 'Turn2Opinion',
    who: 'Consumers and business professionals',
    text: 'People who shop, travel, work and decide, and tell you about it.',
    hue: 'royal',
  },
  {
    key: 'mfr',
    name: 'MyFrequentRewards',
    who: 'Consumers, families and everyday life',
    text: 'Members who answer regularly and collect points for it.',
    hue: 'rust',
  },
  {
    key: 'mho',
    name: 'MyHealthOpinions',
    who: 'Patients, caregivers and health professionals',
    text: 'For topics that ask for care, in the question and in the invitation.',
    hue: 'teal',
  },
];
const SAFE: [string, string][] = [
  ['No names, no addresses', 'You work with member codes. Personal details stay in the panel database.'],
  [
    'Two steps to sign in, for everybody',
    'A password, and a code from your phone. Nobody can switch it off for themselves.',
  ],
  ['Eleven roles', 'Each person sees what their work needs, and nothing else.'],
  ['Every change has a name on it', 'The activity log shows who did what, and when.'],
];

export async function Home() {
  const { intro } = await getPage('/');
  return (
    <>
      <section className="hero hue-royal">
        <div className="wrap hero-row">
          <div className="hero-text">
            <h1>The right people for your survey. Found, invited and counted.</h1>
            <p className="lead">
              {intro ??
                'Samp360 DIY is the market research platform for your fieldwork. See who you can reach, launch in one window, and follow every complete until the target is full.'}
            </p>
            <div className="row">
              <Button href={`${APP_URL}/signup`}>Create account</Button>
              <Button href={`${APP_URL}/login`} kind="line">
                Log in
              </Button>
            </div>
          </div>
          <Dots
            show={[
              'map',
              { icon: 'users' },
              { icon: 'rocket' },
              { bars: [0.22, 0.38, 0.5, 0.71, 0.86, 1] },
              { text: '100%' },
            ]}
            way="fly"
            className="hero-dots"
          />
        </div>
        <div className="wrap hero-screen" data-tabs data-auto="1">
          <div className="tabs" role="tablist" aria-label="Screens of Samp360 DIY">
            {HERO.map(([s, t], i) => (
              <button key={s} type="button" role="tab" id={`ht-${s}`} aria-controls={`hp-${s}`} aria-selected={i === 0}>
                {t}
              </button>
            ))}
          </div>
          <div className="stack">
            {HERO.map(([s], i) => (
              <div key={s} role="tabpanel" id={`hp-${s}`} aria-labelledby={`ht-${s}`} className={i === 0 ? 'on' : ''}>
                <Shot name={s} first={i === 0} />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="band ink film-band" id="film">
        <div className="wrap">
          <div className="film-head">
            <h2>Who we are, in one minute.</h2>
            <p>What makes fieldwork hard, what we do about it, and what your day looks like afterwards.</p>
          </div>
          <Film />
          <p className="film-more">
            <a href="/film">Read what the film says</a>
          </p>
        </div>
      </section>

      <Section className="what">
        <div className="what-row">
          <h2>What is Samp360 DIY?</h2>
          <div>
            <p className="big">
              It sits between your questionnaire and the people who should answer it. Your survey tool asks the
              questions. Samp360 DIY finds the people, sends them the survey, keeps an eye on the field and closes the
              books.
            </p>
            <p>
              You run it yourself, in the browser. Agencies, field teams and insights teams use it to replace the
              sheets, mails and portals between a signed-off survey and a finished sample. It does not write
              questionnaires, and it does not pretend to.
            </p>
            <p>
              <a href="/about">More about us</a>
            </p>
          </div>
        </div>
      </Section>

      <section className="story" data-story data-hue={STEPS[0]!.hue} aria-labelledby="story-h">
        <div className="wrap story-row">
          <div className="story-side">
            <div>
              <h2 id="story-h">One project, from arrival to report</h2>
              <canvas className="dots story-dots" aria-hidden="true" />
              <ol className="marks" aria-hidden="true">
                {STEPS.map((s, i) => (
                  <li key={s.title} data-mark className={i ? '' : 'now'} />
                ))}
              </ol>
            </div>
          </div>
          <ol className="story-steps">
            {STEPS.map((s, i) => (
              <li key={s.title} data-step={s.hue} data-icon={s.icon} className={`hue-${s.hue}`}>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
                <Shot name={s.shot} sizes="(min-width: 1000px) 660px, 94vw" note={false} />
                <a className="more" href={s.more[1]}>
                  {s.more[0]}
                  <Arrow />
                </a>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <Section tone="light">
        <h2>What you stop doing by hand</h2>
        <ul className="hand">
          {BY_HAND.map(([old, now]) => (
            <li key={old} data-in>
              <s>{old}</s>
              <b>{now}</b>
            </li>
          ))}
        </ul>
      </Section>

      <Section>
        <div className="split-head">
          <h2>Eight things it does well</h2>
          <p>Each one works today, and each has a page that shows how.</p>
        </div>
        <ul className="does">
          {FEATURES.map((f) => (
            <li key={f.path} className={`hue-${f.hue}`}>
              <a href={f.path}>
                <span className="does-icon">
                  <Icon name={f.icon} size={30} />
                </span>
                <h3>{sitePage(f.path)!.name}</h3>
                <p>{f.card.does}</p>
                <p className="does-more">{f.card.gives}</p>
                <Arrow />
              </a>
            </li>
          ))}
        </ul>
      </Section>

      <Section tone="hot" id="calculator">
        <div className="split-head">
          <h2>How many people would you have to invite?</h2>
          <p>
            Move the sliders. The same sum, explained step by step, is in our{' '}
            <a href="/tools/survey-sample-calculator">sample calculator</a>.
          </p>
        </div>
        <Calculator />
      </Section>

      <Section className="gallery">
        <div className="split-head">
          <h2>Look around inside</h2>
          <p>These are the real screens, filled with demo data. Press one to look closer.</p>
        </div>
        <div data-tabs className="gal">
          <div className="tabs tabs-ink" role="tablist" aria-label="Screens">
            {GALLERY.map(([s, t], i) => (
              <button key={s} type="button" role="tab" id={`gt-${s}`} aria-controls={`gp-${s}`} aria-selected={i === 0}>
                {t}
              </button>
            ))}
          </div>
          <div className="stack">
            {GALLERY.map(([s, t, text, to], i) => (
              <div key={s} role="tabpanel" id={`gp-${s}`} aria-labelledby={`gt-${s}`} className={i === 0 ? 'on' : ''}>
                <Shot name={s} note={false} />
                <p className="gal-text">
                  {text}{' '}
                  <a href={to} aria-label={`More about ${t}`}>
                    See how it works
                  </a>
                </p>
              </div>
            ))}
          </div>
        </div>
        <div className="phones">
          <div>
            <h3>And on your phone</h3>
            <p>On the train, in a meeting, at the client. Every page fits a small screen, with the same buttons.</p>
            <Button href="/demo" kind="ink">
              Walk through the demo
            </Button>
          </div>
          <Shot name="phone-home" sizes="280px" note={false} />
          <Shot name="phone-projects" sizes="280px" note={false} />
        </div>
      </Section>

      <section className="panels" aria-labelledby="panels-h">
        <div className="wrap">
          <h2 id="panels-h">Three panels behind one search</h2>
        </div>
        {PANELS.map((p) => (
          <div key={p.key} className={`panel hue-${p.hue}`}>
            <div className="wrap panel-row">
              <span className="panel-logo">
                <img src={`/brands/${p.key}.png`} alt={p.name} width={108} height={108} loading="lazy" />
              </span>
              <h3>{p.name}</h3>
              <p>
                <b>{p.who}</b> {p.text}
              </p>
            </div>
          </div>
        ))}
        <div className="wrap panels-end">
          <p>
            Somebody who is a member of more than one still gets your survey only once.{' '}
            <a href="/panels">About the panels</a>
          </p>
        </div>
      </section>

      <Section tone="light">
        <h2>Who works with it</h2>
        <ul className="who">
          {SOLUTIONS.map((s) => (
            <li key={s.path} className={`hue-${s.hue}`}>
              <a href={s.path}>
                <Icon name={s.icon} size={34} />
                <h3>{sitePage(s.path)!.name}</h3>
                <p>{s.short}</p>
                <Arrow />
              </a>
            </li>
          ))}
        </ul>
      </Section>

      <Section tone="deep" hue="green" className="safe">
        <div className="safe-row">
          <div>
            <h2>Nobody is invited until you say so.</h2>
            <Dots
              show={[{ icon: 'shield-check' }, { icon: 'lock' }, { icon: 'badge-check' }]}
              way="magnet"
              className="safe-dots"
            />
            <Button href="/data-security" kind="white">
              How we protect data
            </Button>
          </div>
          <dl>
            {SAFE.map(([t, d]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Section>

      <Plans />

      <Section>
        <h2>Three ways in</h2>
        <Doors />
      </Section>

      <Section tone="light">
        <div className="ask">
          <h2>Questions people ask first</h2>
          <div>
            <Questions
              items={[
                FAQ[0]!.items[0]!,
                FAQ[0]!.items[3]!,
                FAQ[1]!.items[0]!,
                FAQ[2]!.items[0]!,
                FAQ[2]!.items[1]!,
                FAQ[3]!.items[0]!,
              ]}
            />
            <p className="ask-all">
              <a href="/faq">All questions and answers</a>
            </p>
          </div>
        </div>
      </Section>
    </>
  );
}

export const Doors = () => (
  <ul className="doors">
    <li className="hue-royal">
      <Icon name="lock" size={34} />
      <h3>I have an account</h3>
      <p>Sign in with your e-mail, your password and the code from your phone.</p>
      <Button href={`${APP_URL}/login`} kind="white">
        Log in
      </Button>
    </li>
    <li className="hue-violet">
      <Icon name="users" size={34} />
      <h3>My company uses it already</h3>
      <p>Fill in three short steps. An admin of your workspace approves you.</p>
      <Button href={`${APP_URL}/signup`} kind="white">
        Ask for an account
      </Button>
    </li>
    <li className="hue-navy">
      <Icon name="building-complex" size={34} />
      <h3>We are new here</h3>
      <p>Tell us who you want to reach. We show you the tool and set up your workspace.</p>
      <Button href="/contact" kind="white">
        Request access
      </Button>
    </li>
  </ul>
);
