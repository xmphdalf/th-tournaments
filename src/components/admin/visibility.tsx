"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import { setVisibilityAction } from "@/app/admin/tournaments/actions";

/** Private or Public, until the first day (23 Dec, no mock). Saves as soon as it's picked. */
export function VisibilityPicker({
  tournamentId,
  isPublic,
  noteId,
}: {
  tournamentId: string;
  isPublic: boolean;
  /** The sentence beside it that says what the choice means. */
  noteId: string;
}) {
  const [shown, setShown] = useOptimistic(isPublic);
  const [saving, start] = useTransition();
  const [error, setError] = useState("");
  const id = useId();
  return (
    <span className="flex flex-col gap-1.5 md:flex-row md:items-center md:gap-3">
      <select
        aria-label="Visibility"
        aria-describedby={error ? `${noteId} ${id}` : noteId}
        aria-busy={saving}
        value={shown ? "public" : "private"}
        onChange={(e) => {
          const next = e.target.value === "public";
          start(async () => {
            setShown(next);
            setError((await setVisibilityAction(tournamentId, next))?.error ?? "");
          });
        }}
        className="h-12 cursor-pointer rounded-xl border border-border-strong bg-white px-3 text-[16px] font-semibold text-ink md:h-11 md:rounded-[10px] md:text-sm"
      >
        <option value="private">Private</option>
        <option value="public">Public</option>
      </select>
      {error && (
        <span id={id} role="alert" className="text-sm font-semibold text-live-dark">
          {error}
        </span>
      )}
    </span>
  );
}
