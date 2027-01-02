import {
  CATEGORY_LABELS,
  DEVICE_LABELS,
  PANEL_LABELS,
  PanelCode,
  SURVEY_AUDIENCE_LABELS,
  type AudienceCriteria,
} from '@s360/contracts';
import { Cake, Cpu, MailCheck, MapPin, type LucideIcon } from 'lucide-react';
import { agesText, valueLabel, type Attribute } from '@/lib/audience';
import { countryName } from '@/lib/ingestion';
import { attributeLook, AUDIENCE_LOOK, CATEGORY_LOOK, DEVICE_LOOK, PANEL_LOOK } from './looks';

/** Saved criteria as small labelled chips, in the order of the builder. */
export function CriteriaChips({ criteria: c, attributes }: { criteria: AudienceCriteria; attributes: Attribute[] }) {
  const chips: { key: string; icon: LucideIcon; text: string }[] = [
    ...(c.audience && c.audience !== 'adults'
      ? [{ key: 'audience', icon: AUDIENCE_LOOK[c.audience].icon, text: SURVEY_AUDIENCE_LABELS[c.audience] }]
      : []),
    ...(c.teenAges?.length ? [{ key: 'ages', icon: Cake, text: agesText(c) }] : []),
    ...(c.panels?.length ? c.panels : PanelCode.options).map((p) => ({
      key: p,
      icon: PANEL_LOOK[p].icon,
      text: PANEL_LABELS[p],
    })),
    ...(c.categories ?? []).map((x) => ({ key: x, icon: CATEGORY_LOOK[x].icon, text: CATEGORY_LABELS[x] })),
    ...(c.countries?.length
      ? [
          {
            key: 'countries',
            icon: MapPin,
            text:
              c.countries.length > 3
                ? `${c.countries.slice(0, 3).map(countryName).join(', ')} +${c.countries.length - 3}`
                : c.countries.map(countryName).join(', '),
          },
        ]
      : []),
    ...(c.attributes ?? []).map((f) => {
      const a = attributes.find((x) => x.key === f.key);
      return {
        key: f.key,
        icon: attributeLook(f.key).icon,
        text: `${a?.label ?? f.key}: ${f.values.map((v) => valueLabel(a, v)).join(' or ')}`,
      };
    }),
    ...(c.devices ?? []).map((d) => ({ key: d, icon: DEVICE_LOOK[d].icon, text: DEVICE_LABELS[d] })),
    ...(c.operatingSystems?.length ? [{ key: 'systems', icon: Cpu, text: c.operatingSystems.join(' or ') }] : []),
    ...(c.verifiedEmailOnly ? [{ key: 'verified', icon: MailCheck, text: 'Verified e-mail' }] : []),
  ];
  return (
    <ul className="flex flex-wrap gap-1.5">
      {chips.map(({ key, icon: Icon, text }) => (
        <li
          key={key}
          title={text}
          className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-surface-3 px-2 py-1 text-xs text-text"
        >
          <Icon className="size-3.5 shrink-0 text-accent" aria-hidden />
          <span className="max-w-64 truncate">{text}</span>
        </li>
      ))}
    </ul>
  );
}
