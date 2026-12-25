import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { supabase, type Booking, type Service } from './lib/supabase';
import { buildDaySlots, downloadIcs } from './lib/slots';

const RAW_TAG = (import.meta.env.VITE_CASHAPP_TAG as string | undefined) || 'YourCashtag';
const CASHAPP = RAW_TAG.trim().replace(/^\$+/, '');
const ADMIN_PIN = (import.meta.env.VITE_ADMIN_PIN as string | undefined) || '2468';

function todayIso(): string {
  const d = new Date();
  const offsetMs = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 10);
}

function formatTime(d: Date): string {
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function App() {
  const isAdmin = window.location.pathname.startsWith('/admin');
  return isAdmin ? <AdminView /> : <BookingView />;
}

function BookingView() {
  const [services, setServices] = useState<Service[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [dateStr, setDateStr] = useState(todayIso());
  const [picked, setPicked] = useState<Date | null>(null);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmed, setConfirmed] = useState<{
    service: Service;
    start: Date;
    end: Date;
  } | null>(null);

  async function loadData() {
    setLoadError('');
    const [svcRes, bkRes] = await Promise.all([
      supabase
        .from('services')
        .select('*')
        .eq('active', true)
        .order('price_usd', { ascending: true }),
      supabase
        .from('bookings')
        .select('*')
        .in('status', ['confirmed', 'blocked']),
    ]);

    if (svcRes.error || bkRes.error) {
      setLoadError(
        svcRes.error?.message || bkRes.error?.message || 'Could not load schedule.'
      );
      setLoading(false);
      return;
    }

    if (svcRes.data?.length) {
      setServices(svcRes.data);
      setServiceId((prev) => prev || svcRes.data[0].id);
    }
    if (bkRes.data) {
      setBookings(bkRes.data);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadData();
  }, []);

  const selectedService = services.find((s) => s.id === serviceId);
  const slots = useMemo(() => {
    if (!selectedService) return [];
    return buildDaySlots(dateStr, selectedService.duration_min, bookings);
  }, [dateStr, selectedService, bookings]);

  async function handleBook(e: FormEvent) {
    e.preventDefault();
    if (!selectedService || !picked) return;
    setError('');
    setSaving(true);

    const end = new Date(picked.getTime() + selectedService.duration_min * 60_000);
    const { error: insertErr } = await supabase.from('bookings').insert({
      service_id: selectedService.id,
      client_name: name.trim(),
      client_contact: contact.trim(),
      notes: notes.trim() || null,
      start_time: picked.toISOString(),
      end_time: end.toISOString(),
      status: 'confirmed',
    });

    setSaving(false);
    if (insertErr) {
      setError(
        insertErr.code === '23505'
          ? 'That slot was just grabbed. Pick another open time below.'
          : insertErr.message
      );
      setPicked(null);
      loadData();
      return;
    }

    setConfirmed({ service: selectedService, start: picked, end });
    loadData();
  }

  if (confirmed) {
    const payUrl = `https://cash.app{CASHAPP}/${confirmed.service.price_usd}`;
    return (
      <main className="mx-auto max-w-md p-6 space-y-5">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 space-y-2">
          <h1 className="text-xl font-bold text-emerald-950">You are booked</h1>
          <p className="text-sm text-emerald-900">
            {confirmed.service.name} on {confirmed.start.toLocaleDateString()} at{' '}
            {formatTime(confirmed.start)} (${confirmed.service.price_usd})
          </p>
        </div>

        <a
          href={payUrl}
          target="_blank"
          rel="noreferrer"
          className="block w-full rounded-xl bg-black py-3 text-center font-semibold text-white"
        >
          Pay or Tip on Cash App (${CASHAPP})
        </a>

        <button
          type="button"
          onClick={() =>
            downloadIcs(
              `Haircut: ${confirmed.service.name}`,
              confirmed.start,
              confirmed.end,
              `Cash App: $${CASHAPP}`
            )
          }
          className="w-full rounded-xl border border-neutral-300 py-3 font-medium"
        >
          Download .ics Calendar Invite
        </button>

        <button
          type="button"
          onClick={() => {
            setConfirmed(null);
            setPicked(null);
            setName('');
            setContact('');
            setNotes('');
          }}
          className="w-full text-sm text-neutral-600 underline"
        >
          Book another slot
        </button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-md p-6 space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">Quick-Book Haircut</h1>
        <p className="text-sm text-neutral-600">Pick a cut, grab a time, lock it in.</p>
      </header>

      {loadError && (
        <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {loadError}
        </p>
      )}

      <section className="space-y-2">
        <label className="block text-sm font-medium">1. Service</label>
        {loading ? (
          <p className="text-sm text-neutral-500">Loading services...</p>
        ) : (
          <div className="grid gap-2">
            {services.map((svc) => (
              <button
                key={svc.id}
                type="button"
                onClick={() => {
                  setServiceId(svc.id);
                  setPicked(null);
                }}
                className={`flex items-center justify-between rounded-xl border p-3 text-left ${
                  svc.id === serviceId
                    ? 'border-black bg-neutral-900 text-white'
                    : 'border-neutral-200 bg-white'
                }`}
              >
                <span>
                  <span className="block font-medium">{svc.name}</span>
                  <span className="text-xs opacity-75">{svc.duration_min} min</span>
                </span>
                <span className="font-semibold">${svc.price_usd}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="cut-date">
          2. Date &amp; open time
        </label>
        <input
          id="cut-date"
          type="date"
          min={todayIso()}
          value={dateStr}
          onChange={(e) => {
            setDateStr(e.target.value);
            setPicked(null);
          }}
          className="w-full rounded-xl border border-neutral-300 px-3 py-2"
        />
        <div className="grid grid-cols-3 gap-2 pt-1">
          {slots.length === 0 ? (
            <p className="col-span-3 text-sm text-neutral-500">
              No open slots left on this day. Try picking tomorrow above.
            </p>
          ) : (
            slots.map((slot) => {
              const active = picked?.getTime() === slot.getTime();
              return (
                <button
                  key={slot.toISOString()}
                  type="button"
                  onClick={() => setPicked(slot)}
                  className={`rounded-lg border py-2 text-sm font-medium ${
                    active ? 'border-black bg-black text-white' : 'border-neutral-200'
                  }`}
                >
                  {formatTime(slot)}
                </button>
              );
            })
          )}
        </div>
      </section>

      {picked && (
        <form onSubmit={handleBook} className="space-y-3 border-t pt-4">
          <p className="text-sm font-medium">
            3. Confirm {formatTime(picked)} on {picked.toLocaleDateString()}
          </p>
          <input
            required
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-neutral-300 px-3 py-2"
          />
          <input
            required
            placeholder="Phone or email"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            className="w-full rounded-xl border border-neutral-300 px-3 py-2"
          />
          <input
            placeholder="Cut notes (fade level, guard, etc.)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl border border-neutral-300 px-3 py-2"
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-black py-3 font-semibold text-white disabled:opacity-50"
          >
            {saving ? 'Booking...' : 'Book Slot'}
          </button>
        </form>
      )}
    </main>
  );
}

function AdminView() {
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [rows, setRows] = useState<Booking[]>([]);
  const [defaultSvcId, setDefaultSvcId] = useState('');
  const [blockAt, setBlockAt] = useState('');
  const [adminError, setAdminError] = useState('');
  const [copied, setCopied] = useState(false);

  async function refresh() {
    setAdminError('');
    const [bkRes, svcRes] = await Promise.all([
      supabase
        .from('bookings')
        .select('*')
        .in('status', ['confirmed', 'blocked'])
        .order('start_time', { ascending: true }),
      supabase.from('services').select('id').limit(1),
    ]);
    if (bkRes.error) {
      setAdminError(bkRes.error.message);
      return;
    }
    if (bkRes.data) setRows(bkRes.data);
    if (svcRes.data?.[0]) setDefaultSvcId(svcRes.data[0].id);
  }

  useEffect(() => {
    if (unlocked) refresh();
  }, [unlocked]);

  function handleUnlock(e: FormEvent) {
    e.preventDefault();
    if (pin === ADMIN_PIN) {
      setPinError('');
      setUnlocked(true);
    } else {
      setPinError('Wrong PIN. Check VITE_ADMIN_PIN in .env.local.');
    }
  }

  if (!unlocked) {
    return (
      <main className="mx-auto max-w-xs p-6 space-y-3">
        <h1 className="text-xl font-bold">Barber Admin</h1>
        <form onSubmit={handleUnlock} className="space-y-3">
          <input
            type="password"
            placeholder="Enter PIN"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            className="w-full rounded-xl border border-neutral-300 px-3 py-2"
          />
          {pinError && <p className="text-xs text-red-600">{pinError}</p>}
          <button
            type="submit"
            className="w-full rounded-xl bg-black py-2 font-semibold text-white"
          >
            Unlock
          </button>
        </form>
      </main>
    );
  }

  async function setStatus(id: string, status: 'completed' | 'canceled') {
    const { error } = await supabase
      .from('bookings')
      .update({ status })
      .eq('id', id);
    if (error) {
      setAdminError(error.message);
      return;
    }
    refresh();
  }

  async function blockHour(e: FormEvent) {
    e.preventDefault();
    if (!blockAt || !defaultSvcId) return;
    setAdminError('');
    const start = new Date(blockAt);
    const end = new Date(start.getTime() + 60 * 60_000);
    const { error } = await supabase.from('bookings').insert({
      service_id: defaultSvcId,
      client_name: 'Blocked',
      client_contact: 'admin',
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      status: 'blocked',
    });
    if (error) {
      setAdminError(
        error.code === '23505'
          ? 'That start time is already booked or blocked.'
          : error.message
      );
      return;
    }
    setBlockAt('');
    refresh();
  }

  return (
    <main className="mx-auto max-w-md p-6 space-y-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Upcoming Queue</h1>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(window.location.origin + '/');
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-medium"
          >
            {copied ? 'Copied!' : 'Copy link'}
          </button>
          <a href="/" className="text-sm text-neutral-600 underline">
            Booking page
          </a>
        </div>
      </div>

      <form onSubmit={blockHour} className="flex gap-2">
        <input
          type="datetime-local"
          required
          value={blockAt}
          onChange={(e) => setBlockAt(e.target.value)}
          className="flex-1 rounded-xl border border-neutral-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
        >
          Block 1h
        </button>
      </form>

      {adminError && (
        <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {adminError}
        </p>
      )}

      <div className="space-y-3">
        {rows.length === 0 ? (
          <p className="text-sm text-neutral-500">Queue is clear.</p>
        ) : (
          rows.map((r) => {
            const dt = new Date(r.start_time);
            return (
              <div
                key={r.id}
                className="rounded-xl border border-neutral-200 p-4 space-y-2"
              >
                <div className="flex justify-between text-sm font-semibold">
                  <span>{r.client_name}</span>
                  <span>
                    {dt.toLocaleDateString()} {formatTime(dt)}
                  </span>
                </div>
                {r.status === 'confirmed' && (
                  <p className="text-xs text-neutral-600">
                    {r.client_contact}
                    {r.notes ? ` · ${r.notes}` : ''}
                  </p>
                )}
                <div className="flex gap-2 pt-1">
                  {r.status === 'confirmed' && (
                    <button
                      type="button"
                      onClick={() => setStatus(r.id, 'completed')}
                      className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white"
                    >
                      Done
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setStatus(r.id, 'canceled')}
                    className="rounded-lg border border-neutral-300 px-3 py-1 text-xs"
                  >
                    {r.status === 'blocked' ? 'Unblock' : 'Cancel'}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </main>
  );
}
