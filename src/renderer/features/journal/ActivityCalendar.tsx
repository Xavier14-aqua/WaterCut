import { useMemo, useState } from 'react';
import { todayDateKey } from './memo-tags';

const WEEKDAY_HEADERS = ['一', '二', '三', '四', '五', '六', '日'];

function heatLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 5) return 3;
  return 4;
}

export function ActivityCalendar({
  dailyCounts,
  selectedDate,
  onSelectDate,
}: {
  dailyCounts: ReadonlyMap<string, number>;
  selectedDate: string | null;
  onSelectDate: (dateKey: string | null) => void;
}) {
  const todayKey = todayDateKey();
  const [cursor, setCursor] = useState<{ year: number; month: number }>(() => {
    const base = selectedDate ?? todayKey;
    const [y, m] = base.split('-').map(Number);
    return {
      year: y || new Date().getFullYear(),
      month: m || new Date().getMonth() + 1,
    };
  });

  const cells = useMemo(() => {
    const firstDay = new Date(cursor.year, cursor.month - 1, 1);
    const daysInMonth = new Date(cursor.year, cursor.month, 0).getDate();
    const leadingEmpty = (firstDay.getDay() + 6) % 7;
    const items: Array<
      | { kind: 'empty'; key: string }
      | {
          kind: 'day';
          key: string;
          day: number;
          count: number;
          level: 0 | 1 | 2 | 3 | 4;
          isToday: boolean;
          isSelected: boolean;
        }
    > = [];
    for (let i = 0; i < leadingEmpty; i++) {
      items.push({ kind: 'empty', key: `e-${i}` });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = `${cursor.year}-${String(cursor.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const count = dailyCounts.get(dateKey) ?? 0;
      items.push({
        kind: 'day',
        key: dateKey,
        day,
        count,
        level: heatLevel(count),
        isToday: dateKey === todayKey,
        isSelected: dateKey === selectedDate,
      });
    }
    return items;
  }, [cursor.month, cursor.year, dailyCounts, selectedDate, todayKey]);

  function stepMonth(delta: -1 | 1) {
    setCursor((prev) => {
      const next = new Date(prev.year, prev.month - 1 + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() + 1 };
    });
  }

  function jumpToday() {
    const [y, m] = todayKey.split('-').map(Number);
    setCursor({ year: y, month: m });
    onSelectDate(selectedDate === todayKey ? null : todayKey);
  }

  return (
    <section className="journal-calendar" aria-label="灵感日历热力图">
      <div className="journal-calendar-header">
        <strong>
          {cursor.year}年 {cursor.month}月
        </strong>
        <div className="journal-calendar-nav">
          <button
            type="button"
            className="quiet"
            aria-label="上个月"
            onClick={() => stepMonth(-1)}
          >
            ‹
          </button>
          <button
            type="button"
            className="quiet"
            onClick={jumpToday}
            title="定位到今天"
          >
            今
          </button>
          <button
            type="button"
            className="quiet"
            aria-label="下个月"
            onClick={() => stepMonth(1)}
          >
            ›
          </button>
        </div>
      </div>
      <div className="journal-calendar-weekdays" aria-hidden="true">
        {WEEKDAY_HEADERS.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div className="journal-calendar-grid">
        {cells.map((cell) =>
          cell.kind === 'empty' ? (
            <span key={cell.key} className="calendar-cell empty" />
          ) : (
            <button
              key={cell.key}
              type="button"
              className={`calendar-cell level-${cell.level} ${cell.isToday ? 'today' : ''} ${cell.isSelected ? 'selected' : ''}`}
              aria-pressed={cell.isSelected}
              title={`${cell.key}：${cell.count} 条记录`}
              onClick={() => onSelectDate(cell.isSelected ? null : cell.key)}
            >
              <span>{cell.day}</span>
            </button>
          ),
        )}
      </div>
    </section>
  );
}
