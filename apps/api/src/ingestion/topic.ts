/**
 * The name of a project in Samp360 DIY. SampTrek's own project name often carries the client, a wave or a code, so it
 * is never shown: the project gets a topic, and members get a friendly survey name made from the same topic.
 *
 * Fixed rules, no model: every name below was written here, so nothing out of SampTrek's text can slip through. When
 * no rule fits, the name says only what kind of people it is for.
 */
interface Topic {
  /** For staff. */
  topic: string;
  /** For members, on the panel's Surveys page and in the mail. Never a health topic. */
  member: string;
}
const NEUTRAL = 'Share your opinion';
const t = (topic: string, member: string): Topic => ({ topic, member });

const HEALTH = t('Health and medicine', NEUTRAL);
/** The first that fits wins, so narrow subjects stand above wide ones. */
const RULES: [RegExp, Topic][] = [
  [
    /\b(pharma\w*|medicines?|medication|drugs?|patients?|disease|diabet\w*|cancer|oncolog\w*|health\s?care|health|hospitals?|doctors?|physicians?|nurses?|hcps?|vaccin\w*|therap\w*|clinical|copd|asthma|obesity|mental)\b/i,
    HEALTH,
  ],
  [/\b(coffee|tea|café|cafe)\b/i, t('Coffee and tea', 'Your coffee and tea moments')],
  [/\b(beer|wine|spirits?|whisk(e)?y|vodka|alcohol\w*)\b/i, t('Alcoholic drinks', 'Drinks and going out')],
  [/\b(beverages?|soft drinks?|juices?|water|energy drinks?|drinks?)\b/i, t('Drinks', 'What you like to drink')],
  [/\b(restaurants?|fast food|qsr|food delivery|takeaway|dining)\b/i, t('Eating out', 'Eating out and ordering in')],
  [/\b(grocer\w*|supermarkets?|household shopp\w*)\b/i, t('Grocery shopping', 'Your grocery shopping')],
  [
    /\b(snacks?|chocolates?|confectionery|biscuits?|dairy|cheese|yogh?urts?|foods?|cooking|meals?|nutrition)\b/i,
    t('Food and snacks', 'Food you enjoy'),
  ],
  [
    /\b(skin\s?care|beauty|cosmetics?|make-?up|hair\s?care|shampoo|fragrances?|personal care)\b/i,
    t('Beauty and personal care', 'Your everyday care routine'),
  ],
  [/\b(clean(ing|ers?)|detergents?|laundry)\b/i, t('Home cleaning', 'Keeping your home clean')],
  [/\b(evs?|electric (vehicles?|cars?))\b/i, t('Electric cars', 'Your next car')],
  [
    /\b(cars?|automotive|auto|vehicles?|motor\w*|tyres?|tires?|driv(ing|ers?))\b/i,
    t('Cars and driving', 'Cars and driving'),
  ],
  [/\b(stream(ing|ers?)|tv|television|films?|movies?|ott)\b/i, t('Streaming and TV', 'What you like to watch')],
  [/\b(gam(es?|ing|ers?)|esports?|consoles?)\b/i, t('Gaming', 'Games you play')],
  [/\b(music|podcasts?|radio|audio)\b/i, t('Music and audio', 'What you like to listen to')],
  [/\b(social media|influencers?)\b/i, t('Social media', 'Your time on social media')],
  [/\b(news|media|magazines?|advert\w*|ads?|campaigns?)\b/i, t('Media and advertising', 'What you see and read')],
  [/\b(smartphones?|mobiles?|phones?|telecoms?|broadband|5g)\b/i, t('Phones and internet', 'Your phone and internet')],
  [
    /\b(software|saas|cloud|cyber\s?security|it decision\w*|itdms?|data cent(er|re)s?)\b/i,
    t('Business technology', 'Technology at work'),
  ],
  [/\b(ai|artificial intelligence|chatbots?)\b/i, t('Artificial intelligence', 'New technology and you')],
  [
    /\b(technology|tech|electronics?|laptops?|computers?|gadgets?|appliances?|smart home)\b/i,
    t('Technology', 'Technology in your life'),
  ],
  [
    /\b(banks?|banking|credit cards?|payments?|fintech|loans?|mortgages?)\b/i,
    t('Banking and payments', 'Money in everyday life'),
  ],
  [/\b(insurance|insurers?)\b/i, t('Insurance', 'Planning ahead')],
  [
    /\b(invest(ments?|ors?|ing)|wealth|pensions?|crypto\w*|financ\w*)\b/i,
    t('Money and investing', 'Money and planning'),
  ],
  [/\b(travel\w*|hotels?|airlines?|flights?|holidays?|tourism|trips?)\b/i, t('Travel', 'Travel and holidays')],
  [
    /\b(fashion|cloth(es|ing)|apparel|shoes|footwear|sneakers?|luxury|jewell?ery)\b/i,
    t('Fashion', 'What you like to wear'),
  ],
  [/\b(sports?|fitness|gyms?|football|cricket|running)\b/i, t('Sport and fitness', 'Sport and staying active')],
  [/\b(pets?|dogs?|cats?)\b/i, t('Pets', 'Life with pets')],
  [/\b(bab(y|ies)|parent(s|ing)?|child(ren)?|kids?|toys?|teens?)\b/i, t('Family and children', 'Family life')],
  [/\b(school|education|universit\w*|students?|learning|training)\b/i, t('Education', 'Learning and education')],
  [/\b(jobs?|employees?|employment|recruit\w*|workplace|hiring)\b/i, t('Work and careers', 'Your working life')],
  [
    /\b(energy|electricity|solar|sustainab\w*|environment\w*|climate|recycling)\b/i,
    t('Energy and environment', 'Energy and the environment'),
  ],
  [/\b(homes?|furniture|diy|real estate|housing|garden\w*)\b/i, t('Home and living', 'Your home')],
  [/\b(e-?commerce|online shopp\w*|shopp(ing|ers?)|retail\w*|stores?)\b/i, t('Shopping', 'How you shop')],
  [/\b(politic\w*|elections?|voters?|government|citizens?|public services?)\b/i, t('Society', 'Your view on society')],
  [
    /\b(b2b|business(es)?|decision[\s-]?makers?|professionals?|executives?|managers?|procurement|smbs?|smes?)\b/i,
    t('Business', 'Your view on business'),
  ],
  [/\b(b2c|consumers?|adults?|gen ?pop|general population)\b/i, t('Everyday life', NEUTRAL)],
];
const UNKNOWN = t('General survey', NEUTRAL);

export interface TopicSource {
  name: string;
  clientName: string | null;
  category: string | null;
  targetGroups: (string | null)[];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const clean = (s: string, client: string | null) => {
  let out = s.replace(/[_/·|]+/g, ' ');
  // "Acme Health: snacks" is about snacks, and "Coffee Republic" as a client says nothing about the survey.
  for (const w of [client, ...(client ?? '').split(/\s+/)])
    if (w && w.trim().length > 1) out = out.replace(new RegExp(`(?<!\\p{L})${escape(w.trim())}(?!\\p{L})`, 'giu'), ' ');
  return out;
};
const pick = (text: string) => RULES.find(([re]) => re.test(text))?.[1];

function topicFor(p: TopicSource): Topic {
  const name = clean(p.name, p.clientName);
  const rest = [...p.targetGroups, p.category].map((x) => (x ?? '').replace(/[-_]+/g, ' '));
  // A health audience or category keeps any other subject from hiding that members must not see a health topic.
  if ([name, ...rest].some((x) => pick(x) === HEALTH)) return HEALTH;
  for (const x of [name, ...rest]) {
    const hit = pick(x);
    if (hit) return hit;
  }
  return UNKNOWN;
}

export const topicOf = (p: TopicSource) => topicFor(p).topic;

const MEMBER = new Map([...RULES.map(([, x]) => x), UNKNOWN].map((x) => [x.topic, x.member]));
/** The survey name for members, from the project's topic. */
export const memberTitleOf = (topic: string) => MEMBER.get(topic) ?? NEUTRAL;

/** Why a survey name must not go to members, or null. It may name neither the client nor SampTrek's project name. */
export function revealing(
  title: string,
  p: { sourceName: string | null; clientName: string | null; projectCode: string },
) {
  const has = (x: string | null) =>
    !!x &&
    x.trim().length > 2 &&
    new RegExp(`(?<![\\p{L}\\p{N}])${escape(x.trim())}(?![\\p{L}\\p{N}])`, 'iu').test(title);
  if (has(p.clientName)) return 'The survey name contains the client. Members must not see who the client is.';
  if (has(p.projectCode)) return 'The survey name contains the project code. Use the topic only.';
  // One plain word such as "Coffee" is a topic, not a project name.
  if (p.sourceName && /\s/.test(p.sourceName.trim()) && has(p.sourceName))
    return 'This is the project name from SampTrek. Use the topic only.';
  return null;
}
