"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cn } from "@/lib/cn";
import { formatDate, initials } from "@/lib/format";
import type { EventKey } from "@/lib/import/registrations";
import type { getSignupForm, PartnerOption, SignupRow } from "@/lib/signup/queries";
import { firstName } from "@/lib/signup/rules";
import { cancelPartnerRequest, submitSignup } from "../actions";
import { useBrand } from "@/components/brand";

type Form = Awaited<ReturnType<typeof getSignupForm>>;
type Pick = { personId: string; name: string } | { email: string; name: string };

const INPUT =
  "h-12 min-w-0 rounded-[10px] border border-border-strong bg-white px-3 text-[15px] font-medium text-ink placeholder:text-placeholder md:px-3.5";
const LABEL = "flex flex-col gap-1.5 text-[13px] font-semibold md:gap-2 md:text-[13.5px]";

/** The one sign-up page (Signup-Form / M-Signup-Form mocks). */
export function SignupForm({
  tournament: t,
  form,
}: {
  tournament: {
    code: string;
    name: string;
    dates: string;
    sports: string;
    closes: string;
    askPhone: boolean;
    askGender: boolean;
    cricketSoon: boolean;
    startsOn: string;
    endsOn: string;
    daysOff: string[];
    /** Today in the app time zone, YYYY-MM-DD. */
    today: string;
  };
  form: Form;
}) {
  const router = useRouter();
  const [name, setName] = useState(form.me.name);
  const [phone, setPhone] = useState(form.me.phone ?? "");
  const [gender, setGender] = useState(form.me.gender ?? "");
  const [ticked, setTicked] = useState<EventKey[]>(form.ticked);
  const [partners, setPartners] = useState<Partial<Record<EventKey, Pick | null>>>(() =>
    Object.fromEntries(
      form.rows
        .filter((r) => r.doubles)
        .map((r) => [
          r.event,
          r.partner
            ? r.partner.id
              ? { personId: r.partner.id, name: r.partner.name }
              : { email: r.partner.email, name: r.partner.name }
            : null,
        ]),
    ),
  );
  const [picking, setPicking] = useState<EventKey | null>(null);
  const [away, setAway] = useState<string[]>(form.awayDays);
  const [note, setNote] = useState(form.note);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [cancelling, startCancel] = useTransition();

  // Days already gone (late sign-ups on a running tournament) aren't offered.
  const days = daysBetween(t.startsOn, t.endsOn).filter(
    (d) => !t.daysOff.includes(d) && (d >= t.today || away.includes(d)),
  );
  const rowOf = (e: EventKey) => form.rows.find((r) => r.event === e)!;

  /** Is this pick the partner the row already has (paired, or asked and waiting)? */
  const same = (r: SignupRow, p: Pick | null | undefined) =>
    !!p &&
    !!r.partner &&
    r.status.kind !== "LOOKING" &&
    ("personId" in p ? p.personId === r.partner.id : p.email === r.partner.email);
  const askedMe = (p: Pick, e: EventKey) =>
    "personId" in p && form.incoming.some((i) => i.event === e && i.from.id === p.personId);

  // Who we'll ask: new picks on ticked doubles games, not already paired or asking you.
  const asks = ticked
    .map((e) => ({ e, p: partners[e], r: rowOf(e) }))
    .filter(({ p, r }) => r.doubles && !r.locked && p && !same(r, p))
    .filter(({ e, p }) => !askedMe(p!, e));

  function toggle(e: EventKey) {
    setTicked((list) => (list.includes(e) ? list.filter((x) => x !== e) : [...list, e]));
    const r = rowOf(e);
    if (r.doubles && !ticked.includes(e) && !partners[e]) setPicking(e);
    if (ticked.includes(e) && picking === e) setPicking(null);
  }

  function submit() {
    if (!ticked.length) {
      setError("Tick at least one game.");
      return;
    }
    setError(null);
    startSaving(async () => {
      const res = await submitSignup({
        code: t.code,
        name,
        phone: t.askPhone ? phone : null,
        gender: t.askGender ? gender : null,
        games: form.rows
          .filter((r) => ticked.includes(r.event))
          .map((r) => {
            const p = r.doubles ? partners[r.event] : null;
            return {
              event: r.event,
              partner: p ? ("personId" in p ? { personId: p.personId } : { email: p.email }) : null,
            };
          }),
        awayDays: away,
        note: note || null,
      });
      if (res.ok) router.push(`/join/${t.code}/done`);
      else setError(res.error);
    });
  }

  function cancelAsk(requestId: string, e: EventKey) {
    setError(null);
    startCancel(async () => {
      const res = await cancelPartnerRequest(requestId);
      if (!res.ok) setError(res.error);
      else {
        setPartners((p) => ({ ...p, [e]: null }));
        router.refresh();
      }
    });
  }

  const count = ticked.length;
  const foot = !count
    ? "Tick at least one game. You can change this until sign-ups close."
    : asks.length
      ? `We’ll ask ${askList(asks.map(({ e, p }) => ({ e, name: p!.name })))} to confirm. You can change this until sign-ups close.`
      : "You can change this until sign-ups close.";
  const button = form.signedUp
    ? saving
      ? "Saving…"
      : "Save changes"
    : saving
      ? "Signing you up…"
      : count
        ? `Sign up · ${count} ${count === 1 ? "game" : "games"}`
        : "Sign up";

  return (
    <>
      <section
        aria-label="Tournament"
        className="flex flex-col gap-2 rounded-[18px] bg-brand-tint p-[18px] md:gap-2.5 md:p-6"
      >
        <span className="text-[12.5px] font-semibold text-muted-2 md:text-[13px]">
          Sign up to play
        </span>
        <h1 className="m-0 text-[24px] leading-[1.2] font-bold tracking-[-0.02em] md:text-[30px]">
          {t.name}
        </h1>
        <span className="text-[13.5px] text-muted-2 md:text-[15px]">
          {t.dates}
          <span className="hidden md:inline"> · {t.sports}</span>
        </span>
        <span className="inline-flex h-[26px] items-center gap-1.5 self-start rounded-full bg-white px-2.5 text-[12px] font-bold text-done md:h-7 md:px-3 md:text-[13px]">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-ok-dot" />
          Open until {t.closes}
        </span>
      </section>

      {form.incoming.map((i) => (
        <Link
          key={i.id}
          href={`/join/request/${i.id}`}
          className="-mt-2.5 flex items-center gap-3 rounded-[14px] border border-select-border bg-select-bg px-4 py-3 text-ink no-underline hover:text-ink"
        >
          <span className="flex-1 text-[14px] leading-normal">
            <b className="font-semibold">{i.from.name}</b> asked you to play {i.eventName}
          </span>
          <span className="inline-flex h-11 items-center text-[14px] font-semibold text-brand">
            Answer
          </span>
        </Link>
      ))}

      {!form.signedUp && form.lastTournament && (
        <p className="-mt-2.5 mb-0 rounded-xl bg-surface px-3.5 py-3 text-[13.5px] leading-[1.55] text-muted-2 md:-mt-3 md:px-4 md:text-[14px]">
          Welcome back, {firstName(form.me.name)}. We filled this in from your profile and what you
          played in <b className="font-semibold text-ink">{form.lastTournament}</b>. Change anything
          you like.
        </p>
      )}

      <section aria-labelledby="you" className="flex flex-col gap-3 md:gap-3.5">
        <h2 id="you" className="m-0 text-[16px] font-bold md:text-[18px]">
          Your details
        </h2>
        <div className="flex flex-col gap-3 md:grid md:grid-cols-2">
          <label className={LABEL}>
            Name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              className={INPUT}
            />
          </label>
          <label className={LABEL}>
            Work email
            <input
              value={form.me.email}
              disabled
              className={cn(INPUT, "border-border bg-surface text-muted-2")}
            />
          </label>
          {t.askPhone && (
            <label className={LABEL}>
              Phone
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="For match-day calls"
                autoComplete="tel"
                className={INPUT}
              />
            </label>
          )}
          {t.askGender && (
            <label className={LABEL}>
              Gender
              <input value={gender} onChange={(e) => setGender(e.target.value)} className={INPUT} />
            </label>
          )}
          <p className="m-0 text-[12.5px] leading-normal text-muted md:self-end md:pb-3.5 md:text-[13px]">
            Email comes from your account.{t.askPhone ? " Only organisers see your phone." : ""}
          </p>
        </div>
      </section>

      <section aria-labelledby="games" className="flex flex-col gap-2 md:gap-3.5">
        <div className="mb-1 md:mb-0">
          <h2 id="games" className="m-0 text-[16px] font-bold md:text-[18px]">
            Which games?
          </h2>
          <p className="mt-1.5 mb-0 text-[13px] leading-normal text-muted md:text-[14px]">
            <span className="hidden md:inline">Tick what you’d like to play. </span>For doubles,
            pick a partner, who confirms with one tap.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          {form.rows.map((r) => {
            const on = ticked.includes(r.event);
            const p = partners[r.event];
            return (
              <div
                key={r.event}
                className={cn(
                  "rounded-xl border",
                  on ? "border-select-border bg-select-bg" : "border-border bg-white",
                )}
              >
                <label className="flex min-h-12 items-center gap-3 px-3.5 py-2 text-[15px] font-semibold md:min-h-[52px] md:px-4">
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={r.locked}
                    onChange={() => toggle(r.event)}
                    className="size-5 flex-none accent-brand"
                  />
                  <span className="flex-1">{r.name}</span>
                  <span className="text-right text-[12px] font-medium text-muted md:text-[13px]">
                    {r.locked ? (
                      "Already set up"
                    ) : r.playedLastTime && !form.signedUp ? (
                      <>
                        <span className="md:hidden">Last time</span>
                        <span className="hidden md:inline">Played last time</span>
                      </>
                    ) : null}
                  </span>
                </label>
                {on && r.locked && (
                  <p className="mx-3 mt-0 mb-3 text-[13px] text-muted md:mx-4 md:ml-12">
                    Already set up. Ask an organiser to change it.
                  </p>
                )}
                {on && r.doubles && !r.locked && picking !== r.event && p && (
                  <PartnerCard
                    pick={p}
                    note={partnerNote(r, p, same(r, p), askedMe(p, r.event))}
                    onChange={() => setPicking(r.event)}
                    cancel={
                      r.status.kind === "WAITING" && same(r, p)
                        ? {
                            busy: cancelling,
                            run: () =>
                              cancelAsk((r.status as { requestId: string }).requestId, r.event),
                          }
                        : null
                    }
                  />
                )}
                {on && r.doubles && !r.locked && (picking === r.event || !p) && (
                  <PartnerPicker
                    event={r.event}
                    options={form.options}
                    current={p ?? null}
                    onPick={(pick) => {
                      setPartners((x) => ({ ...x, [r.event]: pick }));
                      setPicking(null);
                    }}
                    onClose={p ? () => setPicking(null) : undefined}
                  />
                )}
              </div>
            );
          })}
          {t.cricketSoon && (
            <div className="flex min-h-12 items-center gap-3 rounded-xl border border-border bg-surface px-3.5 text-[15px] font-semibold text-muted md:min-h-[52px] md:px-4">
              <input
                type="checkbox"
                disabled
                className="size-5 flex-none"
                aria-label="Box cricket"
              />
              <span className="flex-1">Box cricket</span>
              <span className="text-[12px] font-medium md:text-[13px]">
                <span className="md:hidden">Soon</span>
                <span className="hidden md:inline">Coming soon</span>
              </span>
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="more" className="flex flex-col gap-2.5">
        <h2 id="more" className="m-0 text-[16px] font-bold md:text-[18px]">
          Anything else?{" "}
          <span className="text-[13px] font-medium text-muted md:text-[14px]">Optional</span>
        </h2>
        <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0 md:gap-2">
          <legend className="mb-1.5 p-0 text-[13px] font-semibold md:mb-2 md:text-[13.5px]">
            Days you’re away
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {days.map((d) => {
              const off = away.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={off}
                  onClick={() =>
                    setAway((a) => (off ? a.filter((x) => x !== d) : [...a, d].sort()))
                  }
                  className={cn(
                    "h-11 rounded-[10px] border px-3 text-[13.5px] font-semibold",
                    off
                      ? "border-2 border-brand bg-select-bg text-ink"
                      : "border-border-strong bg-white text-ink",
                  )}
                >
                  {formatDate(new Date(`${d}T06:30:00Z`))}
                </button>
              );
            })}
          </div>
        </fieldset>
        <label className={LABEL}>
          Note for the organisers
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Anything we should know"
            maxLength={1000}
            className="resize-y rounded-[10px] border border-border-strong bg-white p-3 text-[15px] font-medium text-ink placeholder:text-placeholder md:px-3.5"
          />
        </label>
      </section>

      <div className="flex flex-col gap-2.5 md:flex-row md:flex-wrap md:items-center md:gap-3 md:border-t md:border-border md:pt-5">
        <span
          role={error ? "alert" : undefined}
          className={cn(
            "order-2 text-center text-[12.5px] leading-normal md:order-none md:min-w-[260px] md:flex-1 md:text-left md:text-[14px]",
            error ? "text-[14px] text-live-dark" : "text-muted",
          )}
        >
          {error ?? foot}
        </span>
        <button
          type="button"
          onClick={submit}
          disabled={saving}
          className="flex h-14 items-center justify-center rounded-[14px] bg-brand px-6 text-[16px] font-bold text-white hover:bg-brand-dark disabled:opacity-50 md:inline-flex md:h-[52px] md:rounded-xl md:text-[15px]"
        >
          {button}
        </button>
      </div>
    </>
  );
}

function partnerNote(r: SignupRow, p: Pick, isSame: boolean, theyAsked: boolean): string {
  const first = firstName(p.name);
  if (isSame && r.status.kind === "PAIRED") return "Confirmed. You’re a pair.";
  if (isSame && r.status.kind === "WAITING") return `Waiting for ${first} to confirm.`;
  if (theyAsked) return `${first} asked you too, so you’ll be a pair.`;
  if (r.suggested && r.partner && "personId" in p && p.personId === r.partner.id)
    return `Your partner last time. We’ll ask ${first} to confirm.`;
  return `We’ll ask ${first} to confirm.`;
}

function PartnerCard({
  pick,
  note,
  onChange,
  cancel,
}: {
  pick: Pick;
  note: string;
  onChange: () => void;
  cancel: { busy: boolean; run: () => void } | null;
}) {
  return (
    <div className="mx-3 mb-3 flex items-center gap-2.5 rounded-xl border border-border bg-white px-2.5 py-2 md:mx-4 md:mb-3.5 md:ml-12 md:gap-3 md:px-3 md:py-2.5">
      <span className="flex size-8 flex-none items-center justify-center rounded-full bg-ink text-[11.5px] font-bold text-white md:size-9 md:text-[12px]">
        {initials(
          pick.name.includes("@") ? pick.name.split("@")[0]!.replace(/[._]/g, " ") : pick.name,
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-semibold md:text-[14.5px]">
          <span className="hidden md:inline">Partner: </span>
          {pick.name}
        </span>
        <span className="mt-px block text-[12.5px] text-muted md:mt-0.5 md:text-[13px]">
          {note}
        </span>
      </span>
      {cancel && (
        <button
          type="button"
          onClick={cancel.run}
          disabled={cancel.busy}
          className="h-11 px-1.5 text-[13.5px] font-semibold whitespace-nowrap text-muted underline disabled:opacity-50 md:px-2.5 md:text-[14px]"
        >
          Cancel request
        </button>
      )}
      <button
        type="button"
        onClick={onChange}
        className="h-11 px-1.5 text-[13.5px] font-semibold text-brand md:px-2.5 md:text-[14px]"
      >
        Change
      </button>
    </div>
  );
}

function PartnerPicker({
  event,
  options,
  current,
  onPick,
  onClose,
}: {
  event: EventKey;
  options: PartnerOption[];
  current: Pick | null;
  onPick: (p: Pick | null) => void;
  onClose?: () => void;
}) {
  const { domain } = useBrand();
  const [q, setQ] = useState("");
  const [byEmail, setByEmail] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const query = q.trim().toLowerCase();
  const matches = query
    ? options
        .filter(
          (o) =>
            o.name
              .toLowerCase()
              .split(/\s+/)
              .some((w) => w.startsWith(query)) ||
            o.name.toLowerCase().startsWith(query) ||
            o.email.startsWith(query),
        )
        .slice(0, 6)
    : // Before typing: people looking for a partner in this game come first.
      options.filter((o) => o.notes[event] && !o.notes[event]!.taken).slice(0, 4);
  const listId = `partners-${event}`;

  if (byEmail)
    return (
      <div className="mx-3 mb-3 flex flex-col gap-1.5 md:mx-4 md:mb-3.5 md:ml-12">
        <label className={LABEL}>
          Partner’s work email
          <input
            type="email"
            value={q}
            autoFocus
            onChange={(e) => setQ(e.target.value)}
            placeholder={`name@${domain || "example.com"}`}
            className={cn(INPUT, "border-2 border-brand")}
          />
        </label>
        {emailError && (
          <p role="alert" className="m-0 text-[13px] text-live-dark">
            {emailError}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              const email = q.trim().toLowerCase();
              if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
                setEmailError("Write their work email.");
                return;
              }
              const known = options.find((o) => o.email === email);
              onPick(known ? { personId: known.id, name: known.name } : { email, name: email });
            }}
            className="h-11 rounded-[10px] bg-brand px-4 text-[14px] font-bold text-white"
          >
            Invite
          </button>
          <button
            type="button"
            onClick={() => setByEmail(false)}
            className="h-11 px-2 text-[14px] font-semibold text-brand"
          >
            Back to the list
          </button>
        </div>
      </div>
    );

  return (
    <div className="mx-3 mb-3 flex flex-col gap-1.5 md:mx-4 md:mb-3.5 md:ml-12">
      <label className={LABEL}>
        <span className="sr-only md:not-sr-only">Partner</span>
        <input
          type="text"
          role="combobox"
          aria-expanded={matches.length > 0}
          aria-controls={listId}
          aria-label="Partner"
          autoFocus={!!onClose}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Type a name"
          className={cn(INPUT, "border-2 border-brand")}
        />
      </label>
      <div
        id={listId}
        role="listbox"
        aria-label="Colleagues"
        className="overflow-hidden rounded-xl border border-border bg-white md:shadow-[0_4px_16px_rgba(31,34,51,0.08)]"
      >
        {matches.map((o, i) => {
          const n = o.notes[event];
          const taken = !!n?.taken;
          return (
            <button
              key={o.id}
              type="button"
              role="option"
              aria-selected={!!current && "personId" in current && current.personId === o.id}
              aria-disabled={taken}
              disabled={taken}
              onClick={() => onPick({ personId: o.id, name: o.name })}
              className={cn(
                "flex min-h-[52px] w-full items-center gap-2.5 px-3 py-1 text-left md:gap-3 md:px-3.5",
                i > 0 && "border-t border-divider",
                taken ? "text-muted" : "text-ink",
              )}
            >
              <span
                className={cn(
                  "flex size-[30px] flex-none items-center justify-center rounded-full text-[11px] font-bold text-white md:size-8 md:text-[11.5px]",
                  taken ? "bg-placeholder" : "bg-muted-2",
                )}
              >
                {initials(o.name)}
              </span>
              <span className="min-w-0 flex-1 md:flex md:items-center md:gap-3">
                <span className="block truncate text-[14.5px] font-semibold md:flex-1">
                  {o.name}
                </span>
                {n && (
                  <span
                    className={cn(
                      "block text-[12.5px] md:text-[13px]",
                      taken ? "text-muted" : "text-done",
                    )}
                  >
                    {n.text}
                  </span>
                )}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            setByEmail(true);
            if (!q.includes("@")) setQ("");
          }}
          className={cn(
            "flex h-12 w-full items-center bg-surface px-3 text-left text-[13.5px] font-semibold text-brand md:px-3.5 md:text-[14px]",
            matches.length > 0 && "border-t border-divider",
          )}
        >
          <span className="md:hidden">Not on the list? Invite by email</span>
          <span className="hidden md:inline">Not on the list? Invite by work email</span>
        </button>
      </div>
      <div className="flex gap-3">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-1 text-[13.5px] font-semibold text-brand"
          >
            Keep {firstName(current!.name)}
          </button>
        )}
        {current && (
          <button
            type="button"
            onClick={() => onPick(null)}
            className="h-11 px-1 text-[13.5px] font-semibold text-muted"
          >
            No partner yet
          </button>
        )}
      </div>
      {!current && (
        <p className="m-0 text-[12.5px] leading-normal text-muted md:text-[13px]">
          No partner yet? Leave it, and an organiser pairs you after sign-ups close.
        </p>
      )}
    </div>
  );
}

function askList(asks: { e: EventKey; name: string }[]): string {
  const words = asks.map((a, i) =>
    i === 0
      ? firstName(a.name)
      : `your ${a.e.startsWith("TT") ? "Table Tennis" : a.e.startsWith("CARROM") ? "Carrom" : "Pickleball"} partner`,
  );
  return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0]!;
}

function daysBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (
    let d = Date.parse(`${start}T00:00:00Z`);
    d <= Date.parse(`${end}T00:00:00Z`);
    d += 86_400_000
  )
    out.push(new Date(d).toISOString().slice(0, 10));
  return out;
}
