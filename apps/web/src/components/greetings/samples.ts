import {
  BUILT_IN_GREETINGS,
  compose,
  DEFAULT_RULES,
  type Greeting,
  type GreetingKind,
  type GreetingMessage,
  type GreetingRule,
} from '@s360/contracts';

/** A greeting as it would look now. The project and the years are examples, and say so. */
export function sample(
  kind: GreetingKind,
  name: string,
  message?: Pick<GreetingMessage, 'title' | 'line'>,
  rule: Pick<GreetingRule, 'scene' | 'sky'> = DEFAULT_RULES[kind],
): Greeting {
  const m = message ?? BUILT_IN_GREETINGS.find((x) => x.kind === kind)!;
  const words = { name, hour: new Date().getHours(), project: 'Example project', years: 3 };
  return { key: `preview:${kind}:${Date.now()}`, ...compose(kind, rule, m, words) };
}
