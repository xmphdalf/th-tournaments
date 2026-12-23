"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { findPlayers, type SharePlayer } from "@/lib/share-view";

/**
 * "Find a player" (mocks: Share-Fixtures and M-Share-Fixtures, `q` and `who`): type a name, pick
 * it from the list, and the page shows only their matches, across every game.
 */
export function PlayerSearch({
  players,
  picked,
  onPick,
}: {
  players: SharePlayer[];
  picked: SharePlayer | undefined;
  onPick: (player: SharePlayer | null) => void;
}) {
  // What's typed; null shows the picked player's name.
  const [typed, setTyped] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const text = typed ?? picked?.name ?? "";
  const letters = typed?.trim() ?? "";
  const found = findPlayers(players, letters);
  const showing = open && letters !== "";
  const nobody =
    showing && found.length === 0 ? `No player called "${letters}". Try their first name.` : "";
  const on = Math.min(at, Math.max(found.length - 1, 0));

  // After a pick the box still has the cursor: mark the name, so typing the next one replaces it.
  const pickedKey = picked?.key;
  useEffect(() => {
    if (pickedKey && document.activeElement === input.current) input.current?.select();
  }, [pickedKey]);

  const pick = (p: SharePlayer) => {
    setTyped(null);
    setOpen(false);
    onPick(p);
    // On a phone, put the keyboard away: it would cover the matches just asked for.
    if (window.matchMedia("(pointer: coarse)").matches) input.current?.blur();
  };
  const clear = () => {
    setTyped(null);
    setOpen(false);
    if (picked) onPick(null);
  };
  const move = (to: number) => {
    setAt(to);
    // Keep the marked name in view inside the list, never moving the page.
    const box = list.current;
    const row = box?.children[to] as HTMLElement | undefined;
    if (!box || !row) return;
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop - 6;
    const over = row.offsetTop + row.offsetHeight - box.scrollTop - box.clientHeight;
    if (over > 0) box.scrollTop += over + 6;
  };
  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") return setOpen(false);
    if (!letters) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!showing) return setOpen(true);
      move(Math.min(Math.max(on + (e.key === "ArrowDown" ? 1 : -1), 0), found.length - 1));
    } else if (e.key === "Enter" && showing && found[on]) {
      e.preventDefault();
      pick(found[on]);
    }
  };

  return (
    <div className="relative md:min-w-[260px] md:flex-[0_1_340px]">
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
        className="pointer-events-none absolute top-[15px] left-3.5 text-muted"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-4-4" />
      </svg>
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-label="Find a player"
        aria-autocomplete="list"
        aria-expanded={showing && !nobody}
        aria-controls={showing && !nobody ? `${id}-list` : undefined}
        aria-activedescendant={showing && found[on] ? `${id}-${found[on].key}` : undefined}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={60}
        placeholder="Find a player"
        value={text}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "") return clear();
          setTyped(v);
          setOpen(true);
          setAt(0);
          if (list.current) list.current.scrollTop = 0;
        }}
        onKeyDown={keys}
        onFocus={(e) => {
          setOpen(true);
          e.target.select();
        }}
        onMouseDown={(e) => {
          // A picked name is one thing: another click keeps it marked instead of placing the cursor.
          if (picked && typed === null && document.activeElement === e.currentTarget) {
            e.preventDefault();
            e.currentTarget.select();
          } else setOpen(true); // also after Escape closed the list
        }}
        onBlur={() => {
          setOpen(false);
          // Letters that weren't picked don't replace the name of the player on the page.
          if (picked) setTyped(null);
        }}
        className={cn(
          "block h-12 w-full rounded-xl border bg-white pr-12 pl-[42px] text-[16px] text-ink outline-none placeholder:text-muted md:text-[15px]",
          "focus:border-brand focus:shadow-[0_0_0_3px_var(--color-brand-tint)]",
          showing ? "border-brand" : "border-border",
          picked && typed === null ? "font-semibold" : "font-normal",
        )}
      />
      {text !== "" && (
        <button
          type="button"
          aria-label="Clear search"
          // Keeps the box focused, so the next name can be typed at once.
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            clear();
            // This button goes away: from the keyboard, carry on in the box.
            if (e.detail === 0) input.current?.focus();
          }}
          className="absolute top-0.5 right-0.5 inline-flex size-11 cursor-pointer items-center justify-center rounded-[10px] text-muted-2 hover:text-ink"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      )}
      {/* Always there, so a screen reader hears it when the words arrive. */}
      <span role="status" className="sr-only">
        {nobody}
      </span>
      {showing && (
        <div className="absolute inset-x-0 top-[54px] z-10 overflow-hidden rounded-[14px] border border-border bg-white shadow-[0_12px_32px_color-mix(in_srgb,var(--color-ink)_14%,transparent)]">
          {found.length > 0 ? (
            <div
              ref={list}
              id={`${id}-list`}
              role="listbox"
              aria-label="Players"
              className="relative flex max-h-[330px] flex-col gap-0.5 overflow-y-auto p-1.5"
            >
              {found.map((p, i) => (
                <button
                  key={p.key}
                  id={`${id}-${p.key}`}
                  type="button"
                  role="option"
                  aria-selected={i === on}
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => i !== on && setAt(i)}
                  onClick={() => pick(p)}
                  className={cn(
                    "flex min-h-14 w-full flex-none cursor-pointer flex-col justify-center gap-[3px] rounded-[10px] px-2.5 py-2 text-left",
                    i === on ? "bg-surface" : "bg-white",
                  )}
                >
                  <span className="text-[15px] font-semibold">
                    <span className="text-brand">{p.name.slice(0, letters.length)}</span>
                    {p.name.slice(letters.length)}
                  </span>
                  <span className="text-[13px] leading-[1.35] text-muted">{p.games}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="m-0 px-4 py-[18px] text-[14px] text-muted">{nobody}</p>
          )}
        </div>
      )}
    </div>
  );
}
