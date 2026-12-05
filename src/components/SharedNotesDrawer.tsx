/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ArrowUp, Music, Trash2, Feather } from 'lucide-react';
import type { UserIdentity, TrackMetadata } from '../lib/session-state.js';
import {
  SharedNote,
  MAX_NOTE_WORDS,
  MAX_NOTE_CHARS,
  countWords,
  formatNoteTime,
} from '../lib/shared-notes.js';
import { LiquidGlassSheet } from './ui/LiquidGlassSheet.js';
import { LiquidGlassPage } from './ui/LiquidGlassPage.js';

interface SharedNotesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  notes: SharedNote[];
  myIdentity: UserIdentity;
  listenerNames: { SAKSHAM: string; HER: string };
  currentTrack: TrackMetadata;
  onSendNote: (text: string, dedicateToCurrentTrack: boolean) => void;
  onDeleteNote: (id: string) => void;
  onClearNotes: () => void;
  variant?: 'page' | 'sheet' | 'panel';
}

/**
 * Ephemeral session Shared Notes page / surface:
 * - Renders as a full dedicated Apple Liquid Glass page when variant="page"
 * - Crisp specular inner glass bubbles & floating composer capsule
 * - Zero changes to note persistence or sync logic
 */
export const SharedNotesDrawer: React.FC<SharedNotesDrawerProps> = ({
  isOpen,
  onClose,
  notes,
  myIdentity,
  listenerNames,
  currentTrack,
  onSendNote,
  onDeleteNote,
  onClearNotes,
  variant = 'page',
}) => {
  const [draft, setDraft] = useState<string>('');
  const [dedicateToSong, setDedicateToSong] = useState<boolean>(false);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const partnerIdentity: UserIdentity = myIdentity === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
  const partnerName = listenerNames[partnerIdentity] || (partnerIdentity === 'HER' ? 'Her' : 'Him');

  const wordCount = useMemo(() => countWords(draft), [draft]);
  const charCount = draft.trim().length;
  const isOverWordLimit = wordCount > MAX_NOTE_WORDS;
  const isOverCharLimit = charCount > MAX_NOTE_CHARS;
  const isNearLimit = !isOverWordLimit && wordCount >= Math.floor(MAX_NOTE_WORDS * 0.85);
  const canSend = wordCount > 0 && !isOverWordLimit && !isOverCharLimit;

  useEffect(() => {
    if (!isOpen) return;
    setNowTick(Date.now());
    const timer = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const frame = requestAnimationFrame(() => {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    });
    return () => cancelAnimationFrame(frame);
  }, [isOpen, notes.length]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 108)}px`;
  }, [draft, isOpen]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canSend) return;
    onSendNote(draft, dedicateToSong);
    setDraft('');
    setDedicateToSong(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const [confirmClear, setConfirmClear] = useState<boolean>(false);

  const subtitle =
    notes.length === 0
      ? 'This session only'
      : `This session only · ${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`;

  const headerActions =
    notes.length > 0 ? (
      confirmClear ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setConfirmClear(false)}
            className="liquid-glass-inner glass-press min-h-[38px] px-3 rounded-full text-[12px] font-medium text-white/70 hover:text-white cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirmClear(false);
              onClearNotes();
            }}
            className="glass-press min-h-[38px] px-3.5 rounded-full bg-rose-500/30 text-[12px] font-medium text-rose-100 cursor-pointer whitespace-nowrap"
          >
            Clear all
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmClear(true)}
          className="liquid-glass-inner glass-press min-h-[38px] px-3.5 rounded-full text-[12px] font-medium text-white/70 hover:text-white/95 transition-colors cursor-pointer whitespace-nowrap"
        >
          Clear
        </button>
      )
    ) : null;

  const footer = (
    <form onSubmit={handleSubmit} className="space-y-3">
      {/* Song Dedication Toggle & Word Counter */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          aria-pressed={dedicateToSong}
          onClick={() => setDedicateToSong((prev) => !prev)}
          className="liquid-glass-inner glass-press min-h-[38px] max-w-full px-3.5 py-1.5 rounded-full text-[12px] font-medium flex items-center gap-2 transition-colors cursor-pointer"
          style={{
            background: dedicateToSong
              ? 'linear-gradient(145deg, color-mix(in srgb, var(--accent-soft) 90%, rgba(255,255,255,0.14)) 0%, color-mix(in srgb, var(--accent-soft) 45%, rgba(255,255,255,0.04)) 100%)'
              : undefined,
            color: dedicateToSong ? 'var(--text-primary)' : 'var(--text-secondary)',
          }}
        >
          <Music
            className="w-3.5 h-3.5 stroke-[1.75] shrink-0"
            style={{ color: dedicateToSong ? 'var(--accent)' : undefined }}
          />
          <span className="truncate">
            {dedicateToSong
              ? `Dedicated to ${currentTrack.title}`
              : `Dedicate to ${currentTrack.title}`}
          </span>
        </button>

        <span
          className="text-[11px] font-medium tabular-nums whitespace-nowrap shrink-0"
          style={{
            color:
              isOverWordLimit || isOverCharLimit
                ? '#f48996'
                : isNearLimit
                ? 'var(--accent)'
                : 'var(--text-muted)',
          }}
        >
          {wordCount}/{MAX_NOTE_WORDS}
        </span>
      </div>

      {/* Liquid Glass Message Composer */}
      <div className="flex items-end gap-2.5">
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          placeholder={`Write something for ${partnerName}...`}
          aria-label="Write a shared session note"
          className="liquid-glass-inner thin-scroll flex-1 min-h-[44px] max-h-[108px] resize-none rounded-[22px] px-4 py-2.5 text-[14px] text-white/94 placeholder:text-white/40 leading-[1.45] transition-colors"
        />
        <button
          type="submit"
          disabled={!canSend}
          aria-label="Send note"
          className={`w-11 h-11 min-w-[44px] min-h-[44px] shrink-0 rounded-full flex items-center justify-center transition-[transform,opacity] duration-150 ${
            canSend ? 'glass-press cursor-pointer' : 'opacity-30 cursor-not-allowed'
          }`}
          style={{
            background: canSend
              ? 'linear-gradient(145deg, color-mix(in srgb, var(--accent) 95%, #ffffff) 0%, var(--accent) 100%)'
              : 'rgba(255, 255, 255, 0.08)',
            color: canSend ? 'var(--accent-ink)' : 'rgba(255, 255, 255, 0.6)',
            boxShadow: canSend
              ? '0 6px 18px -4px var(--glow), inset 0 1px 0 rgba(255, 255, 255, 0.45)'
              : 'inset 0 1px 0 rgba(255, 255, 255, 0.16)',
          }}
        >
          <ArrowUp className="w-[18px] h-[18px] stroke-[2]" />
        </button>
      </div>

      {(isOverWordLimit || isOverCharLimit) && (
        <p role="alert" className="text-[12px] text-rose-300/90 px-1">
          {isOverWordLimit
            ? `Limit is ${MAX_NOTE_WORDS} words.`
            : `Limit is ${MAX_NOTE_CHARS} characters.`}
        </p>
      )}
    </form>
  );

  const body =
    notes.length === 0 ? (
      <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center gap-3.5 px-4">
        <div className="liquid-glass-inner w-12 h-12 rounded-full flex items-center justify-center text-white/55">
          <Feather className="w-5 h-5 stroke-[1.5]" aria-hidden="true" />
        </div>
        <p className="text-[14px] font-medium text-white/68 max-w-[28ch]">
          Leave a quiet note for {partnerName} while this plays.
        </p>
      </div>
    ) : (
      <div className="space-y-5 py-2">
        {notes.map((note) => {
          const isMine = note.author === myIdentity;
          const authorLabel = isMine
            ? 'You'
            : listenerNames[note.author] || (note.author === 'HER' ? 'Her' : 'Him');

          return (
            <article
              key={note.id}
              className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`flex items-center gap-2 text-[11px] text-white/48 mb-1.5 px-1 ${
                  isMine ? 'flex-row-reverse' : 'flex-row'
                }`}
              >
                <span className="text-white/68">{authorLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatNoteTime(note.createdAt, nowTick)}</span>
                {isMine && (
                  <button
                    type="button"
                    onClick={() => onDeleteNote(note.id)}
                    aria-label="Delete note"
                    className="w-7 h-7 -my-1.5 rounded-full flex items-center justify-center text-white/40 hover:text-white/88 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 stroke-[1.75]" />
                  </button>
                )}
              </div>

              <div
                className={`liquid-glass-inner max-w-[88%] sm:max-w-[78%] rounded-[22px] px-4 py-3 text-[14px] leading-[1.55] break-words whitespace-pre-wrap ${
                  isMine ? 'rounded-br-[7px]' : 'rounded-bl-[7px]'
                }`}
                style={{
                  background: isMine
                    ? 'linear-gradient(145deg, color-mix(in srgb, var(--accent-soft) 72%, rgba(255, 255, 255, 0.14)) 0%, color-mix(in srgb, var(--accent-soft) 36%, rgba(255, 255, 255, 0.05)) 100%)'
                    : undefined,
                  color: 'var(--text-primary)',
                }}
              >
                {note.dedicatedTrack && (
                  <div
                    className="flex items-center gap-1.5 text-[11px] font-medium mb-1.5"
                    style={{ color: 'var(--accent)' }}
                  >
                    <Music className="w-3 h-3 stroke-[1.75] shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {note.dedicatedTrack.title} · {note.dedicatedTrack.artist}
                    </span>
                  </div>
                )}
                <p className="text-left">{note.text}</p>
              </div>
            </article>
          );
        })}
        <div ref={listEndRef} />
      </div>
    );

  if (variant === 'page') {
    if (!isOpen) return null;
    return (
      <LiquidGlassPage
        title="Shared Notes"
        subtitle={subtitle}
        headerActions={headerActions}
        footer={footer}
      >
        {body}
      </LiquidGlassPage>
    );
  }

  return (
    <LiquidGlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Shared Notes"
      subtitle={subtitle}
      variant={variant}
      headerActions={headerActions}
      footer={footer}
    >
      {body}
    </LiquidGlassSheet>
  );
};
