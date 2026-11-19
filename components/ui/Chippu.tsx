'use client';

import { useEffect, useMemo, useState } from 'react';
import { Bot, MessageCircle, Send, X } from 'lucide-react';

type Result = { title: string; detail: string; href: string };
type Message = { role: 'user' | 'assistant'; text: string; results?: Result[] };
type SearchRow = { title?: string; description?: string; category?: string; dailyRate?: number; currentState?: string; durationDays?: number };

const STORAGE_KEY = 'chippu-session';
const MAX_CONTEXT_MESSAGES = 24;

function getSearchText(question: string, history: Message[]) {
  const followUp = /\b(it|that|those|more|cheaper|similar|same)\b/i.test(question);
  if (!followUp) return question;
  const previousSearch = [...history].reverse().find((message) => message.role === 'user')?.text;
  return previousSearch ? `${previousSearch} ${question}` : question;
}

function score(text: string, query: string) {
  const words = [...new Set(query.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2))];
  return words.reduce((total, word) => total + (text.toLowerCase().includes(word) ? 1 : 0), 0);
}

function navigationReply(question: string): Message | null {
  const value = question.toLowerCase();
  if (/\b(analytics|statistics|impact)\b/.test(value)) return { role: 'assistant', text: 'I’ll take you to the campus marketplace analytics.', results: [{ title: 'Platform analytics', detail: 'Demand, activity, and sustainability summary', href: '/analytics' }] };
  if (/\b(rentals|my rental|contract|booking)\b/.test(value)) return { role: 'assistant', text: 'Your rental activity is here. Sign in to see your contracts.', results: [{ title: 'Active rentals', detail: 'Borrowed and hosted rentals', href: '/rentals' }] };
  if (/\b(sign in|profile|account|student details)\b/.test(value)) return { role: 'assistant', text: 'Open your account here to sign in or manage your student profile.', results: [{ title: 'Account', detail: 'Sign in and campus profile', href: '/requests?intent=account' }] };
  if (/\b(list|sell|lend|offer my|my item)\b/.test(value)) return { role: 'assistant', text: 'You can list an item for campus rentals. I’ll take you to the listing form.', results: [{ title: 'List an item', detail: 'Add an item, category, daily rate, and deposit', href: '/requests?intent=list' }] };
  if (/\b(post|broadcast|request|need to borrow)\b/.test(value) && !/\b(find|search|looking for)\b/.test(value)) return { role: 'assistant', text: 'I’ll take you to the request form so you can broadcast what you need.', results: [{ title: 'Post a request', detail: 'Tell campus what item you need and for how long', href: '/requests?intent=request' }] };
  return null;
}

export function Chippu() {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) setMessages(JSON.parse(saved).slice(-MAX_CONTEXT_MESSAGES));
    } catch {
      // Ignore malformed or unavailable session storage.
    }
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-MAX_CONTEXT_MESSAGES)));
    } catch {
      // The conversation remains usable in memory when storage is unavailable.
    }
  }, [messages]);

  const contextMessages = useMemo(() => messages.slice(-MAX_CONTEXT_MESSAGES), [messages]);

  async function ask() {
    const trimmed = question.trim();
    if (!trimmed || busy) return;
    setQuestion('');
    setBusy(true);
    const history = contextMessages;
    const userMessage: Message = { role: 'user', text: trimmed };
    setMessages((current) => [...current, userMessage].slice(-MAX_CONTEXT_MESSAGES));

    try {
      const navigation = navigationReply(trimmed);
      if (navigation) {
        setMessages((current) => [...current, navigation].slice(-MAX_CONTEXT_MESSAGES));
        return;
      }

      const query = getSearchText(trimmed, history);
      const [itemsRes, requestsRes] = await Promise.all([fetch('/api/items'), fetch('/api/requests')]);
      if (!itemsRes.ok || !requestsRes.ok) throw new Error('Search unavailable');
      const [items, requests] = await Promise.all([itemsRes.json(), requestsRes.json()]) as [SearchRow[], SearchRow[]];
      const results: Result[] = [
        ...items.map((row) => ({ row, kind: 'item' as const })),
        ...requests.map((row) => ({ row, kind: 'request' as const })),
      ]
        .map(({ row, kind }) => {
          const title = row.title ?? 'Marketplace post';
          const points = score(`${title} ${row.description ?? ''} ${row.category ?? ''}`, query);
          const detail = kind === 'item'
            ? `${row.category ?? 'Item'} · ₹${row.dailyRate ?? 0}/day · ${row.currentState === 'AVAILABLE' || row.currentState === 'AVAILABLE_AGAIN' ? 'Available' : 'Currently reserved'}`
            : `${row.category ?? 'Request'} · needed for ${row.durationDays ?? '?'} day(s)`;
          return { points, result: { title, detail, href: `/requests?q=${encodeURIComponent(title)}` } };
        })
        .filter((entry) => entry.points > 0)
        .sort((a, b) => b.points - a.points)
        .slice(0, 5)
        .map((entry) => entry.result);

      const assistantMessage: Message = results.length
        ? { role: 'assistant', text: 'Here are the closest matches on campus. Choose one and I’ll take you to it.', results }
        : { role: 'assistant', text: 'I couldn’t find a close match yet. Try a category or a few words from the item name, or post a request and let campus owners respond.', results: [{ title: 'Post a request', detail: 'Broadcast what you need to campus', href: '/requests?intent=request' }] };
      setMessages((current) => [...current, assistantMessage].slice(-MAX_CONTEXT_MESSAGES));
    } catch {
      const errorMessage: Message = {
        role: 'assistant',
        text: 'I couldn’t reach the marketplace right now. You can still browse requests and rentals.',
        results: [{ title: 'Open marketplace', detail: 'Browse current campus activity', href: '/requests' }],
      };
      setMessages((current) => [...current, errorMessage].slice(-MAX_CONTEXT_MESSAGES));
    } finally {
      setBusy(false);
    }
  }

  return <div className="fixed bottom-5 left-5 z-40">
    {open && <section className="mb-3 flex w-[min(24rem,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl animate-[dialog-in_180ms_ease-out]" aria-label="CHIPPU help desk">
      <div className="flex items-center justify-between bg-blue-950 px-4 py-3 text-white">
        <div className="flex items-center gap-2"><Bot className="h-4 w-4" /><span className="text-sm font-semibold">CHIPPU · Campus help desk</span></div>
        <button onClick={() => setOpen(false)} aria-label="Close CHIPPU"><X className="h-4 w-4" /></button>
      </div>
      <div className="max-h-80 space-y-3 overflow-y-auto p-3 text-sm" aria-live="polite">
        <p className="rounded-lg bg-slate-100 p-2 text-slate-700">How may I help you? Ask me to find an item, post what you need, list an item, or open a part of the site.</p>
        {contextMessages.map((message, index) => <div key={`${message.role}-${index}`} className={message.role === 'user' ? 'ml-6 rounded-lg bg-blue-50 p-2 text-blue-900' : 'mr-3 rounded-lg bg-teal-50 p-2 text-teal-950'}>
          <p>{message.text}</p>
          {message.results?.map((result) => <a key={result.href + result.title} href={result.href} onClick={() => setOpen(false)} className="mt-2 block rounded-md border border-teal-200 bg-white p-2 hover:border-teal-500">
            <span className="block font-semibold">{result.title}</span><span className="mt-0.5 block text-xs text-slate-500">{result.detail}</span>
          </a>)}
        </div>)}
        {busy && <p className="text-xs text-slate-500">Checking the marketplace…</p>}
      </div>
      <form onSubmit={(event) => { event.preventDefault(); void ask(); }} className="flex gap-2 border-t border-slate-100 p-3">
        <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask CHIPPU" aria-label="Ask CHIPPU" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-700" />
        <button disabled={busy || !question.trim()} className="rounded-lg bg-blue-900 p-2 text-white disabled:opacity-50" aria-label="Send question"><Send className="h-4 w-4" /></button>
      </form>
    </section>}
    <button onClick={() => setOpen((current) => !current)} className="flex items-center gap-2 rounded-full bg-teal-700 px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-teal-800"><MessageCircle className="h-4 w-4" />CHIPPU</button>
  </div>;
}
