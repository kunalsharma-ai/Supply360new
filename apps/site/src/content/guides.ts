import type { Guide } from './types';

/** General knowledge about fieldwork, with sums anybody can check. No figures from studies that we cannot name. */
export const GUIDES: Guide[] = [
  {
    path: '/guides/incidence-rate',
    hue: 'teal',
    icon: 'user-search',
    minutes: 5,
    h1: 'Incidence rate in market research',
    lead: 'It is the number that decides how long a study takes and what it costs. And it is the one most often guessed.',
    short:
      'The incidence rate (IR) is the share of people who qualify for a survey out of all who were checked. IR = completes ÷ (completes + screen-outs) × 100.',
    parts: [
      {
        title: 'The formula, with an example',
        text: [
          'You want to talk to people who bought a bicycle this year. 400 people start your survey. 100 of them bought one and finish it; 300 did not and are screened out.',
        ],
        sum: '100 ÷ (100 + 300) × 100 = 25 %',
      },
      {
        title: 'Who counts, and who does not',
        text: [
          'Count people who got a clear answer: you qualify, or you do not. Leave out those who left before the screening questions ended, because nobody knows what they were. Leave out people who were turned away only because a quota was full, too. They did qualify; you just had enough of them.',
          'Teams differ in these details. Agree on the definition before the field starts, and write it into the briefing.',
        ],
      },
      {
        title: 'Why it sets the price and the time',
        text: [
          'Halve the incidence rate, and you need twice as many people to start for the same number of completes. This is what that looks like for 300 completes:',
        ],
        table: {
          head: ['Incidence rate', 'People who must be screened', 'Screened out'],
          rows: [
            ['80 %', '375', '75'],
            ['50 %', '600', '300'],
            ['25 %', '1,200', '900'],
            ['10 %', '3,000', '2,700'],
            ['5 %', '6,000', '5,700'],
          ],
        },
      },
      {
        title: 'When it comes in lower than planned',
        text: ['It happens in the best projects. Go through this list in order, from the cheapest fix to the dearest.'],
        list: [
          ['Read the screener', 'One question that many misread can ruin the rate. Look where people are turned away.'],
          [
            'Use profile filters',
            'Invite only people whose profile already fits, so the survey has less to screen out.',
          ],
          ['Look at the mix', 'One country or quota may pull the whole average down. Handle that one alone.'],
          [
            'Loosen the definition',
            'Bought in the last twelve months, in place of six. Ask the client, and write it down.',
          ],
          [
            'Plan again',
            'Work out the new number of invitations and tell everybody the new date today, not on the deadline.',
          ],
        ],
      },
      {
        title: 'How to know it before you start',
        text: [
          'Send the survey to a few people first. After the first dozens of screened people you have a rate that is better than any guess. Our guide to the [soft launch](/guides/soft-launch-survey) shows how. Then put your rate into the [sample calculator](/tools/survey-sample-calculator).',
        ],
      },
    ],
    faqs: [
      {
        q: 'Is incidence rate the same as response rate?',
        a: 'No. The response rate says how many of the invited people start. The incidence rate says how many of those who were screened qualify.',
      },
      {
        q: 'What is a good incidence rate?',
        a: 'There is none. A study on breakfast has a high one and a study on private pilots a low one. What matters is that the real rate is close to the planned one.',
      },
    ],
    related: ['/guides/how-many-people-to-invite', '/platform/fieldwork-management', '/guides/survey-quotas'],
  },
  {
    path: '/guides/soft-launch-survey',
    hue: 'violet',
    icon: 'rocket',
    minutes: 5,
    h1: 'The soft launch of a survey',
    lead: 'Ten careful minutes with the first answers can save a whole field. Here is what to look at, and how many people you need for it.',
    short:
      'A soft launch sends a survey to a small part of the sample first, often about a tenth. You check the answers, fix what is wrong, and only then send it to everybody else.',
    parts: [
      {
        title: 'What it protects you from',
        text: [
          'A wrong filter that sends everybody past question 12. A list without "none of these". A link that fails on one kind of phone. Mistakes like these are free to fix after thirty completes, and very expensive after a thousand, because people cannot be asked twice.',
        ],
      },
      {
        title: 'How many people are enough',
        text: [
          'About a tenth of the completes you need is a common rule. Below thirty completes you learn little about how long the survey takes or how many qualify. In a small study, take thirty; in a very large one, a hundred usually shows all there is to see.',
          'Make sure each important group is in it. Thirty completes from one country say nothing about the other five.',
        ],
        sum: '600 completes needed → soft launch with about 60',
      },
      {
        title: 'Seven things to check',
        text: ['Look at the data, not only at the dashboard.'],
        list: [
          ['Length', 'Is the median close to what you promised members?'],
          ['Incidence rate', 'Does it match the plan? If not, plan again now.'],
          ['Routes', 'Did people see the questions they should, and no others?'],
          ['Drop-outs', 'Is there one page where many leave?'],
          ['Open answers', 'Do they make sense, or did people misread the question?'],
          ['Quotas', 'Do they count up where they should?'],
          ['The way back', 'Does everybody land on the right page at the end, and get the right status?'],
        ],
      },
      {
        title: 'Then, all at once or in batches',
        text: [
          'Once it is clean, send the rest. In one go when time is short. In batches when quotas are tight, so that you do not invite people into a group that is already full.',
          'If you changed a question, decide whether the first completes still count. Be strict: if the change touches the answer, they do not.',
        ],
      },
    ],
    faqs: [
      {
        q: 'Is a soft launch the same as a pretest?',
        a: 'No. A pretest asks a few people what they think of the questionnaire. A soft launch is the real field with real respondents, only small.',
      },
      {
        q: 'How long should it last?',
        a: 'Long enough to include an evening, because people at work and people at home answer at different times. A day is common.',
      },
    ],
    related: ['/platform/survey-launch', '/guides/length-of-interview', '/guides/reduce-survey-drop-out'],
  },
  {
    path: '/guides/survey-quotas',
    hue: 'plum',
    icon: 'chart-column',
    minutes: 5,
    h1: 'Survey quotas, explained with one example',
    lead: 'Quotas make a sample look like the people it stands for. Too many of them, and the field never ends.',
    short:
      'A survey quota is a limit on how many completes a group may give, for example 150 women and 150 men. When a group has enough, the survey closes for it.',
    parts: [
      {
        title: 'Why not simply take who comes',
        text: [
          'Some groups answer faster than others. Without limits, a study of 300 people may end with 210 women and 90 men, and every result leans to one side. Quotas stop the fast group and wait for the slow one.',
        ],
      },
      {
        title: 'Simple or nested',
        text: [
          'Simple quotas count each trait alone: so many women, so many people under 35. Nested quotas count them together: so many women under 35. Nested is more exact and much harder to fill, because the number of groups multiplies.',
        ],
        table: {
          head: ['300 completes', 'Women', 'Men', 'All'],
          rows: [
            ['18 to 34', '45', '45', '90'],
            ['35 to 54', '60', '60', '120'],
            ['55 and older', '45', '45', '90'],
            ['All', '150', '150', '300'],
          ],
        },
      },
      {
        title: 'Count your groups before you agree to them',
        text: [
          'Two genders, three ages and four regions are twenty-four groups. With 300 completes, that is about twelve people each. Too few to say anything about one group, and one rare group can hold up all the others.',
        ],
        sum: '2 × 3 × 4 = 24 groups → 300 ÷ 24 ≈ 12 people in each',
      },
      {
        title: 'What "quota full" feels like',
        text: [
          'A member opens your mail, starts, and reads that enough people like them have answered already. That is fair once and annoying every week. Three habits keep it rare:',
        ],
        list: [
          ['Filter first', 'Invite only people from groups that are still open.'],
          ['Send in batches', 'Small groups of invitations let a quota close before the next group is asked.'],
          ['Ask early', 'Put the quota questions at the start, so nobody is turned away after ten minutes.'],
        ],
      },
      {
        title: 'When one group will not fill',
        text: [
          'Say so early. You can wait, widen the group, or accept fewer and weight the results. Weighting is a fair tool in small doses; a group of five people that counts as thirty is not.',
        ],
      },
    ],
    faqs: [
      {
        q: 'What does "quota full" mean for a respondent?',
        a: 'That enough people of their group have answered. They did nothing wrong, and it says nothing about the quality of their answers.',
      },
      {
        q: 'Do quotas make a sample representative?',
        a: 'They make it match the population on the traits you chose. On all other traits, they promise nothing.',
      },
    ],
    related: ['/platform/fieldwork-management', '/guides/incidence-rate', '/tools/survey-sample-calculator'],
  },
  {
    path: '/guides/length-of-interview',
    hue: 'green',
    icon: 'clock',
    minutes: 4,
    h1: 'Length of interview: measure it, then cut it',
    lead: 'Everybody underestimates how long their own survey takes, because they already know the answers.',
    short:
      'Length of interview (LOI) is the time a respondent needs from the first question to the last. Report the median, because a few people who leave the page open overnight distort the average.',
    parts: [
      {
        title: 'Median, not average',
        text: [
          'Five people need 8, 9, 10, 11 and 240 minutes. The last one went for lunch. The average says almost an hour. The median says what really happened.',
        ],
        sum: 'Average 55.6 minutes · Median 10 minutes',
      },
      {
        title: 'What a long survey costs you',
        text: ['Time is the price a respondent pays. When it is too high, they pay with something else.'],
        list: [
          ['They leave', 'Each extra page is one more place to stop.'],
          ['They hurry', 'Answers late in a long survey get shorter, straighter and less true.'],
          ['They do not come back', 'The next invitation goes unread, and that costs the whole panel, not only you.'],
        ],
      },
      {
        title: 'Estimate it before the field',
        text: [
          'Read the questionnaire aloud to somebody who has never seen it, and use a clock. Count rows, not questions: a grid of twelve rows is twelve answers, however small it looks on your screen.',
          'Then let the soft launch correct you. If members were promised ten minutes and the median is sixteen, change the promise or the survey before you go on.',
        ],
      },
      {
        title: 'Cut it without losing anything',
        text: [
          'Go through every question and ask which decision would change with the answer. If nobody can name one, it goes. Then look at these:',
        ],
        list: [
          ['What you know already', 'Do not ask for age or region when the panel has told you.'],
          ['Grids', 'Split them, or ask each person only some of the rows.'],
          ['"Just in case" blocks', 'Move them to a second survey, for the people who said yes to the first topic.'],
        ],
      },
      {
        title: 'Too fast is a signal as well',
        text: [
          'Somebody who needs a third of the median has hardly read the questions. Mark such answers and look at them, but do not delete by clock alone: some people are simply quick. That is why [quality flags](/platform/survey-data-quality) wait for a person.',
        ],
      },
    ],
    faqs: [
      {
        q: 'What is LOI in market research?',
        a: 'Length of interview: how long a respondent takes to finish the survey. It is usually given as the median in minutes.',
      },
      {
        q: 'How long should an online survey be?',
        a: 'As short as your decision allows. Many researchers aim for ten minutes or less, and pay more attention to phones, where patience is shorter.',
      },
    ],
    related: ['/guides/reduce-survey-drop-out', '/platform/survey-data-quality', '/guides/soft-launch-survey'],
  },
  {
    path: '/guides/how-many-people-to-invite',
    hue: 'rust',
    icon: 'send',
    minutes: 4,
    h1: 'How many people to invite to a survey',
    lead: 'Start from the completes you need and walk backwards. Three short divisions, and you have your number.',
    short:
      'Invitations = completes ÷ incidence rate ÷ completion rate ÷ response rate. For 300 completes at 50 %, 85 % and 20 %, that is about 3,530 invitations.',
    parts: [
      {
        title: 'The sum, step by step',
        text: [
          'Say you need 300 completes. Half of the people qualify, 85 of 100 who qualify finish, and one in five who get the mail starts.',
        ],
        table: {
          head: ['Step', 'Sum', 'People'],
          rows: [
            ['People who must qualify', '300 ÷ 0.85', '353'],
            ['People who must start', '353 ÷ 0.50', '706'],
            ['People to invite', '706 ÷ 0.20', '3,530'],
          ],
        },
      },
      {
        title: 'Where to get the three rates',
        text: [],
        list: [
          [
            'Incidence rate',
            'From an earlier study or a soft launch. Read [how to work it out](/guides/incidence-rate).',
          ],
          ['Completion rate', 'How many who qualify reach the end. Long surveys and phones pull it down.'],
          [
            'Response rate',
            'How many who are invited start. It depends on the panel, the topic, the reward and the hour.',
          ],
        ],
      },
      {
        title: 'Do not send them all at once',
        text: [
          'The sum is a plan, not a fact. Send a part, measure, and let the real rates set the next part. If you send all 3,530 and the rates turn out better than planned, hundreds of people open a survey that is already full.',
          'Batches also spread answers over mornings, evenings and the weekend, so your sample is not made only of people who read mail at nine.',
        ],
      },
      {
        title: 'Reminders are cheaper than new people',
        text: [
          'Many who do not answer simply forgot. A reminder after a day and another after three reach people who already fit, and cost no new sample. Stop as soon as somebody opens the survey.',
        ],
      },
      {
        title: 'Let the calculator do it',
        text: [
          'The [sample calculator](/tools/survey-sample-calculator) does this sum while you move the sliders, and shows what each rate does to the total.',
        ],
      },
    ],
    faqs: [
      {
        q: 'What response rate should I expect?',
        a: 'Measure your own. It changes with panel, topic, reward and time of day so much that a number from somebody else can mislead you badly.',
      },
      {
        q: 'Should I invite more people to be safe?',
        a: 'Plan a reserve, but keep it back. Send it only when the first batches show that you need it.',
      },
    ],
    related: ['/tools/survey-sample-calculator', '/platform/survey-invitations', '/guides/incidence-rate'],
  },
  {
    path: '/guides/reduce-survey-drop-out',
    hue: 'navy',
    icon: 'rotate-ccw-clock',
    minutes: 5,
    h1: 'Reduce survey drop-out with nine small fixes',
    lead: 'People rarely leave a survey because of the topic. They leave because of one page.',
    short:
      'The drop-out rate is the share of people who start a survey and leave before the end: drop-outs ÷ starts × 100. Most of it comes from a few pages, so find those first.',
    parts: [
      {
        title: 'Find the page before you fix the survey',
        text: [
          'Count on which page people were last seen. Usually the curve is flat, with one or two cliffs. Repair the cliffs, and leave the rest alone.',
        ],
        sum: '60 drop-outs ÷ 400 starts × 100 = 15 %',
      },
      {
        title: 'Nine fixes, cheapest first',
        text: [],
        list: [
          [
            'Say how long it takes',
            'And tell the truth. A survey that runs twice as long as promised loses people at the end, where it hurts most.',
          ],
          ['Start with an easy question', 'Nobody leaves after a question they enjoyed.'],
          ['Open it on a small phone', 'If you have to pinch, so do your respondents.'],
          ['Break up grids', 'Twelve rows by seven columns is a wall. Show one row at a time.'],
          ['Explain sensitive questions', 'One line on why you ask, and a way to skip.'],
          ['Allow "I do not know"', 'Forcing an answer gets you a false one, or none.'],
          ['Save as they go', 'So that a lost connection is not a lost person.'],
          ['Show progress honestly', 'A bar that stands still for five pages is worse than no bar.'],
          ['Cut the last block', 'The questions nobody fought for are usually there.'],
        ],
      },
      {
        title: 'Bring back those who left',
        text: [
          'Somebody who stopped halfway already qualified and already cared. Send them the same link once more, a day later, with a friendly line. [Reinviting drop-outs](/platform/recontact-surveys) costs less than finding somebody new, and it is allowed only a few times, so that it stays friendly.',
        ],
      },
      {
        title: 'Drop-out is not screen-out',
        text: [
          'A screen-out was turned away by your questions. A drop-out walked away from them. Mix the two and you repair the wrong thing: many screen-outs are a matter of [incidence rate](/guides/incidence-rate), many drop-outs a matter of the survey.',
        ],
      },
    ],
    faqs: [
      {
        q: 'What is a normal drop-out rate?',
        a: 'It depends on length, device and topic. Compare your survey with your own earlier ones, and page with page.',
      },
      {
        q: 'Do rewards stop people from leaving?',
        a: 'They help people start. A bad page still loses them. Fix the page first.',
      },
    ],
    related: ['/platform/recontact-surveys', '/guides/length-of-interview', '/guides/soft-launch-survey'],
  },
];
