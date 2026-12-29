"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, Bot, CheckCircle2, Hash, Info, Languages, Lightbulb, ListChecks, Megaphone, Search, Sparkles, Target, Wand2,
} from "lucide-react";
import { useI18n } from "@/components/providers";
import {
  Badge, Button, Card, CardHeader, CopyButton, EmptyState, ErrorState, Field, LoadingBlock, Select, SourceList, Textarea,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { fmtDateTime, pickName } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AuthMode, Channel, Language, MarketingResponse, Tone } from "@/lib/types";

type TFunc = ReturnType<typeof useI18n>["t"];

const LANGUAGES: Language[] = ["en", "zh", "es", "fr", "de", "ar"];
const CHANNELS: Channel[] = ["marketplace", "social", "search", "email"];
const TONES: Tone[] = ["professional", "friendly", "premium"];
const RTL_LANGS: Language[] = ["ar"];

function parseFeatures(raw: string): string[] {
  return raw
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .slice(0, 12);
}

function listingToText(r: MarketingResponse): string {
  const l = r.listing;
  return [
    l.title,
    "",
    ...l.bullet_points.map((b) => `• ${b}`),
    "",
    l.description,
    "",
    `${r.language_label}`,
  ].join("\n");
}

export default function MarketingPage() {
  const { t, locale } = useI18n();
  const products = useApi((signal) => api.products.list({ limit: 100 }, signal), []);
  const countries = useApi((signal) => api.countries.list(undefined, signal), []);

  const [productId, setProductId] = useState<number | null>(null);
  const [marketCode, setMarketCode] = useState("");
  const [language, setLanguage] = useState<Language>("en");
  const [channel, setChannel] = useState<Channel>("marketplace");
  const [tone, setTone] = useState<Tone>("professional");
  const [featuresText, setFeaturesText] = useState("");
  const [aiMode, setAiMode] = useState<"auto" | "true" | "false">("auto");
  const [featuresPrefilled, setFeaturesPrefilled] = useState(false);

  const [result, setResult] = useState<MarketingResponse | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (!products.data) return;
    const items = products.data.items;
    if (items.length === 0) return;
    if (productId == null || !items.some((p) => p.id === productId)) setProductId(items[0].id);
  }, [products.data, productId]);

  useEffect(() => {
    if (!countries.data || marketCode) return;
    if (countries.data.length > 0) setMarketCode(countries.data[0].code);
  }, [countries.data, marketCode]);

  const selectedProduct = useMemo(
    () => (products.data?.items ?? []).find((p) => p.id === productId) ?? null,
    [products.data, productId],
  );

  const onProductChange = (id: number | null) => {
    setProductId(id);
    setFeaturesPrefilled(false);
    setFeaturesText("");
  };

  const prefillFeatures = () => {
    if (!selectedProduct) return;
    setFeaturesText(selectedProduct.keywords.slice(0, 8).join(", "));
    setFeaturesPrefilled(true);
  };

  const generate = useCallback(async () => {
    if (!productId || !marketCode) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const seq = ++seqRef.current;
    setGenerating(true);
    setError(null);
    try {
      const useLlm: AuthMode = aiMode === "auto" ? "auto" : aiMode === "true";
      const features = parseFeatures(featuresText);
      const res = await api.marketing.generate(
        {
          product_id: productId,
          market_country_code: marketCode,
          language,
          channel,
          tone,
          features: features.length > 0 ? features : undefined,
          use_llm: useLlm,
        },
        ctrl.signal,
      );
      if (seq !== seqRef.current) return;
      setResult(res);
    } catch (err) {
      if (err && typeof err === "object" && (err as { name?: string }).name === "AbortError") return;
      if (seq !== seqRef.current) return;
      setError(err);
    } finally {
      if (seq === seqRef.current) setGenerating(false);
    }
  }, [productId, marketCode, language, channel, tone, featuresText, aiMode]);

  const formReady = productId != null && marketCode !== "";

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px] sm:leading-9">{t("mkt.title")}</h1>
        <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{t("mkt.subtitle")}</p>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,400px)_1fr] xl:items-start">
        {/* Form */}
        <Card className="p-5">
          <CardHeader title={t("mkt.result")} subtitle={t("mkt.subtitle")} icon={<Megaphone className="h-4.5 w-4.5" />} />
          {products.loading && !products.data ? (
            <div className="mt-4"><LoadingBlock rows={4} label={t("common.loading")} /></div>
          ) : products.error ? (
            <div className="mt-4"><ErrorState error={products.error} onRetry={products.reload} compact /></div>
          ) : !products.data || products.data.items.length === 0 ? (
            <EmptyState icon={<Megaphone className="h-5 w-5" />} title={t("common.empty")} />
          ) : (
            <form
              className="mt-4 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                generate();
              }}
            >
              <Field label={t("mkt.product")} htmlFor="mk-product" required>
                <Select id="mk-product" value={productId ?? ""} onChange={(e) => onProductChange(Number(e.target.value) || null)}>
                  {products.data.items.map((p) => (
                    <option key={p.id} value={p.id}>HS {p.hs_code} · {pickName(locale, p.name_en, p.name_zh)}</option>
                  ))}
                </Select>
              </Field>

              <Field label={t("mkt.market")} htmlFor="mk-market" required>
                {countries.loading && !countries.data ? (
                  <div className="skeleton h-9 w-full rounded-lg" />
                ) : countries.error ? (
                  <ErrorState error={countries.error} onRetry={countries.reload} compact />
                ) : (
                  <Select id="mk-market" value={marketCode} onChange={(e) => setMarketCode(e.target.value)}>
                    {(countries.data ?? []).map((c) => (
                      <option key={c.code} value={c.code}>{pickName(locale, c.name_en, c.name_zh)} ({c.code})</option>
                    ))}
                  </Select>
                )}
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("mkt.language")} htmlFor="mk-lang">
                  <Select id="mk-lang" value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
                    {LANGUAGES.map((l) => (
                      <option key={l} value={l}>{t(`mkt.language.${l}` as "mkt.language.en")}</option>
                    ))}
                  </Select>
                </Field>
                <Field label={t("mkt.channel")} htmlFor="mk-channel">
                  <Select id="mk-channel" value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>
                    {CHANNELS.map((c) => (
                      <option key={c} value={c}>{t(`mkt.channel.${c}` as "mkt.channel.marketplace")}</option>
                    ))}
                  </Select>
                </Field>
                <Field label={t("mkt.tone")} htmlFor="mk-tone">
                  <Select id="mk-tone" value={tone} onChange={(e) => setTone(e.target.value as Tone)}>
                    {TONES.map((tn) => (
                      <option key={tn} value={tn}>{t(`mkt.tone.${tn}` as "mkt.tone.professional")}</option>
                    ))}
                  </Select>
                </Field>
                <Field label={t("mkt.aiMode")} htmlFor="mk-ai">
                  <Select id="mk-ai" value={aiMode} onChange={(e) => setAiMode(e.target.value as "auto" | "true" | "false")}>
                    <option value="auto">{t("mkt.aiAuto")}</option>
                    <option value="true">{t("mkt.aiOn")}</option>
                    <option value="false">{t("mkt.aiOff")}</option>
                  </Select>
                </Field>
              </div>

              <Field
                label={t("mkt.features")}
                htmlFor="mk-features"
                hint={t("mkt.featuresHint")}
              >
                <Textarea
                  id="mk-features"
                  rows={2}
                  value={featuresText}
                  onChange={(e) => setFeaturesText(e.target.value)}
                  placeholder={t("mkt.featuresPlaceholder")}
                  maxLength={600}
                />
              </Field>
              {selectedProduct && selectedProduct.keywords.length > 0 ? (
                <div className="-mt-2 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={prefillFeatures}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-surface-2 px-2 py-1 text-[11.5px] font-medium text-fg-2 transition-colors hover:bg-surface-3"
                  >
                    <Sparkles className="h-3 w-3 text-primary" /> {t("mkt.featureSuggest")}
                  </button>
                  {featuresPrefilled
                    ? selectedProduct.keywords.slice(0, 8).map((k) => (
                        <span key={k} className="rounded bg-primary-soft px-1.5 py-0.5 text-[11px] text-primary">{k}</span>
                      ))
                    : null}
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <Button type="submit" size="lg" loading={generating} disabled={!formReady} className="flex-1 sm:flex-none">
                  {!generating ? <Wand2 className="h-4 w-4" /> : null}
                  {generating ? t("mkt.generating") : t("mkt.generate")}
                </Button>
              </div>
              <p className="flex items-start gap-1.5 text-[11.5px] leading-5 text-muted">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {t("mkt.offlineNote")}
              </p>
            </form>
          )}
        </Card>

        {/* Result */}
        <div className="space-y-5">
          {error ? <ErrorState error={error} onRetry={generate} title={t("common.errorTitle")} compact /> : null}

          {generating && !result ? <MarketingSkeleton /> : null}

          {!result && !generating && !error ? (
            <Card>
              <EmptyState icon={<Megaphone className="h-5 w-5" />} title={t("mkt.empty")} description={t("mkt.subtitle")} />
            </Card>
          ) : null}

          {result ? (
            <div className={cn("space-y-5 transition-opacity", generating && "opacity-60")} aria-busy={generating}>
              <MarketingResultView data={result} t={t} />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function MarketingSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <Card className="space-y-3 p-5">
        <div className="skeleton h-4 w-44" />
        <div className="skeleton h-6 w-3/4" />
        <div className="skeleton h-24 w-full" />
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="space-y-3 p-5"><div className="skeleton h-4 w-32" /><div className="skeleton h-28 w-full" /></Card>
        <Card className="space-y-3 p-5"><div className="skeleton h-4 w-32" /><div className="skeleton h-28 w-full" /></Card>
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}

function MarketingResultView({ data, t }: { data: MarketingResponse; t: TFunc }) {
  const l = data.listing;
  const rtl = RTL_LANGS.includes(data.language);
  const dir = rtl ? "rtl" : "ltr";
  const isLlm = data.mode === "llm";

  return (
    <>
      {/* Header card */}
      <Card className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-fg">{pickName(data.language, data.product.name_en, data.product.name_zh)}</h2>
              <Badge tone="neutral">HS {data.product.hs_code}</Badge>
            </div>
            <p className="mt-1 text-xs text-muted">
              {t("mkt.resultSub", {
                product: pickName(data.language, data.product.name_en, data.product.name_zh),
                market: pickName(data.language, data.market.name_en, data.market.name_zh),
                language: data.language_label,
                channel: t(`mkt.channel.${data.channel}` as "mkt.channel.marketplace", {}) || data.channel,
              })}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge tone={isLlm ? "violet" : "blue"} dot>
                {isLlm ? <Bot className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                {isLlm ? t("mkt.mode.llm") : t("mkt.mode.offline")}
              </Badge>
              {data.model ? <Badge tone="neutral">{t("mkt.model")}: {data.model}</Badge> : null}
              <Badge tone="neutral"><Languages className="h-3 w-3" /> {data.language_label}</Badge>
              <span className="text-[11px] text-muted">{fmtDateTime(data.generated_at)}</span>
            </div>
          </div>
          <CopyButton text={listingToText(data)} label={t("mkt.copyAll")} copiedLabel={t("common.copied")} variant="secondary" />
        </div>
        {!isLlm ? <p className="mt-3 text-[12px] leading-5 text-muted">{t("mkt.offlineNote")}</p> : null}
      </Card>

      {/* Listing title + bullets + description */}
      <Card className="p-5" dir={dir}>
        <div className="flex items-start justify-between gap-3">
          <CardHeader title={t("mkt.listingTitle")} icon={<Target className="h-4.5 w-4.5" />} />
          <CopyButton text={l.title} label={t("mkt.copySection")} copiedLabel={t("common.copied")} />
        </div>
        <p className="mt-2 rounded-lg border border-border bg-surface-2 px-3.5 py-3 text-[15px] leading-7 font-semibold text-fg">{l.title}</p>

        <div className="mt-5 flex items-start justify-between gap-3">
          <CardHeader title={t("mkt.bullets")} icon={<ListChecks className="h-4.5 w-4.5" />} />
          <CopyButton text={l.bullet_points.join("\n")} label={t("mkt.copySection")} copiedLabel={t("common.copied")} />
        </div>
        <ul className="mt-2 space-y-2">
          {l.bullet_points.map((b, i) => (
            <li key={i} className="flex gap-2.5 text-[13.5px] leading-6 text-fg-2">
              <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-accent" />
              <span>{b}</span>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex items-start justify-between gap-3">
          <CardHeader title={t("mkt.description")} icon={<Megaphone className="h-4.5 w-4.5" />} />
          <CopyButton text={l.description} label={t("mkt.copySection")} copiedLabel={t("common.copied")} />
        </div>
        <p className="mt-2 text-[13.5px] leading-7 whitespace-pre-line text-fg-2">{l.description}</p>

        <div className="mt-5 flex items-start justify-between gap-3 border-t border-border pt-4">
          <CardHeader title={t("mkt.seo")} icon={<Search className="h-4.5 w-4.5" />} />
          <CopyButton text={l.seo_keywords.join(", ")} label={t("mkt.copySection")} copiedLabel={t("common.copied")} />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {l.seo_keywords.map((k, i) => (
            <span key={`${k}-${i}`} className="rounded-md border border-border bg-surface-2 px-2 py-1 text-[12px] text-fg-2">{k}</span>
          ))}
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Ads */}
        <Card className="p-5" dir={dir}>
          <div className="flex items-start justify-between gap-3">
            <CardHeader title={t("mkt.adHeadlines")} icon={<Megaphone className="h-4.5 w-4.5" />} />
            <CopyButton text={l.ad_headlines.join("\n")} label={t("mkt.copySection")} copiedLabel={t("common.copied")} />
          </div>
          <ol className="mt-2.5 space-y-2">
            {l.ad_headlines.map((h, i) => (
              <li key={i} className="flex gap-2.5 rounded-lg border border-border bg-surface-2 px-3 py-2.5 text-[13px] leading-5 text-fg-2">
                <span className="tnum mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-primary-soft text-[11px] font-semibold text-primary">{i + 1}</span>
                <span>{h}</span>
              </li>
            ))}
          </ol>

          <div className="mt-5 flex items-start justify-between gap-3 border-t border-border pt-4">
            <CardHeader title={t("mkt.adDescriptions")} icon={<Lightbulb className="h-4.5 w-4.5" />} />
            <CopyButton text={l.ad_descriptions.join("\n")} label={t("mkt.copySection")} copiedLabel={t("common.copied")} />
          </div>
          <ul className="mt-2.5 space-y-2">
            {l.ad_descriptions.map((d, i) => (
              <li key={i} className="rounded-lg border border-border bg-surface-2 px-3 py-2.5 text-[13px] leading-6 text-fg-2">{d}</li>
            ))}
          </ul>
        </Card>

        {/* Campaigns */}
        <Card className="p-5" dir={dir}>
          <CardHeader title={t("mkt.campaigns")} icon={<Sparkles className="h-4.5 w-4.5" />} />
          <div className="mt-2.5 space-y-3">
            {l.campaign_ideas.map((c, i) => (
              <div key={i} className="rounded-lg border border-border bg-surface-2 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13.5px] font-semibold text-fg">{c.name}</span>
                  <Badge tone="blue">{c.channel}</Badge>
                </div>
                <p className="mt-1.5 text-[12.5px] leading-5 text-fg-2">
                  <span className="font-semibold text-muted">{t("mkt.campaign.objective")}:</span> {c.objective}
                </p>
                <p className="mt-1 text-[12.5px] leading-5 text-fg-2">
                  <span className="font-semibold text-muted">{t("mkt.campaign.concept")}:</span> {c.concept}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-5 flex items-start justify-between gap-3 border-t border-border pt-4">
            <CardHeader title={t("mkt.hashtags")} icon={<Hash className="h-4.5 w-4.5" />} />
            <CopyButton text={l.hashtags.join(" ")} label={t("mkt.copySection")} copiedLabel={t("common.copied")} />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {l.hashtags.map((h, i) => (
              <span key={`${h}-${i}`} className="rounded-full bg-primary-soft px-2.5 py-1 text-[12px] font-medium text-primary" dir="ltr">{h}</span>
            ))}
          </div>
        </Card>
      </div>

      {/* Local notes, sources, disclaimer */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <CardHeader title={t("mkt.localNotes")} icon={<Languages className="h-4.5 w-4.5" />} />
          <ul className="mt-2.5 space-y-2">
            {data.local_notes.map((n, i) => (
              <li key={i} className="flex gap-2.5 text-[13px] leading-6 text-fg-2">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden />
                <span>{n}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-5">
          <CardHeader title={t("common.disclaimer")} icon={<AlertTriangle className="h-4.5 w-4.5" />} />
          <div className="mt-2.5 rounded-lg border border-warn/30 bg-warn-soft px-3.5 py-3 text-[13px] leading-6 text-fg-2">
            {data.disclaimer}
          </div>
          {data.sources.length > 0 ? (
            <div className="mt-4">
              <div className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">{t("common.sources")}</div>
              <SourceList sources={data.sources} />
            </div>
          ) : null}
        </Card>
      </div>
    </>
  );
}
