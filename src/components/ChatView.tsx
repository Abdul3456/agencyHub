import React, { useEffect, useRef, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { Hash, Send, Trash2 } from 'lucide-react';
import { db } from '../lib/firebase';
import {
  deleteGroupMessageByOwner,
  sendDirectMessage,
  sendGroupMessage,
} from '../lib/workspaceService';
import { formatTimeOnly, getDmChannelId, roleLabel } from '../lib/utils';
import { AvatarCircle } from './AvatarCircle';
import type { DirectMessage, GroupMessage, Member, ToastMessage } from '../types/meridian';

interface ChatViewProps {
  businessId: string;
  currentMember: Member;
  members: Member[];
  initialChannel?: string;
  onToast: (msg: Omit<ToastMessage, 'id'>) => void;
}

export function ChatView({
  businessId,
  currentMember,
  members,
  initialChannel,
  onToast,
}: ChatViewProps) {
  const isOwner = currentMember.role === 'owner';

  const [channel, setChannel] = useState<'group' | string>(initialChannel || 'group');
  const [groupMessages, setGroupMessages] = useState<GroupMessage[]>([]);
  const [dmMessages, setDmMessages] = useState<DirectMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialChannel) {
      setChannel(initialChannel);
    }
  }, [initialChannel]);

  const others = members.filter((m) => m.uid !== currentMember.uid && m.status !== 'removed');
  const activePeer = channel === 'group' ? null : others.find((m) => m.uid === channel) || null;

  useEffect(() => {
    const q = query(
      collection(db, `businesses/${businessId}/messages`),
      orderBy('createdAt', 'asc'),
      limit(100),
    );
    const unsub = onSnapshot(
      q,
      (snap) => setGroupMessages(snap.docs.map((d) => d.data() as GroupMessage)),
      (err) => console.error('Group chat error:', err),
    );
    return unsub;
  }, [businessId]);

  useEffect(() => {
    if (channel === 'group' || !activePeer) {
      setDmMessages([]);
      return;
    }
    const channelId = getDmChannelId(currentMember.uid, activePeer.uid);
    const q = query(
      collection(db, `businesses/${businessId}/dmChannels/${channelId}/messages`),
      orderBy('createdAt', 'asc'),
      limit(100),
    );
    const unsub = onSnapshot(
      q,
      (snap) => setDmMessages(snap.docs.map((d) => d.data() as DirectMessage)),
      (err) => console.error('DM error:', err),
    );
    return unsub;
  }, [businessId, channel, activePeer, currentMember.uid]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [groupMessages.length, dmMessages.length, channel]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setDraft('');
    setSending(true);
    try {
      if (channel === 'group') {
        await sendGroupMessage(businessId, currentMember, text, 'text');
      } else if (activePeer) {
        await sendDirectMessage(businessId, currentMember, activePeer.uid, text);
      }
    } finally {
      setSending(false);
    }
  }

  async function handleOwnerDelete(msg: GroupMessage) {
    if (!isOwner) return;
    await deleteGroupMessageByOwner(businessId, msg.id, msg.senderName, currentMember);
    onToast({
      title: 'Message deleted',
      description: 'Recorded in Activity Logs',
      tone: 'default',
    });
  }

  const displayedMessages = channel === 'group' ? groupMessages : dmMessages;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.025em] ink-primary">Messages</h1>
        <p className="text-[13px] ink-muted mt-0.5">
          Company-wide announcements and private 1:1 threads.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 rounded-lg surface-bg border line-border overflow-hidden min-h-[540px] h-[calc(100vh-190px)] max-h-[760px]">
        {/* Channels Sidebar */}
        <aside className="md:col-span-4 lg:col-span-3 border-b md:border-b-0 md:border-r line-border flex flex-col overflow-hidden">
          <div className="p-3 space-y-5 overflow-y-auto flex-1">
            <div>
              <p className="px-2.5 mb-1.5 font-mono text-[10px] uppercase tracking-wider ink-muted">
                Channels
              </p>
              <button
                type="button"
                onClick={() => setChannel('group')}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left transition-colors ${
                  channel === 'group'
                    ? 'subtle-bg ink-primary font-medium'
                    : 'ink-muted hover:text-[var(--text-primary)] hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
                }`}
              >
                <span className="w-7 h-7 rounded-md border line-border surface-bg flex items-center justify-center shrink-0">
                  <Hash className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] truncate leading-tight">Company Group</p>
                  <p className="text-[11px] ink-muted font-mono tabular-nums leading-tight mt-0.5">
                    {members.length} members
                  </p>
                </div>
              </button>
            </div>

            <div>
              <p className="px-2.5 mb-1.5 font-mono text-[10px] uppercase tracking-wider ink-muted">
                Direct Messages (1:1)
              </p>
              {others.length === 0 ? (
                <p className="px-2.5 text-[12px] ink-muted leading-relaxed">
                  Add team members to start direct threads.
                </p>
              ) : (
                <div className="space-y-0.5">
                  {others.map((m) => (
                    <button
                      key={m.uid}
                      type="button"
                      onClick={() => setChannel(m.uid)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left transition-colors ${
                        channel === m.uid
                          ? 'subtle-bg ink-primary font-medium'
                          : 'ink-muted hover:text-[var(--text-primary)] hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <AvatarCircle src={m.photoURL} name={m.displayName} size="xs" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] truncate leading-tight">{m.displayName}</p>
                        <p className="text-[11px] ink-muted font-mono tabular-nums leading-tight mt-0.5">
                          {roleLabel(m.role)} · {m.employeeCode}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* Thread Viewport */}
        <section className="md:col-span-8 lg:col-span-9 flex flex-col min-h-[380px] overflow-hidden">
          <div className="px-5 py-3 border-b line-border flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {activePeer ? (
                <>
                  <AvatarCircle src={activePeer.photoURL} name={activePeer.displayName} size="sm" />
                  <div className="min-w-0">
                    <h2 className="text-[14px] font-semibold tracking-[-0.015em] ink-primary truncate">
                      {activePeer.displayName}
                    </h2>
                    <p className="text-[11px] font-mono ink-muted truncate">
                      {roleLabel(activePeer.role)} · {activePeer.employeeCode}
                    </p>
                  </div>
                </>
              ) : (
                <div className="flex items-center gap-2.5">
                  <Hash className="w-4 h-4 ink-muted shrink-0" />
                  <div>
                    <h2 className="text-[14px] font-semibold tracking-[-0.015em] ink-primary">
                      Company Group
                    </h2>
                    <p className="text-[11px] font-mono ink-muted">
                      {isOwner
                        ? 'Owner can delete any message (logged)'
                        : 'Shared workspace channel'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {displayedMessages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[13px] ink-muted">
                No messages yet. Write the first message below.
              </div>
            ) : (
              displayedMessages.map((msg) => {
                const isSelf = msg.senderUid === currentMember.uid;
                const groupMsg = msg as GroupMessage;
                return (
                  <div key={msg.id} className="group flex items-start gap-3">
                    <AvatarCircle src={msg.senderPhoto} name={msg.senderName} size="xs" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-[13px] font-medium ink-primary">
                          {msg.senderName}
                          {isSelf && (
                            <span className="ml-1.5 font-mono text-[10px] font-normal ink-muted">
                              (you)
                            </span>
                          )}
                        </span>
                        {channel === 'group' && groupMsg.senderRole && (
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded subtle-bg ink-muted">
                            {roleLabel(groupMsg.senderRole)}
                          </span>
                        )}
                        <span className="font-mono text-[11px] ink-muted tabular-nums">
                          {formatTimeOnly(msg.createdAt)}
                        </span>
                        {channel === 'group' && isOwner && (
                          <button
                            type="button"
                            onClick={() => handleOwnerDelete(groupMsg)}
                            aria-label={`Delete message from ${msg.senderName}`}
                            title="Delete message (logged)"
                            className="ml-auto opacity-0 group-hover:opacity-100 focus:opacity-100 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-[#DC2626] dark:text-[#F87171] hover:bg-[#DC2626]/10 transition-opacity duration-150"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                      <p className="text-[13.5px] leading-relaxed ink-primary whitespace-pre-wrap break-words">
                        {msg.text}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="p-3 border-t line-border flex items-center gap-2 shrink-0"
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                activePeer ? `Message ${activePeer.displayName}...` : 'Message #Company Group...'
              }
              className="flex-1 px-3 py-2 rounded-md ui-input text-[13px]"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              aria-label="Send message"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md btn-primary text-[13px] font-medium shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
