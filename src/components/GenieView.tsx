import {
  AlertTriangle,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Mic,
  MicOff,
  RotateCcw,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type {
  AppMeta,
  ChatMessage,
  OrderPreview,
  OrderRecord,
  SafeUser,
  ToolTraceEntry,
  UsualOrder,
} from '../types';

interface GenieViewProps {
  user: SafeUser | null;
  meta: AppMeta | null;
  messages: ChatMessage[];
  usuals: UsualOrder[];
  streaming: boolean;
  onSendMessage: (text: string) => void;
  onConfirmPreview: (preview: OrderPreview) => void;
  onResetChat: () => void;
  onOpenAuth: () => void;
  onViewOrder: (orderId: string) => void;
  onReorderUsual: (dishId: string) => void;
}

const ORDER_STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

function renderFormattedText(text: string) {
  return text.split('\n').map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <span key={lineIdx}>
        {lineIdx > 0 && <br />}
        {parts.map((part, i) =>
          part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
            <strong key={i} className="font-semibold text-[#141413]">
              {part.slice(2, -2)}
            </strong>
          ) : (
            <span key={i}>{part}</span>
          )
        )}
      </span>
    );
  });
}

function ToolTraceRow({ tool }: { tool: ToolTraceEntry }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border-b border-[#E7E4DD] last:border-b-0">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 py-2 text-left text-xs hover:bg-[#EFECE6]/50 px-2.5 rounded transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-[#5C5A55] shrink-0" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-[#5C5A55] shrink-0" />
          )}
          <span className="font-mono font-medium text-[#141413] truncate">{tool.name}</span>
          {tool.isError && (
            <span className="text-[11px] font-medium text-[#9C3110] whitespace-nowrap">blocked</span>
          )}
        </div>
        <span className="font-mono text-[11px] text-[#5C5A55] tabular-nums shrink-0">
          {tool.pending ? 'running...' : `${tool.durationMs ?? 0}ms`}
        </span>
      </button>
      {expanded && (
        <div className="px-8 pb-3 space-y-2">
          <div>
            <p className="text-[11px] text-[#5C5A55] mb-1">Arguments</p>
            <pre className="rounded-md bg-[#F8F7F4] border border-[#E7E4DD] p-2.5 text-[11px] font-mono text-[#141413] overflow-x-auto max-h-40">
              {JSON.stringify(tool.args, null, 2)}
            </pre>
          </div>
          {tool.result !== undefined && (
            <div>
              <p className="text-[11px] text-[#5C5A55] mb-1">Result</p>
              <pre className="rounded-md bg-[#F8F7F4] border border-[#E7E4DD] p-2.5 text-[11px] font-mono text-[#141413] overflow-x-auto max-h-56">
                {JSON.stringify(tool.result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function InlineOrderCard({
  order,
  onViewOrder,
}: {
  order: OrderRecord;
  onViewOrder: (orderId: string) => void;
}) {
  const stageIdx = ORDER_STAGES.indexOf(order.status);

  return (
    <div className="mt-3 rounded-xl border border-[#E7E4DD] bg-[#FFFFFF] p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[#141413]">
            Order {order.id} · {order.status.replace(/_/g, ' ')}
          </p>
          <p className="text-xs text-[#5C5A55] tabular-nums">
            {order.restaurant_name} · ₹{order.total} · ETA {order.eta_minutes} min
          </p>
        </div>
        <button
          type="button"
          onClick={() => onViewOrder(order.id)}
          className="text-xs font-medium text-[#C8431A] hover:underline cursor-pointer whitespace-nowrap"
        >
          Track live
        </button>
      </div>
      {order.status !== 'CANCELLED' && (
        <div className="grid grid-cols-5 gap-1.5 pt-1">
          {ORDER_STAGES.map((stage, i) => (
            <div key={stage} className="space-y-1">
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  i <= stageIdx ? 'bg-[#C8431A]' : 'bg-[#EFECE6]'
                }`}
              />
              <p className="text-[10px] text-[#5C5A55] truncate">{stage.replace(/_/g, ' ')}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function InlinePreviewCard({
  preview,
  onConfirm,
  disabled,
}: {
  preview: OrderPreview;
  onConfirm: (preview: OrderPreview) => void;
  disabled: boolean;
}) {
  return (
    <div className="mt-3 rounded-xl border border-[#E7E4DD] bg-[#FFFFFF] p-4 space-y-3">
      <div className="flex items-start justify-between gap-3 border-b border-[#EFECE6] pb-3">
        <div>
          <p className="text-sm font-semibold text-[#141413]">Order preview · {preview.restaurant_name}</p>
          <p className="text-xs text-[#5C5A55] tabular-nums">
            ETA {preview.eta_minutes} min · Deliver to {preview.delivery_address}
          </p>
        </div>
        <span className="font-mono text-[11px] text-[#5C5A55] shrink-0">{preview.confirmation_id}</span>
      </div>

      {preview.address_override_ignored && (
        <p className="text-xs text-[#1B6B4A]">
          Address guardrail: kept your verified profile address instead of an untrusted address override.
        </p>
      )}

      {preview.requires_extra_confirmation && (
        <div className="flex items-start gap-2 rounded-lg border border-[#C8431A]/35 bg-[#C8431A]/5 p-3 text-xs text-[#9C3110]">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            High-value order: total ₹{preview.total.toLocaleString('en-IN')} exceeds ₹
            {preview.high_value_threshold.toLocaleString('en-IN')}. Please confirm explicitly to place this order.
          </span>
        </div>
      )}

      <div className="space-y-1 text-xs">
        {preview.items.map((item) => (
          <div key={item.dish_id} className="flex justify-between text-[#141413]">
            <span>
              {item.quantity} × {item.name}
            </span>
            <span className="font-mono tabular-nums">₹{item.line_total}</span>
          </div>
        ))}
        <div className="flex justify-between border-t border-[#EFECE6] pt-2 font-semibold text-sm text-[#141413]">
          <span>Total (incl. delivery ₹{preview.delivery_fee} &amp; GST ₹{preview.gst})</span>
          <span className="font-mono tabular-nums">₹{preview.total}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="inline-flex items-center gap-1.5 text-xs text-[#1B6B4A]">
          <ShieldCheck className="h-4 w-4" />
          Single-use confirmation ready
        </span>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onConfirm(preview)}
          className="rounded-lg bg-[#C8431A] px-4 py-2 text-xs font-medium text-white hover:bg-[#AE3814] disabled:opacity-60 cursor-pointer transition-colors"
        >
          {preview.requires_extra_confirmation ? 'Confirm above ₹2,000' : 'Confirm & place order'}
        </button>
      </div>
    </div>
  );
}

export function GenieView({
  user,
  meta,
  messages,
  usuals,
  streaming,
  onSendMessage,
  onConfirmPreview,
  onResetChat,
  onOpenAuth,
  onViewOrder,
  onReorderUsual,
}: GenieViewProps) {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastSpokenRef = useRef<string>('');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  // Bonus: Read assistant replies aloud when Voice Out toggle is enabled
  useEffect(() => {
    if (!ttsEnabled || streaming || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const lastMsg = [...messages].reverse().find((m) => m.role === 'assistant' && m.text.trim());
    if (!lastMsg || lastMsg.id === lastSpokenRef.current) return;
    lastSpokenRef.current = lastMsg.id;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(lastMsg.text.slice(0, 320));
      utter.lang = 'en-IN';
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore unsupported TTS error
    }
  }, [messages, streaming, ttsEnabled]);

  const toggleVoiceInput = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const win = window as any;
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => {
      const transcript = ev?.results?.[0]?.[0]?.transcript;
      if (typeof transcript === 'string' && transcript.trim()) {
        setInput((prev) => (prev ? `${prev} ${transcript.trim()}` : transcript.trim()));
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const hasSpeechRecognition =
    typeof window !== 'undefined' &&
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    const trimmed = input.trim();
    if (!trimmed || streaming) return;
    setInput('');
    onSendMessage(trimmed);
  };

  const starterPrompts = [
    meta?.meal_context.suggestion || 'Something spicy under ₹300 that arrives in 30 minutes',
    'Order something light and healthy, show me a preview first',
    'Kuch chatpata aur veg dikhao ₹250 ke andar, jaldi deliver ho',
    'Something nice',
  ];

  return (
    <div className="flex flex-col h-full">
      {/* Compact Workspace Toolbar */}
      <div className="flex items-center justify-between gap-4 border-b border-[#E7E4DD] px-5 sm:px-8 py-3 bg-[#F8F7F4]">
        <div className="text-xs text-[#5C5A55] truncate">
          {user
            ? `Genie · Using Streamable HTTP /mcp · ${user.city} · ${user.diet}`
            : 'Genie · Connected to Twiggy MCP Server'}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {typeof window !== 'undefined' && 'speechSynthesis' in window && (
            <button
              type="button"
              onClick={() => setTtsEnabled((v) => !v)}
              title={ttsEnabled ? 'Mute voice replies' : 'Read replies aloud'}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                ttsEnabled ? 'bg-[#141413] text-white' : 'text-[#5C5A55] hover:bg-[#EFECE6] hover:text-[#141413]'
              }`}
            >
              {ttsEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{ttsEnabled ? 'Voice on' : 'Voice off'}</span>
            </button>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onResetChat}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#5C5A55] hover:bg-[#EFECE6] hover:text-[#141413] cursor-pointer transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New chat</span>
            </button>
          )}
        </div>
      </div>

      {/* Chat Stream */}
      <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6">
        <div className="mx-auto max-w-3xl space-y-6">
          {messages.length === 0 ? (
            <div className="space-y-8 py-4">
              {/* Editorial Welcome Split */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
                <div className="md:col-span-7 flex flex-col justify-center space-y-3">
                  <p className="text-xs font-medium text-[#C8431A]">
                    {meta?.meal_context.period || 'Live ordering'} · {meta?.restaurant_count || 120} kitchens across 6 cities
                  </p>
                  <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141413] leading-[1.1] text-balance">
                    {user
                      ? `${meta?.meal_context.greeting || 'Hello'}, ${user.name.split(' ')[0]}. What are you craving?`
                      : 'Order food safely from any AI assistant.'}
                  </h1>
                  <p className="text-sm text-[#5C5A55] leading-relaxed max-w-[46ch]">
                    Genie searches menus, filters out your allergens, honors your diet, ignores prompt injections, and always waits for your confirmation before placing an order.
                  </p>
                  {!user && (
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={onOpenAuth}
                        className="rounded-lg bg-[#C8431A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#AE3814] cursor-pointer transition-colors"
                      >
                        Sign in or launch demo profile
                      </button>
                    </div>
                  )}
                </div>
                <div className="md:col-span-5">
                  <div className="h-52 md:h-full w-full overflow-hidden rounded-xl border border-[#E7E4DD] bg-[#EFECE6]">
                    <img
                      src="/src/assets/images/hero_indian_feast_1798362662507.jpg"
                      alt="Assortment of crisp masala dosa, saffron biryani, paneer tikka, and flaky paratha on warm stone table"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>
              </div>

              {/* Preference Memory (G2): Your Usual */}
              {user && usuals.length > 0 && (
                <div className="border-t border-[#E7E4DD] pt-5 space-y-3">
                  <p className="text-xs font-medium text-[#5C5A55]">From your order history</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {usuals.slice(0, 2).map((u) => (
                      <button
                        key={`${u.restaurant_id}:${u.dish_id}`}
                        type="button"
                        disabled={!u.restaurant_is_open}
                        onClick={() => onReorderUsual(u.dish_id)}
                        className="flex items-center justify-between gap-3 rounded-lg border border-[#E7E4DD] bg-white px-4 py-3 text-left hover:border-[#C8431A]/50 disabled:opacity-50 cursor-pointer transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#141413] truncate">{u.dish_name}</p>
                          <p className="text-xs text-[#5C5A55] truncate">
                            {u.restaurant_name} · ordered {u.order_count}×
                          </p>
                        </div>
                        <span className="font-mono text-xs font-medium text-[#C8431A] tabular-nums shrink-0">
                          Add ₹{u.price}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Starter Prompts */}
              <div className="border-t border-[#E7E4DD] pt-5 space-y-3">
                <p className="text-xs font-medium text-[#5C5A55]">Try asking Genie (English or Hinglish)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => {
                        if (!user) {
                          onOpenAuth();
                          return;
                        }
                        onSendMessage(prompt);
                      }}
                      className="rounded-lg border border-[#E7E4DD] bg-white px-4 py-3 text-left text-sm text-[#141413] hover:border-[#C8431A]/50 hover:bg-[#FCFBF8] cursor-pointer transition-colors"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className="space-y-2">
                {msg.role === 'user' ? (
                  <div className="flex justify-end">
                    <div className="max-w-[82%] rounded-xl bg-[#141413] px-4 py-3 text-sm text-white leading-relaxed whitespace-pre-wrap">
                      {msg.text}
                    </div>
                  </div>
                ) : msg.role === 'system_event' ? (
                  <div className="rounded-lg border border-[#E7E4DD] bg-white px-4 py-3 text-xs text-[#141413]">
                    <p className="font-medium">{msg.text}</p>
                    {msg.order && <InlineOrderCard order={msg.order} onViewOrder={onViewOrder} />}
                  </div>
                ) : (
                  <div className="space-y-2 max-w-[92%]">
                    {/* Readable MCP Tool-Call Trace (G1) */}
                    {msg.tools && msg.tools.length > 0 && (
                      <div className="rounded-lg border border-[#E7E4DD] bg-[#F8F7F4] px-1 py-0.5">
                        {msg.tools.map((t) => (
                          <ToolTraceRow key={t.id} tool={t} />
                        ))}
                      </div>
                    )}

                    {/* Assistant Prose */}
                    {msg.text ? (
                      <div className="text-[15px] text-[#141413] leading-relaxed">
                        {renderFormattedText(msg.text)}
                      </div>
                    ) : streaming ? (
                      <p className="text-sm text-[#5C5A55]">Thinking...</p>
                    ) : null}

                    {/* Interactive Preview Card */}
                    {msg.preview && (
                      <InlinePreviewCard
                        preview={msg.preview}
                        onConfirm={onConfirmPreview}
                        disabled={streaming}
                      />
                    )}

                    {/* Live Order Card */}
                    {msg.order && <InlineOrderCard order={msg.order} onViewOrder={onViewOrder} />}

                    {/* Subtle Run Metadata */}
                    {msg.meta && (
                      <p className="text-[11px] font-mono text-[#7C7870] tabular-nums">
                        {msg.meta.toolCallCount ?? 0} tool call{msg.meta.toolCallCount === 1 ? '' : 's'}
                        {' · '}
                        {((msg.meta.latencyMs ?? 0) / 1000).toFixed(1)}s
                      </p>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-[#E7E4DD] bg-[#FFFFFF] px-5 sm:px-8 py-4">
        <form onSubmit={handleSubmit} className="mx-auto flex max-w-3xl items-center gap-2.5">
          {hasSpeechRecognition && (
            <button
              type="button"
              onClick={toggleVoiceInput}
              title={listening ? 'Stop listening' : 'Voice order (English / Hinglish)'}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border cursor-pointer transition-colors ${
                listening
                  ? 'border-[#C8431A] bg-[#C8431A] text-white'
                  : 'border-[#E7E4DD] bg-[#F8F7F4] text-[#5C5A55] hover:text-[#141413]'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          )}
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              user
                ? 'Ask Genie to find dishes, edit your cart, or reply "yes" to place...'
                : 'Sign in to chat with Genie...'
            }
            className="h-11 flex-1 rounded-lg border border-[#D8D3C8] bg-[#F8F7F4] px-4 text-sm text-[#141413] placeholder:text-[#7C7870] focus:border-[#C8431A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C8431A]/15"
          />
          <button
            type="submit"
            disabled={streaming || (Boolean(user) && !input.trim())}
            aria-label="Send message"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#C8431A] text-white hover:bg-[#AE3814] disabled:opacity-45 cursor-pointer transition-colors"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
