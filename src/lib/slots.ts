import type { Booking } from './supabase';

export function buildDaySlots(
  dateStr: string,
  durationMin: number,
  taken: Pick<Booking, 'start_time' | 'end_time' | 'status'>[],
  openHour = 10,
  closeHour = 21,
  stepMin = 30
): Date[] {
  const active = taken.filter(
    (b) => b.status === 'confirmed' || b.status === 'blocked'
  );
  const now = Date.now();
  const slots: Date[] = [];

  const startOfDay = new Date(`${dateStr}T00:00:00`);
  const firstMin = openHour * 60;
  const lastStartMin = closeHour * 60 - durationMin;

  for (let m = firstMin; m <= lastStartMin; m += stepMin) {
    const start = new Date(startOfDay.getTime() + m * 60_000);
    if (start.getTime() <= now) continue;
    const endMs = start.getTime() + durationMin * 60_000;

    const overlaps = active.some((b) => {
      const bStart = new Date(b.start_time).getTime();
      const bEnd = new Date(b.end_time).getTime();
      return start.getTime() < bEnd && endMs > bStart;
    });

    if (!overlaps) slots.push(start);
  }
  return slots;
}

function toIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

export function downloadIcs(title: string, start: Date, end: Date, note: string) {
  const cleanTitle = title.replace(/[\r\n]/g, ' ');
  const cleanNote = note.replace(/[\r\n]/g, ' ');

  const body = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Quick-Book Haircut//EN',
    'BEGIN:VEVENT',
    `UID:${start.getTime()}@haircut-book`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    `DTSTART:${toIcsUtc(start)}`,
    `DTEND:${toIcsUtc(end)}`,
    `SUMMARY:${cleanTitle}`,
    `DESCRIPTION:${cleanNote}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([body], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'haircut-appointment.ics';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
