import { useId } from 'react';
import { DAYS, DAY_NAMES, type Day, type OpeningHours } from '../api/types';

interface Props {
  value: OpeningHours;
  onChange: (next: OpeningHours) => void;
}

/** Weekly opening hours: each day is closed or has one or more open/close periods. */
export function HoursEditor({ value, onChange }: Props) {
  const id = useId();
  const set = (day: Day, periods: OpeningHours[Day]) =>
    onChange({ ...value, [day]: periods });

  return (
    <fieldset className="hours">
      <legend>Opening hours</legend>
      {DAYS.map((day) => {
        const periods = value[day];
        const open = periods.length > 0;
        return (
          <div key={day} className="hours-day">
            <div className="check">
              <input
                id={`${id}-${day}`}
                type="checkbox"
                checked={open}
                onChange={(e) =>
                  set(
                    day,
                    e.target.checked ? [{ open: '09:00', close: '18:00' }] : [],
                  )
                }
              />
              <label htmlFor={`${id}-${day}`}>
                {DAY_NAMES[day]}
                <span className="hours-state">
                  {open ? ' open' : ' closed'}
                </span>
              </label>
            </div>
            {periods.map((p, i) => (
              <div key={i} className="hours-period">
                <input
                  type="time"
                  value={p.open}
                  aria-label={`${DAY_NAMES[day]} opens${periods.length > 1 ? ` (period ${i + 1})` : ''}`}
                  onChange={(e) =>
                    set(
                      day,
                      periods.map((x, j) =>
                        j === i ? { ...x, open: e.target.value } : x,
                      ),
                    )
                  }
                />
                <span aria-hidden="true">to</span>
                <input
                  type="time"
                  value={p.close}
                  aria-label={`${DAY_NAMES[day]} closes${periods.length > 1 ? ` (period ${i + 1})` : ''}`}
                  onChange={(e) =>
                    set(
                      day,
                      periods.map((x, j) =>
                        j === i ? { ...x, close: e.target.value } : x,
                      ),
                    )
                  }
                />
                {periods.length > 1 && (
                  <button
                    type="button"
                    className="btn-small"
                    aria-label={`Remove ${DAY_NAMES[day]} period ${i + 1}`}
                    onClick={() =>
                      set(
                        day,
                        periods.filter((_, j) => j !== i),
                      )
                    }
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
            {open && (
              <button
                type="button"
                className="btn-small"
                aria-label={`Add another ${DAY_NAMES[day]} period`}
                onClick={() => set(day, [...periods, { open: '', close: '' }])}
              >
                Add period
              </button>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
