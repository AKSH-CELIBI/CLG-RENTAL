'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { MessageSquare, Phone, Send, ShieldAlert, X } from 'lucide-react';
import { getSupabaseBrowser } from '@/lib/supabase-browser';
import type { ContractMessageDTO, CounterpartyContactDTO } from '@/lib/types/api';

type Props = {
  contractId: string;
  actorId: string;
  open: boolean;
  onClose: () => void;
};

export function ContractChatDrawer({ contractId, actorId, open, onClose }: Props) {
  const [messages, setMessages] = useState<ContractMessageDTO[]>([]);
  const [contact, setContact] = useState<CounterpartyContactDTO | null>(null);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadThread = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/rentals/${encodeURIComponent(contractId)}/messages`, {
        credentials: 'same-origin',
      });
      const body = (await res.json()) as {
        messages?: ContractMessageDTO[];
        contact?: CounterpartyContactDTO;
        error?: string;
      };
      if (!res.ok) throw new Error(body.error || 'Could not load conversation');
      setMessages(body.messages ?? []);
      setContact(body.contact ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load conversation');
    } finally {
      setLoading(false);
    }
  }, [contractId]);

  useEffect(() => {
    if (!open) return;
    loadThread();

    const supabase = getSupabaseBrowser();
    const channel = supabase
      .channel(`contract-chat-${contractId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'contract_messages',
          filter: `contract_id=eq.${contractId}`,
        },
        (payload) => {
          const row = payload.new as {
            id: string;
            contract_id: string;
            sender_id: string;
            body: string;
            created_at: string;
          };
          setMessages((prev) => {
            if (prev.some((m) => m.id === row.id)) return prev;
            return [
              ...prev,
              {
                id: row.id,
                contractId: row.contract_id,
                senderId: row.sender_id,
                senderName: row.sender_id === actorId ? 'You' : contact?.name ?? 'Peer',
                body: row.body,
                createdAt: row.created_at,
              },
            ];
          });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [actorId, contact?.name, contractId, loadThread, open]);

  if (!open) return null;

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/rentals/${encodeURIComponent(contractId)}/messages`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: trimmed }),
      });
      const body = (await res.json()) as ContractMessageDTO & { error?: string };
      if (!res.ok) throw new Error(body.error || 'Could not send message');
      setMessages((prev) => (prev.some((m) => m.id === body.id) ? prev : [...prev, body]));
      setDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message failed');
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex h-[min(34rem,90vh)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[color:var(--brand-campus)]" />
            <p className="text-sm font-semibold text-slate-900">Contract chat</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Close chat">
            <X className="h-4 w-4" />
          </button>
        </div>

        {contact && (
          <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs">
            {contact.unlocked ? (
              <div className="flex items-center justify-between text-slate-700">
                <span>
                  <strong>{contact.name}</strong> · {contact.hostelName}
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-teal-700">
                  <Phone className="h-3 w-3" /> {contact.phoneNumber}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-slate-500">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                <span>Phone & hostel details unlock automatically once the owner approves the request.</span>
              </div>
            )}
          </div>
        )}

        <div className="flex-1 space-y-2 overflow-y-auto p-4 text-xs">
          {loading && <p className="text-slate-400">Loading messages…</p>}
          {!loading && messages.length === 0 && (
            <p className="text-slate-400">No messages yet. Coordinate handover timing and campus meetup spot here.</p>
          )}
          {messages.map((msg) => {
            const mine = msg.senderId === actorId;
            return (
              <div key={msg.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] rounded-xl px-3 py-2 ${
                    mine ? 'bg-blue-900 text-white' : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  <p>{msg.body}</p>
                </div>
                <span className="mt-0.5 text-[10px] text-slate-400">
                  {mine ? 'You' : msg.senderName ?? 'Peer'}
                </span>
              </div>
            );
          })}
        </div>

        {error && <p className="mx-4 mb-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">{error}</p>}

        <form onSubmit={handleSend} className="flex gap-2 border-t border-slate-200 p-3">
          <input
            value={draft}
            maxLength={1000}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Message about handover…"
            className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-700"
          />
          <button
            disabled={sending || !draft.trim()}
            className="rounded-lg bg-blue-900 px-3 py-2 text-white disabled:opacity-50"
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
