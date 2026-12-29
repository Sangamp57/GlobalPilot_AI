"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, Bot, BookOpen, ExternalLink, Info, Lightbulb, MessageSquarePlus, Send, ShieldCheck, Sparkles, User,
} from "lucide-react";
import { useI18n } from "@/components/providers";
import {
  Alert, Badge, Button, Card, CardHeader, CopyButton, ErrorState, Field, Select, Textarea,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { fmtDateTime, pickName } from "@/lib/format";
import type { AssistantChatResponse, AssistantIntent, AuthMode, Locale } from "@/lib/types";

type TFunc = ReturnType<typeof useI18n>["t"];

interface UserMessage {
  id: string;
  role: "user";
  content: string;
}

interface AssistantMessage {
  id: string;
  role: "assistant";
  res?: AssistantChatResponse;
  error?: unknown;
  retryText?: string;
}

type ChatMessage = UserMessage | AssistantMessage;

const INTENTS: AssistantIntent[] = [
  "market", "forecast", "profitability", "suppliers", "competitors", "trade_rules", "hs_code", "products", "marketing", "help", "general",
];

const STARTERS = ["asst.starter1", "asst.starter2", "asst.starter3", "asst.starter4"] as const;
const MAX_LEN = 1000;
const MAX_HISTORY = 10;

function intentLabel(intent: string, t: TFunc): string {
  const key = `asst.intent.${intent}` as "asst.intent.general";
  return INTENTS.includes(intent as AssistantIntent) ? t(key) : intent;
}

export default function AssistantPage() {
  const { t, locale } = useI18n();
  const products = useApi((signal) => api.products.list({ limit: 100 }, signal), []);
  const countries = useApi((signal) => api.countries.list(undefined, signal), []);

  const [productId, setProductId] = useState<number | null>(null);
  const [marketCode, setMarketCode] = useState("");
  const [aiMode, setAiMode] = useState<"auto" | "true" | "false">("auto");

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const seqRef = useRef(0);
  const msgSeq = useRef(0);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, sending]);

  const history = useMemo(() => {
    const items: { role: "user" | "assistant"; content: string }[] = [];
    for (const m of messages) {
      if (m.role === "user") items.push({ role: "user", content: m.content });
      else if (m.res) items.push({ role: "assistant", content: m.res.answer });
    }
    return items.slice(-MAX_HISTORY);
  }, [messages]);

  const send = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (text.length === 0) {
        setInputError(t("asst.emptyMsg"));
        return;
      }
      if (text.length > MAX_LEN) {
        setInputError(t("asst.charCount", { n: MAX_LEN }));
        return;
      }
      if (sending) return;
      setInputError(null);
      setInput("");
      const userMsg: UserMessage = { id: `u${++msgSeq.current}`, role: "user", content: text };
      // History for this request must not include the new user message twice.
      const priorHistory = history.slice(-MAX_HISTORY);
      setMessages((prev) => [...prev, userMsg]);
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const seq = ++seqRef.current;
      setSending(true);
      try {
        const useLlm: AuthMode = aiMode === "auto" ? "auto" : aiMode === "true";
        const res = await api.assistant.chat(
          {
            message: text,
            product_id: productId ?? undefined,
            market_code: marketCode || undefined,
            history: priorHistory.length > 0 ? priorHistory : undefined,
            use_llm: useLlm,
          },
          ctrl.signal,
        );
        if (seq !== seqRef.current) return;
        setMessages((prev) => [...prev, { id: `a${++msgSeq.current}`, role: "assistant", res }]);
      } catch (err) {
        if (err && typeof err === "object" && (err as { name?: string }).name === "AbortError") return;
        if (seq !== seqRef.current) return;
        const failed: AssistantMessage = { id: `a${++msgSeq.current}`, role: "assistant", error: err, retryText: text };
        setMessages((prev) => {
          // remove the user message + failed placeholder and let retry resend; keep the question visible
          return [...prev, failed];
        });
      } finally {
        if (seq === seqRef.current) setSending(false);
      }
    },
    [sending, history, aiMode, productId, marketCode, t],
  );

  const retry = (text: string, failedId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== failedId));
    send(text);
  };

  const resetChat = () => {
    abortRef.current?.abort();
    seqRef.current++;
    setMessages([]);
    setInput("");
    setInputError(null);
    setSending(false);
  };

  const onSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    send(input);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px] sm:leading-9">{t("asst.title")}</h1>
          <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{t("asst.subtitle")}</p>
        </div>
        {messages.length > 0 ? (
          <Button variant="secondary" size="sm" onClick={resetChat}>
            <MessageSquarePlus className="h-3.5 w-3.5" /> {t("asst.newChat")}
          </Button>
        ) : null}
      </div>

      {/* Context */}
      <Card className="p-5">
        <CardHeader title={t("asst.contextTitle")} subtitle={t("asst.contextHint")} icon={<Sparkles className="h-4.5 w-4.5" />} />
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3 xl:items-end">
          <Field label={t("asst.product")} htmlFor="as-product">
            {products.loading && !products.data ? (
              <div className="skeleton h-9 w-full rounded-lg" />
            ) : products.error ? (
              <ErrorState error={products.error} onRetry={products.reload} compact />
            ) : (
              <Select id="as-product" value={productId ?? ""} onChange={(e) => setProductId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">{t("asst.noProduct")}</option>
                {(products.data?.items ?? []).map((p) => (
                  <option key={p.id} value={p.id}>HS {p.hs_code} · {pickName(locale, p.name_en, p.name_zh)}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t("asst.market")} htmlFor="as-market">
            {countries.loading && !countries.data ? (
              <div className="skeleton h-9 w-full rounded-lg" />
            ) : countries.error ? (
              <ErrorState error={countries.error} onRetry={countries.reload} compact />
            ) : (
              <Select id="as-market" value={marketCode} onChange={(e) => setMarketCode(e.target.value)}>
                <option value="">{t("asst.noMarket")}</option>
                {(countries.data ?? []).map((c) => (
                  <option key={c.code} value={c.code}>{pickName(locale, c.name_en, c.name_zh)} ({c.code})</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t("asst.aiMode")} htmlFor="as-ai" hint={t("mkt.aiOff")}>
            <Select id="as-ai" value={aiMode} onChange={(e) => setAiMode(e.target.value as "auto" | "true" | "false")}>
              <option value="auto">{t("mkt.aiAuto")}</option>
              <option value="true">{t("mkt.aiOn")}</option>
              <option value="false">{t("mkt.aiOff")}</option>
            </Select>
          </Field>
        </div>
      </Card>

      {/* Chat */}
      <Card className="flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-fg">
            <Bot className="h-4 w-4 text-primary" /> {t("asst.assistant")}
          </div>
          <div className="flex items-center gap-2 text-[11.5px] text-muted">
            <Info className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t("asst.historyHint")}</span>
          </div>
        </div>

        <div className="max-h-[58vh] min-h-[360px] space-y-4 overflow-y-auto px-4 py-5 sm:px-5" aria-live="polite">
          {messages.length === 0 && !sending ? (
            <div className="flex h-full min-h-[300px] flex-col items-center justify-center px-4 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <Bot className="h-6 w-6" />
              </div>
              <h2 className="text-base font-semibold tracking-tight text-fg">{t("asst.emptyTitle")}</h2>
              <p className="mt-1.5 max-w-md text-[13px] leading-6 text-muted">{t("asst.emptyDesc")}</p>
              <div className="mt-5 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
                {STARTERS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => send(t(k))}
                    className="cursor-pointer rounded-lg border border-border bg-surface-2 px-3.5 py-2.5 text-left text-[12.5px] leading-5 text-fg-2 transition-colors hover:border-primary/40 hover:bg-primary-soft hover:text-primary"
                  >
                    {t(k)}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="flex justify-end gap-2.5">
                <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-[13.5px] leading-6 whitespace-pre-line text-primary-fg shadow-sm">
                  {m.content}
                </div>
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-3 text-fg-2">
                  <User className="h-3.5 w-3.5" />
                </div>
              </div>
            ) : m.error ? (
              <div key={m.id} className="flex gap-2.5">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger">
                  <AlertTriangle className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <ErrorState error={m.error} onRetry={m.retryText ? () => retry(m.retryText!, m.id) : undefined} title={t("common.errorTitle")} compact />
                </div>
              </div>
            ) : m.res ? (
              <AssistantBubble key={m.id} data={m.res} t={t} locale={locale} onSuggestion={(s) => send(s)} disabled={sending} />
            ) : null,
          )}

          {sending ? (
            <div className="flex gap-2.5" role="status" aria-live="polite">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Bot className="h-3.5 w-3.5" />
              </div>
              <div className="rounded-2xl rounded-bl-md border border-border bg-surface-2 px-4 py-3">
                <div className="flex items-center gap-2 text-[13px] text-muted">
                  <span className="inline-flex gap-1">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary [animation-delay:-0.2s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary [animation-delay:-0.1s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary" />
                  </span>
                  {t("asst.thinking")}
                </div>
              </div>
            </div>
          ) : null}

          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form onSubmit={onSubmit} className="border-t border-border bg-surface-2/50 px-4 py-4 sm:px-5">
          {inputError ? <Alert tone="warn" className="mb-3 items-center text-xs">{inputError}</Alert> : null}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <label htmlFor="as-input" className="sr-only">{t("asst.placeholder")}</label>
              <Textarea
                id="as-input"
                rows={2}
                value={input}
                maxLength={MAX_LEN}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (inputError) setInputError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    onSubmit();
                  }
                }}
                placeholder={t("asst.placeholder")}
                className="min-h-[68px] resize-y"
                aria-invalid={Boolean(inputError)}
              />
              <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                <span>{t("asst.historyHint")}</span>
                <span className="tnum">{t("asst.charCount", { n: input.length })}</span>
              </div>
            </div>
            <Button type="submit" size="lg" loading={sending} disabled={input.trim().length === 0} className="shrink-0">
              {!sending ? <Send className="h-4 w-4" /> : null}
              {sending ? t("asst.sending") : t("asst.send")}
            </Button>
          </div>
          <p className="mt-2.5 flex items-start gap-1.5 text-[11.5px] leading-5 text-muted">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {t("asst.disclaimer")}
          </p>
        </form>
      </Card>
    </div>
  );
}

/* ------------------------------ Assistant bubble ------------------------------ */

function AssistantBubble({
  data, t, locale, onSuggestion, disabled,
}: {
  data: AssistantChatResponse;
  t: TFunc;
  locale: Locale;
  onSuggestion: (text: string) => void;
  disabled: boolean;
}) {
  const isLlm = data.mode === "llm";
  return (
    <div className="flex gap-2.5">
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Bot className="h-3.5 w-3.5" />
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        <div className="rounded-2xl rounded-bl-md border border-border bg-surface p-4 shadow-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={isLlm ? "violet" : "blue"} dot>
              {isLlm ? <Bot className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
              {isLlm ? t("common.llm") : t("common.offline")}
            </Badge>
            <Badge tone="neutral">{t("asst.intentLabel")}: {intentLabel(data.intent, t)}</Badge>
            {data.model ? <Badge tone="neutral">{t("asst.model")}: {data.model}</Badge> : null}
            <span className="ml-auto text-[11px] text-muted">{fmtDateTime(data.generated_at, locale)}</span>
          </div>

          <div className="mt-3 text-[13.5px] leading-7 whitespace-pre-line text-fg">{data.answer}</div>

          <div className="mt-3 flex items-center justify-end border-t border-border pt-2.5">
            <CopyButton text={data.answer} label={t("asst.copyAnswer")} copiedLabel={t("common.copied")} />
          </div>
        </div>

        {data.evidence.length > 0 ? (
          <div className="overflow-hidden rounded-xl border border-border bg-surface">
            <div className="flex items-center gap-2 border-b border-border bg-surface-2 px-3.5 py-2 text-[12px] font-semibold text-fg-2">
              <BookOpen className="h-3.5 w-3.5 text-primary" /> {t("asst.evidence")}
            </div>
            <dl className="divide-y divide-border">
              {data.evidence.map((ev, i) => (
                <div key={i} className="grid gap-1 px-3.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline sm:gap-3">
                  <div className="min-w-0">
                    <dt className="text-[12.5px] font-medium text-fg-2">{ev.label}</dt>
                    <dd className="text-[11px] text-muted">{ev.source}</dd>
                  </div>
                  <dd className="tnum text-[13px] font-semibold text-fg sm:text-right">{ev.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}

        <div className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface p-3.5">
            <div className="mb-2 text-[12px] font-semibold text-fg-2">{t("asst.citations")}</div>
            {data.citations.length === 0 ? (
              <p className="text-xs text-muted">{t("asst.noCitations")}</p>
            ) : (
              <ul className="space-y-2.5">
                {data.citations.map((c, i) => (
                  <li key={i} className="text-[12.5px] leading-5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-fg">{c.title}</span>
                      {c.data_year != null ? <Badge tone="neutral">{t("asst.year")}: {c.data_year}</Badge> : null}
                    </div>
                    <div className="text-[11.5px] text-muted">{c.source}{c.detail ? ` — ${c.detail}` : ""}</div>
                    {c.url ? (
                      <a
                        href={c.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-primary hover:underline"
                      >
                        {t("asst.openCitation")} <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-3">
            {data.limitations.length > 0 ? (
              <div className="rounded-xl border border-warn/30 bg-warn-soft p-3.5">
                <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-warn">
                  <AlertTriangle className="h-3.5 w-3.5" /> {t("asst.limitations")}
                </div>
                <ul className="space-y-1.5">
                  {data.limitations.map((l, i) => (
                    <li key={i} className="text-[12.5px] leading-5 text-fg-2">• {l}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {data.suggestions.length > 0 ? (
              <div className="rounded-xl border border-border bg-surface p-3.5">
                <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-fg-2">
                  <Lightbulb className="h-3.5 w-3.5 text-accent" /> {t("asst.suggestions")}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {data.suggestions.map((s, i) => (
                    <button
                      key={i}
                      type="button"
                      disabled={disabled}
                      onClick={() => onSuggestion(s)}
                      className="cursor-pointer rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-left text-[12px] leading-5 text-fg-2 transition-colors hover:border-primary/40 hover:bg-primary-soft hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
