import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  ChevronDown,
  MoreVertical,
  RotateCcw,
  Send,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { toast } from '../ui/Toaster';

interface AiToolTrace {
  toolName: string;
  args: Record<string, unknown>;
  matchedCount: number;
  preview: unknown;
}

interface AiFragmentSummary {
  id: string;
  title: string;
}

interface AiChatApiResponse {
  reply: string;
  model: string;
  fragmentsUsed: AiFragmentSummary[];
  toolTrace: AiToolTrace[];
}

interface UiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  model?: string;
  fragmentsUsed?: AiFragmentSummary[];
  toolTrace?: AiToolTrace[];
}

const SUGGESTED_PROMPTS = [
  'What stocks do we have right now?',
  'Show low stock products',
  'Which products expire soon?',
];

function renderFormattedReply(text: string) {
  return text.split('\n').map((line, lineIdx) => {
    const parts = line.split(/(\*\*.*?\*\*)/g);
    return (
      <p key={lineIdx} className={lineIdx > 0 ? 'mt-1.5' : ''}>
        {parts.map((part, idx) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <strong key={idx} className="font-semibold text-[#1D1F28]">
              {part.slice(2, -2)}
            </strong>
          ) : (
            <React.Fragment key={idx}>{part}</React.Fragment>
          )
        )}
      </p>
    );
  });
}

export const AiAssistantView: React.FC = () => {
  const { apiFetch, user } = useAuth();
  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there';

  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<UiChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null);

  const menuRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || sending) return;

    const userMessage: UiChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!promptText) {
      setInput('');
    }
    setSending(true);

    try {
      const res = await apiFetch<AiChatApiResponse>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      });

      const assistantMessage: UiChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.reply,
        model: res.model,
        fragmentsUsed: res.fragmentsUsed,
        toolTrace: res.toolTrace,
      };
      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Unable to reach AI assistant.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="relative flex min-h-[calc(100dvh-165px)] flex-col justify-between">
      {/* Top-right 3-dot subtle action menu */}
      <div ref={menuRef} className="flex justify-end">
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="AI options"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-slate-100 bg-white text-slate-400 transition hover:bg-slate-50 hover:text-slate-700"
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 z-20 mt-1.5 w-44 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-[0_12px_32px_rgba(15,23,42,0.12)]">
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setInput('');
                  setExpandedTraceId(null);
                  setMenuOpen(false);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-left text-[12px] font-medium text-slate-700 transition hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
                Clear conversation
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Centered Hero OR Conversation Thread */}
      {messages.length === 0 ? (
        <div className="mx-auto my-auto flex w-full max-w-[640px] flex-col items-center px-2 py-8 text-center">
          <h1 className="text-[22px] font-semibold tracking-tight text-[#1D1F28] sm:text-[26px]">
            Hello, {firstName} <span aria-hidden="true">👋</span>
          </h1>
          <p className="mt-1 text-[13px] font-normal text-slate-500">
            How can I help you today?
          </p>

          {/* Clean Glowing AI Avatar Orb */}
          <div
            className="relative mt-7 flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-full shadow-[0_14px_30px_rgba(99,102,241,0.34)]"
            style={{
              background:
                'radial-gradient(circle at 28% 24%, #818CF8 0%, #6366F1 38%, #7C3AED 72%, #C026D3 100%)',
            }}
            aria-hidden="true"
          >
            <span className="pointer-events-none absolute -top-3 -left-3 h-12 w-12 rounded-full bg-white/25 blur-md" />
            <span className="pointer-events-none absolute -right-2 -bottom-3 h-12 w-12 rounded-full bg-fuchsia-300/35 blur-md" />
            <Bot className="relative z-10 h-8 w-8 text-white" strokeWidth={1.9} />
          </div>

          {/* Suggested Prompt Pills */}
          <div className="mt-7 flex w-full max-w-[540px] flex-wrap items-center justify-center gap-2.5">
            {SUGGESTED_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => void handleSend(prompt)}
                className="cursor-pointer rounded-full border border-slate-200/80 bg-white px-4 py-2 text-[12px] font-medium text-slate-600 shadow-[0_2px_8px_rgba(15,23,42,0.03)] transition hover:border-slate-300 hover:bg-slate-50 hover:text-[#1D1F28]"
              >
                &ldquo;{prompt}&rdquo;
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-[680px] flex-1 flex-col gap-3 overflow-y-auto px-1 py-4">
          {messages.map((msg) => {
            const hasTrace = Boolean(msg.toolTrace && msg.toolTrace.length > 0);
            const isTraceOpen = expandedTraceId === msg.id;

            return (
              <div
                key={msg.id}
                className={`flex ${
                  msg.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#1D1F28] px-4 py-2.5 text-[13px] font-medium text-white sm:max-w-[72%]">
                    {msg.text}
                  </div>
                ) : (
                  <div className="max-w-[92%] space-y-2 rounded-2xl rounded-tl-md border border-slate-200/80 bg-[#F8FAFC] px-4 py-3 text-[13px] leading-relaxed text-slate-700 sm:max-w-[78%]">
                    <div>{renderFormattedReply(msg.text)}</div>

                    {hasTrace && (
                      <div className="border-t border-slate-200/70 pt-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTraceId(isTraceOpen ? null : msg.id)
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-500 transition hover:text-slate-800"
                        >
                          <Wrench className="h-3 w-3" />
                          <span>
                            Tool called:{' '}
                            {msg.toolTrace?.map((t) => t.toolName).join(', ')}
                          </span>
                          <ChevronDown
                            className={`h-3 w-3 transition-transform ${
                              isTraceOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        {isTraceOpen && (
                          <pre className="mt-2 max-h-48 overflow-auto rounded-xl border border-slate-200/70 bg-white p-2.5 text-[11px] leading-snug text-slate-600">
                            {JSON.stringify(
                              {
                                model: msg.model,
                                fragmentsUsed: msg.fragmentsUsed,
                                toolTrace: msg.toolTrace,
                              },
                              null,
                              2
                            )}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {sending && (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-tl-md border border-slate-200/80 bg-[#F8FAFC] px-4 py-2.5 text-[12.5px] text-slate-500">
                Checking store stocks...
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>
      )}

      {/* Bottom Floating Text-Only Pill Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="mx-auto mt-4 flex w-full max-w-[680px] items-center gap-2 rounded-full border border-slate-200/85 bg-white py-1.5 pr-1.5 pl-4 shadow-[0_6px_24px_rgba(15,23,42,0.05)] transition focus-within:border-slate-400 focus-within:ring-2 focus-within:ring-slate-900/5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type your request..."
          disabled={sending}
          className="min-w-0 flex-1 bg-transparent text-[13px] text-slate-800 placeholder:text-slate-400 focus:outline-none disabled:opacity-60"
        />

        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send request"
          className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#5879FA] text-white shadow-[0_4px_14px_rgba(88,121,250,0.35)] transition hover:bg-[#4668EA] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
};
