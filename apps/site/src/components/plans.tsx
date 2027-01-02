import { APP_URL, getPlans } from '@/lib/site';
import { Button, Icon, Section } from './ui';

const money = (amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
};

/** The plans as the Samp360 DIY team set them in the Console or the Master Console. Nothing while the app is free. */
export async function Plans() {
  const s = await getPlans();
  if (!s.subscriptions || !s.plans.length) return null;
  const currency = s.currencies[0];
  return (
    <Section id="plans">
      <h2>Plans</h2>
      <ul className="plans">
        {s.plans.map((p) => {
          const prices = p.prices.filter((x) => x.currency === currency);
          return (
            <li key={p.key} className={p.highlighted ? 'plan-best' : undefined}>
              {p.highlighted && <p className="plan-tag">Recommended</p>}
              <h3>{p.name}</h3>
              {p.text && <p>{p.text}</p>}
              {p.priceText || !prices.length ? (
                <p className="plan-price">{p.priceText || 'On request'}</p>
              ) : (
                prices.map((x, i) => (
                  <p key={x.every} className={i ? undefined : 'plan-price'}>
                    {money(x.amount, x.currency)} <small>a {x.every}</small>
                  </p>
                ))
              )}
              <ul>
                {p.points.map((t) => (
                  <li key={t}>{t}</li>
                ))}
                {p.limits.map((l) => (
                  <li key={l.name}>
                    {l.name}: {l.value === null ? 'no limit' : `${l.value.toLocaleString('en-IN')} ${l.unit}`.trim()}
                  </li>
                ))}
                {p.features.map((f) => (
                  <li key={f.name} className={f.included ? undefined : 'plan-not'}>
                    {f.included ? <Icon name="check" size={16} /> : <span aria-hidden>×</span>} {f.name}
                    {!f.included && <span className="sr"> is not included</span>}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      <Button href={`${APP_URL}/signup`}>Create account</Button>
    </Section>
  );
}
