import { completesFor, invitesFor } from '@/lib/sample';

const START = { margin: 5, sure: 95 as const, ir: 50, finish: 85, respond: 20 };
const n = (x: number) => x.toLocaleString('en-US');
const Slide = ({
  id,
  label,
  hint,
  min,
  max,
  step = 1,
  value,
}: {
  id: string;
  label: string;
  hint: string;
  min: number;
  max: number;
  step?: number;
  value: number;
}) => (
  <div className="slide">
    <label htmlFor={`c-${id}`}>
      {label} <output data-out={id}>{value} %</output>
    </label>
    <input
      id={`c-${id}`}
      name={id}
      type="range"
      min={min}
      max={max}
      step={step}
      defaultValue={value}
      aria-describedby={`h-${id}`}
    />
    <small id={`h-${id}`}>{hint}</small>
  </div>
);

/** Works without a server: enhance/calculator.ts does the same sums (lib/sample.ts) while the sliders move. */
export function Calculator() {
  const completes = completesFor(START.margin, START.sure);
  const r = invitesFor(completes, START.ir, START.finish, START.respond);
  return (
    <form className="calc" data-calc>
      <div className="calc-in">
        <Slide
          id="margin"
          label="Margin of error"
          hint="How far a result may be off. Smaller needs more people."
          min={1}
          max={10}
          step={0.5}
          value={START.margin}
        />
        <div className="slide">
          <label htmlFor="c-sure">How sure you want to be</label>
          <select id="c-sure" name="sure" defaultValue={95}>
            <option value={90}>90 %</option>
            <option value={95}>95 %, the usual choice</option>
            <option value={99}>99 %</option>
          </select>
        </div>
        <Slide
          id="ir"
          label="Incidence rate"
          hint="Of 100 people who start, how many fit?"
          min={1}
          max={100}
          value={START.ir}
        />
        <Slide
          id="finish"
          label="Completion rate"
          hint="Of 100 who fit, how many reach the end?"
          min={30}
          max={100}
          value={START.finish}
        />
        <Slide
          id="respond"
          label="Response rate"
          hint="Of 100 invited, how many start?"
          min={1}
          max={60}
          value={START.respond}
        />
      </div>
      <div className="calc-out" aria-live="polite">
        <div className="hundred" aria-hidden>
          {Array.from({ length: 100 }, (_, i) => (
            <i key={i} className={i < START.ir ? 'on' : ''} />
          ))}
        </div>
        <p className="calc-say">
          Of 100 people who start, <b data-out="fit">{START.ir}</b> fit your survey.
        </p>
        <dl>
          <div>
            <dt>Completes you need</dt>
            <dd data-out="completes">{n(completes)}</dd>
          </div>
          <div>
            <dt>People who must start</dt>
            <dd data-out="start">{n(r.start)}</dd>
          </div>
          <div className="calc-big">
            <dt>People to invite</dt>
            <dd data-out="invite">{n(r.invite)}</dd>
          </div>
        </dl>
      </div>
    </form>
  );
}
