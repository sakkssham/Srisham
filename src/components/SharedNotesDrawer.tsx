/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
import { RollingNumber } from './ui/MotionPrimitives.js';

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
      ? 'Shared in this room'
      : `${notes.length} ${notes.length === 1 ? 'note' : 'notes'} in this room`;

  const headerActions =
    notes.length > 0 ? (
      confirmClear ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setConfirmClear(false)}
            className="surface-flat glass-press min-h-[44px] cursor-pointer whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium text-white/75 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirmClear(false);
              onClearNotes();
            }}
            className="glass-press min-h-[44px] cursor-pointer whitespace-nowrap rounded-full bg-rose-500/80 px-3.5 text-[13px] font-medium text-white"
          >
            Clear all
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmClear(true)}
          className="surface-flat glass-press min-h-[44px] cursor-pointer whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium text-white/70 hover:text-white"
        >
          Clear
        </button>
      )
    ) : null;

  const footer = (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          aria-pressed={dedicateToSong}
          onClick={() => setDedicateToSong((prev) => !prev)}
          className="surface-flat glass-press flex min-h-[44px] max-w-full cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors"
          style={{
            backgroundColor: dedicateToSong ? 'var(--accent-soft)' : undefined,
            borderColor: dedicateToSong ? 'var(--accent-border)' : undefined,
            color: dedicateToSong ? 'var(--text-primary)' : 'var(--text-secondary)',
          }}
        >
          <Music
            className="h-4 w-4 shrink-0"
            strokeWidth={1.6}
            style={{ color: dedicateToSong ? 'var(--accent)' : undefined }}
          />
          <span className="truncate">
            {dedicateToSong
              ? `Dedicated to ${currentTrack.title}`
              : `Dedicate to ${currentTrack.title}`}
          </span>
        </button>

        <span
          className="shrink-0 whitespace-nowrap text-[13px] font-medium tabular-nums"
          style={{
            color:
              isOverWordLimit || isOverCharLimit
                ? '#f48996'
                : isNearLimit
                ? 'var(--accent)'
                : 'var(--text-muted)',
          }}
        >
          <RollingNumber value={wordCount} />/{MAX_NOTE_WORDS}
        </span>
      </div>

      <div className="flex items-end gap-2.5">
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          placeholder={`Write something for ${partnerName}…`}
          aria-label="Write a shared session note"
          className="scrollbar-subtle min-h-[44px] max-h-[108px] flex-1 resize-none rounded-[20px] border border-white/10 bg-[#111114] px-4 py-2.5 text-base leading-[1.45] text-white placeholder:text-white/38 focus:border-white/25"
        />
        <motion.button
          type="submit"
          whileTap={canSend ? { scale: 0.9 } : undefined}
          disabled={!canSend}
          aria-label="Send note"
          className={`flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full transition-opacity duration-150 ${
            canSend
              ? 'glass-press cursor-pointer bg-white text-[#09090B]'
              : 'cursor-not-allowed bg-white/8 text-white/38'
          }`}
        >
          <ArrowUp className="h-5 w-5" strokeWidth={1.8} />
        </motion.button>
      </div>

      {(isOverWordLimit || isOverCharLimit) && (
        <p role="alert" className="px-1 text-[13px] text-rose-300">
          {isOverWordLimit
            ? `Limit is ${MAX_NOTE_WORDS} words.`
            : `Limit is ${MAX_NOTE_CHARS} characters.`}
        </p>
      )}
    </form>
  );

  const body =
    notes.length === 0 ? (
      <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-3.5 px-4 text-center">
        <div className="surface-flat flex h-12 w-12 items-center justify-center rounded-full text-white/50">
          <Feather className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
        </div>
        <p className="max-w-[28ch] text-[15px] text-white/62">
          Leave a quiet note for {partnerName} while this plays.
        </p>
      </div>
    ) : (
      <div className="space-y-6 py-2">
        <AnimatePresence initial={false}>
          {notes.map((note) => {
            const isMine = note.author === myIdentity;
            const authorLabel = isMine
              ? 'You'
              : listenerNames[note.author] || (note.author === 'HER' ? 'Her' : 'Him');

            return (
              <motion.article
                key={note.id}
                layout="position"
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`mb-1.5 flex items-center gap-2 px-1 text-[13px] text-white/50 ${
                    isMine ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <span className="text-white/75">{authorLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatNoteTime(note.createdAt, nowTick)}</span>
                  {isMine && (
                    <button
                      type="button"
                      onClick={() => onDeleteNote(note.id)}
                      aria-label="Delete note"
                      className="-my-1 flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-white/40 transition-colors hover:text-white"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.6} />
                    </button>
                  )}
                </div>

                <div
                  className={`surface-flat max-w-[88%] break-words whitespace-pre-wrap rounded-[20px] px-4 py-3 text-[15px] leading-[1.55] text-white sm:max-w-[78%] ${
                    !isMine ? 'animate-change-flash' : ''
                  }`}
                  style={{
                    backgroundColor: isMine ? 'var(--accent-soft)' : undefined,
                    borderColor: isMine ? 'var(--accent-border)' : undefined,
                  }}
                >
                  {note.dedicatedTrack && (
                    <div
                      className="mb-1.5 flex items-center gap-1.5 text-[13px] font-medium"
                      style={{ color: 'var(--accent)' }}
                    >
                      <Music className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
                      <span className="truncate">
                        {note.dedicatedTrack.title} · {note.dedicatedTrack.artist}
                      </span>
                    </div>
                  )}
                  <p className="text-left">{note.text}</p>
                </div>
              </motion.article>
            );
          })}
        </AnimatePresence>
        <div ref={listEndRef} />
      </div>
    );

  if (variant === 'page') {
    if (!isOpen) return null;
    return (
      <LiquidGlassPage
        title="Notes"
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
      title="Notes"
      subtitle={subtitle}
      variant={variant}
      headerActions={headerActions}
      footer={footer}
    >
      {body}
    </LiquidGlassSheet>
  );
};
