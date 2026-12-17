"use client";

import { useActionState, useState } from "react";
import { cn } from "@/lib/cn";
import {
  addSomeone,
  closeSignupsNow,
  pickPartner,
  saveSignupLink,
  type AdminSignupState,
} from "./actions";

const PRIMARY =
  "flex h-14 items-center justify-center rounded-[14px] bg-brand px-6 text-[16px] font-bold text-white hover:bg-brand-dark disabled:opacity-50 md:h-[52px] md:rounded-xl md:text-[15px]";
const CONTROL =
  "h-12 min-w-0 rounded-[10px] border border-border-strong bg-white px-3 text-[15px] font-medium text-ink";
const LABEL = "flex flex-col gap-2 text-[13.5px] font-semibold text-ink";

function FormError({ state }: { state: AdminSignupState }) {
  return state?.error ? (
    <p role="alert" className="m-0 text-[14px] font-semibold text-live-dark">
      {state.error}
    </p>
  ) : null;
}

/** "Copy link" / "Copy message". */
export function CopyButton({
  text,
  label,
  primary = false,
  className,
}: {
  text: string;
  label: string;
  primary?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className={cn(
        primary
          ? "inline-flex h-[52px] items-center justify-center gap-2 rounded-xl bg-brand px-[22px] text-[15px] font-bold text-white hover:bg-brand-dark"
          : "inline-flex h-11 items-center justify-center self-start rounded-[10px] border border-border-strong bg-white px-4 text-[14px] font-semibold text-ink",
        className,
      )}
    >
      {copied ? "Copied" : label}
    </button>
  );
}

/**
 * Open the link, change its closing time, or reopen it. `asks` shows "What the sign-up asks"
 * (the first opening only).
 */
export function LinkForm({
  tournamentId,
  closesOn,
  closesAt,
  asks,
  button,
}: {
  tournamentId: string;
  closesOn: string;
  closesAt: number;
  asks: { phone: boolean; gender: boolean } | null;
  button: string;
}) {
  const [state, action, pending] = useActionState(saveSignupLink, undefined);
  const times = Array.from({ length: 48 }, (_, i) => i * 30);
  return (
    <form action={action} className="flex flex-col gap-[18px]">
      <input type="hidden" name="tournamentId" value={tournamentId} />
      <div className="grid grid-cols-2 gap-3">
        <label className={LABEL}>
          Sign-ups close
          <input type="date" name="closesOn" defaultValue={closesOn} required className={CONTROL} />
        </label>
        <label className={LABEL}>
          At
          <select name="closesAt" defaultValue={closesAt} className={CONTROL}>
            {times.map((m) => (
              <option key={m} value={m}>
                {timeWord(m)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="-mt-2 mb-0 text-[13px] leading-normal text-muted">
        After this, only admins can change who plays. You can close early or reopen.
      </p>
      {asks && (
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <input type="hidden" name="asks" value="1" />
          <legend className="mb-2 p-0 text-[14px] font-bold">What the sign-up asks</legend>
          <Always title="Name and work email" note="from their account" />
          <Always title="Games" note="" />
          <Always title="Partner for doubles" note="a colleague, who confirms" />
          <Toggle name="askPhone" title="Phone number" note="only admins see it" on={asks.phone} />
          <Toggle name="askGender" title="Gender" note="no game uses it yet" on={asks.gender} />
        </fieldset>
      )}
      <FormError state={state} />
      <button type="submit" disabled={pending} className={PRIMARY}>
        {pending ? "Saving…" : button}
      </button>
    </form>
  );
}

function Always({ title, note }: { title: string; note: string }) {
  return (
    <div className="flex min-h-11 items-center gap-3 text-[14.5px]">
      <span className="flex-1">
        <b className="font-semibold">{title}</b>
        {note && <span className="text-muted"> · {note}</span>}
      </span>
      <span className="text-[13px] text-muted">Always</span>
    </div>
  );
}

function Toggle({
  name,
  title,
  note,
  on,
}: {
  name: string;
  title: string;
  note: string;
  on: boolean;
}) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-[14.5px]">
      <span className="flex-1">
        <b className="font-semibold">{title}</b>
        <span className="text-muted"> · {note}</span>
      </span>
      <input type="checkbox" name={name} defaultChecked={on} className="size-5 accent-brand" />
    </label>
  );
}

export function timeWord(m: number): string {
  const h = Math.floor(m / 60);
  const min = m % 60;
  const suffix = h < 12 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(min).padStart(2, "0")} ${suffix}`;
}

export function CloseNow({ tournamentId }: { tournamentId: string }) {
  const [state, action, pending] = useActionState(closeSignupsNow, undefined);
  return (
    <form action={action} className="contents">
      <input type="hidden" name="tournamentId" value={tournamentId} />
      <button
        type="submit"
        disabled={pending}
        className="h-11 px-3 text-[14px] font-semibold text-brand disabled:opacity-50"
      >
        {pending ? "Closing…" : "Close sign-ups now"}
      </button>
      <FormError state={state} />
    </form>
  );
}

/** One person to pair with, in the Pick partner sheet. */
export function PairWith({
  tournamentId,
  event,
  a,
  b,
  name,
  note,
}: {
  tournamentId: string;
  event: string;
  a: string;
  b: string;
  name: string;
  note: string;
}) {
  const [state, action, pending] = useActionState(pickPartner, undefined);
  return (
    <form action={action} className="flex items-center gap-3 border-t border-divider py-2.5">
      <input type="hidden" name="tournamentId" value={tournamentId} />
      <input type="hidden" name="event" value={event} />
      <input type="hidden" name="a" value={a} />
      <input type="hidden" name="b" value={b} />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{name}</span>
        {note && <span className="block text-[13px] text-muted">{note}</span>}
        <FormError state={state} />
      </span>
      <button
        type="submit"
        disabled={pending}
        className="h-11 rounded-[10px] border border-border-strong bg-white px-4 text-[14px] font-semibold text-ink disabled:opacity-50"
      >
        {pending ? "Pairing…" : "Pair"}
      </button>
    </form>
  );
}

export function AddSomeoneForm({
  tournamentId,
  people,
  events,
}: {
  tournamentId: string;
  people: { id: string; name: string }[];
  events: { event: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(addSomeone, undefined);
  return (
    <form action={action} className="flex flex-col gap-[18px]">
      <input type="hidden" name="tournamentId" value={tournamentId} />
      <label className={LABEL}>
        Person
        <select name="personId" defaultValue="" required className={CONTROL}>
          <option value="" disabled>
            Pick someone
          </option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
        <legend className="mb-2 p-0 text-[13.5px] font-semibold">Games</legend>
        {events.map((e) => (
          <label
            key={e.event}
            className="flex min-h-11 items-center gap-3 text-[15px] font-semibold"
          >
            <input type="checkbox" name="events" value={e.event} className="size-5 accent-brand" />
            {e.name}
          </label>
        ))}
      </fieldset>
      <p className="m-0 text-[13px] leading-normal text-muted">
        Doubles start without a partner. Use Pick partner, or pair them when you set up the game.
        Someone not on the list? Add them in People first.
      </p>
      <FormError state={state} />
      <button type="submit" disabled={pending} className={PRIMARY}>
        {pending ? "Adding…" : "Add to sign-ups"}
      </button>
    </form>
  );
}
