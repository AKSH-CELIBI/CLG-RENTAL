'use client';

import { useState } from 'react';
import { Bot, MessageCircle, Send, X } from 'lucide-react';

const ANSWERS = [
  { test: ['post', 'request', 'need'], answer: 'Choose Post request, sign in, and add your student details before broadcasting what you need.' },
  { test: ['rent', 'item', 'borrow'], answer: 'Open a request and select it to see matching items available from verified campus peers.' },
  { test: ['profile', 'account', 'sign in'], answer: 'Use the button in the top-right corner to sign in or save your roll number, college ID, phone, and hostel.' },
];

function answerFor(question: string) {
  const normalized = question.toLowerCase();
  const match = ANSWERS.find(({ test }) => test.some((word) => normalized.includes(word)));
  return match?.answer ?? 'I can help with posting requests, finding rental items, student profiles, and navigating College Rentals.';
}

export function Chippu() {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<string[]>([]);

  function ask() {
    const trimmed = question.trim();
    if (!trimmed) return;
    setMessages((current) => [...current, `You: ${trimmed}`, `CHIPPU: ${answerFor(trimmed)}`]);
    setQuestion('');
  }

  return <div className="fixed bottom-5 left-5 z-40">
    {open && <div className="mb-3 w-[min(21rem,calc(100vw-2.5rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl animate-[dialog-in_180ms_ease-out]">
      <div className="flex items-center justify-between bg-blue-950 px-4 py-3 text-white"><div className="flex items-center gap-2"><Bot className="h-4 w-4" /><span className="text-sm font-semibold">CHIPPU</span></div><button onClick={() => setOpen(false)} aria-label="Close CHIPPU"><X className="h-4 w-4" /></button></div>
      <div className="max-h-60 space-y-2 overflow-y-auto p-3 text-xs text-slate-600"><p className="rounded-lg bg-slate-100 p-2">How may I help you?</p>{messages.map((message, index) => <p key={`${message}-${index}`} className={message.startsWith('You:') ? 'rounded-lg bg-blue-50 p-2 text-blue-900' : 'rounded-lg bg-teal-50 p-2 text-teal-900'}>{message}</p>)}</div>
      <div className="flex gap-2 border-t border-slate-100 p-3"><input value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && ask()} placeholder="Ask CHIPPU" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-700" /><button onClick={ask} className="rounded-lg bg-blue-900 p-2 text-white" aria-label="Send question"><Send className="h-4 w-4" /></button></div>
    </div>}
    <button onClick={() => setOpen((current) => !current)} className="flex items-center gap-2 rounded-full bg-teal-700 px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-teal-800"><MessageCircle className="h-4 w-4" />CHIPPU</button>
  </div>;
}
