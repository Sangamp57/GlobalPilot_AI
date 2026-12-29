/**
 * Typed mirror of API_CONTRACT.md (v1). Keep in sync with the contract.
 */

export type Role = "user" | "admin";
export type Locale = "en" | "zh";
export type Language = "en" | "zh" | "es" | "fr" | "de" | "ar";
export type Currency =
  | "USD" | "EUR" | "GBP" | "JPY" | "CNY" | "AUD" | "CAD" | "BRL" | "INR" | "MXN"
  | "KRW" | "SAR" | "PLN" | "IDR" | "SGD" | "MYR";
export type ModelKey = "naive" | "seasonal_naive" | "moving_average" | "linear_trend" | "xgboost";
export type ForecastModel = ModelKey | "best";
export type AuthMode = "auto" | true | false;
export type Grade = "A" | "B" | "C" | "D";
export type Channel = "marketplace" | "social" | "search" | "email";
export type Tone = "professional" | "friendly" | "premium";
export type AgentKey =
  | "orchestrator" | "product_discovery" | "market_intelligence" | "demand_forecasting"
  | "competitor_analysis" | "supplier_evaluation" | "profitability_analysis"
  | "localized_marketing" | "trade_intelligence";
export type RunnableAgentKey = Exclude<AgentKey, "orchestrator">;

export interface User {
  id: number;
  email: string;
  full_name: string;
  company: string | null;
  role: Role;
  locale: Locale;
  is_active: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface Product {
  id: number;
  hs_code: string;
  name_en: string;
  name_zh: string;
  category: string;
  description_en: string;
  description_zh: string;
  unit: string;
  keywords: string[];
  created_at: string;
}

export interface ProductBrief {
  id: number;
  hs_code: string;
  name_en: string;
  name_zh: string;
  category?: string;
}

export interface Country {
  code: string;
  iso2: string;
  name_en: string;
  name_zh: string;
  region: string;
  income_level: string;
  capital: string;
  latitude: number;
  longitude: number;
  latest_gdp_usd: number | null;
  latest_gdp_per_capita_usd: number | null;
  latest_population: number | null;
  latest_inflation_pct: number | null;
  latest_internet_pct: number | null;
  latest_year: number | null;
}

export interface SourceRef {
  name: string;
  url: string;
  license?: string;
  detail?: string;
  retrieved_at?: string;
}

export interface AgentExecution {
  id: number;
  agent_key: string;
  agent_name: string;
  status: "completed" | "failed" | "skipped";
  summary: string;
  duration_ms: number;
  created_at: string;
  error?: string | null;
}

export interface Project {
  id: number;
  user_id: number;
  name: string;
  description: string | null;
  product_id: number | null;
  market_code: string | null;
  created_at: string;
  updated_at: string;
}

/* ---------- Reference data ---------- */

export interface ProductListResponse {
  items: Product[];
  total: number;
}

export interface CategoryListResponse {
  items: { category: string; count: number }[];
}

export interface CountryDetail {
  country: Country;
  indicators: { indicator_code: string; indicator_name: string; year: number; value: number; source: string }[];
  trade_available: boolean;
}

export interface FxCurrenciesResponse {
  items: string[];
}

export interface FxRatesResponse {
  base: string;
  date: string;
  source: string;
  rates: Record<string, number>;
}

/* ---------- Dashboard ---------- */

export interface MarketMapPoint {
  code: string;
  iso2: string;
  name_en: string;
  name_zh: string;
  region: string;
  latitude: number;
  longitude: number;
  latest_imports_usd: number | null;
  latest_year: number | null;
  yoy_growth_pct: number | null;
  opportunity_score: number | null;
  macro_growth_pct: number | null;
}

export interface TopProduct {
  product_id: number;
  hs_code: string;
  name_en: string;
  name_zh: string;
  category: string;
  total_imports_usd: number;
  latest_year: number | null;
  cagr_pct: number | null;
  yoy_growth_pct: number | null;
  opportunity_score: number;
  avg_market_score: number | null;
  top_market_code: string | null;
  top_market_name: string | null;
}

export interface DashboardOverview {
  kpis: {
    markets: number;
    products: number;
    trade_observations: number;
    year_min: number | null;
    year_max: number | null;
    reports_generated: number;
    agents_available: number;
  };
  market_map: MarketMapPoint[];
  demand_trends: { year: number; total_imports_usd: number }[];
  top_products: TopProduct[];
  recent_agent_runs: AgentExecution[];
  data_sources_updated_at: string | null;
}

/* ---------- Product discovery ---------- */

export interface OpportunityWeights {
  size: number;
  growth: number;
  momentum: number;
  market: number;
}

export interface ProductOpportunity {
  product_id: number;
  hs_code: string;
  name_en: string;
  name_zh: string;
  category: string;
  total_imports_usd: number;
  latest_year: number | null;
  cagr_pct: number | null;
  yoy_growth_pct: number | null;
  avg_market_score: number | null;
  best_market: { code: string; name_en: string; name_zh: string; score: number } | null;
  opportunity_score: number;
  breakdown: { size: number; growth: number; momentum: number; market: number };
  rank: number;
}

export interface ProductOpportunitiesResponse {
  weights: OpportunityWeights;
  results: ProductOpportunity[];
  methodology: string;
  sources: SourceRef[];
  generated_at: string;
}

/* ---------- Market intelligence ---------- */

export interface MarketWeights {
  market_size: number;
  growth: number;
  momentum: number;
  economic_strength: number;
  openness: number;
  stability: number;
}

export type MarketComponentKey = keyof MarketWeights;

export interface MarketComponent {
  raw: number | null;
  unit: string;
  normalized: number;
  weight: number;
  contribution: number;
  explanation: string;
  missing_data: boolean;
}

export interface MarketScoreResult {
  country_code: string;
  country_name: string;
  name_zh: string;
  iso2: string;
  region: string;
  latitude: number;
  longitude: number;
  rank: number;
  score: number;
  grade: Grade;
  latest_year: number;
  latest_imports_usd: number;
  import_cagr_pct: number | null;
  latest_yoy_pct: number | null;
  import_series: { year: number; value: number }[];
  components: Record<MarketComponentKey, MarketComponent>;
  explanation: string;
  sources: SourceRef[];
}

export interface MarketScoreRequest {
  product_id?: number;
  hs_code?: string;
  country_codes?: string[];
  weights?: Partial<MarketWeights>;
  window_years?: number;
}

export interface MarketScoreResponse {
  product: { id: number; hs_code: string; name_en: string; name_zh: string; category: string };
  weights: MarketWeights;
  window_years: number;
  results: MarketScoreResult[];
  excluded: { country_code: string; reason: string }[];
  methodology: string;
  generated_at: string;
  sources: SourceRef[];
}

export interface MarketProfileResponse {
  country: Country;
  indicators: { indicator_code: string; indicator_name: string; year: number; value: number; source: string }[];
  product: Product | null;
  import_series: { year: number; value: number }[];
  top_products: { product_id: number; hs_code: string; name_en: string; name_zh: string; latest_imports_usd: number; latest_year: number }[];
  sources: SourceRef[];
}

/* ---------- Trade ---------- */

export interface TradeSeriesResponse {
  product_id: number;
  hs_code: string;
  product_name_en: string;
  product_name_zh: string;
  country_code: string;
  country_name: string;
  unit: "USD";
  frequency: "annual";
  series: { year: number; value: number; net_weight_kg: number | null; quantity: number | null }[];
  source: SourceRef;
  notes: string[];
}

export interface TradeFlowsResponse {
  product_id: number;
  hs_code: string;
  year: number | null;
  total_imports_usd: number;
  flows: { country_code: string; country_name: string; name_zh: string; value: number; share_pct: number }[];
}

export interface HsMappingItem {
  product_id: number;
  hs_code: string;
  name_en: string;
  name_zh: string;
  category: string;
  chapter: string;
  description_en: string;
  description_zh: string;
  official_lookup: { name: string; url: string }[];
}

/* ---------- Forecast ---------- */

export interface ForecastOptions {
  products: { id: number; hs_code: string; name_en: string; name_zh: string }[];
  markets: { code: string; name_en: string; name_zh: string; has_data: boolean }[];
  models: { key: ForecastModel; label: string; description: string }[];
  default_model: "best";
}

export interface ForecastRequest {
  product_id: number;
  country_code: string;
  model?: ForecastModel;
  horizon?: number;
}

export interface ForecastResponse {
  id: number | null;
  product: { id: number; hs_code: string; name_en: string; name_zh: string };
  country: { code: string; name_en: string; name_zh: string };
  model_requested: string;
  model_used: ModelKey;
  model_label: string;
  frequency: "annual";
  unit: "USD";
  history: { year: number; value: number }[];
  forecast: { year: number; value: number; lower: number; upper: number }[];
  metrics: { mae: number | null; rmse: number | null; wape_pct: number | null };
  backtest: { year: number; actual: number; predicted: number }[];
  model_comparison: { model: ModelKey; label: string; mae: number | null; rmse: number | null; wape_pct: number | null; rank: number | null; is_selected: boolean }[];
  uncertainty: { level: 90; method: string; supported: boolean };
  feature_importance: { feature: string; importance: number }[] | null;
  limitations: string[];
  interpretation: string;
  sources: SourceRef[];
  generated_at: string;
  cached: boolean;
}

export interface ModelEvaluation {
  model: ModelKey;
  label: string;
  validation: { mae: number; rmse: number; wape_pct: number; n: number };
  test: { mae: number; rmse: number; wape_pct: number; n: number };
  rank: number;
  selected: boolean;
}

export interface ModelPerformance {
  generated_at: string;
  dataset: {
    observations: number;
    series: number;
    year_min: number;
    year_max: number;
    train_years: string;
    validation_years: string;
    test_years: string;
  };
  target: string;
  selected_model: ModelKey;
  models: ModelEvaluation[];
  xgboost_params: Record<string, unknown>;
  feature_columns: string[];
  feature_importance: { feature: string; importance: number }[];
  artifacts: { name: string; algorithm: string; trained_at: string; rows: number; path: string }[];
  notes: string[];
}

/* ---------- Competitors ---------- */

export interface Competitor {
  id: number;
  product_id: number;
  name: string;
  marketplace: string;
  price: number;
  currency: string;
  rating: number | null;
  reviews_count: number | null;
  monthly_sales: number | null;
  revenue_estimate: number | null;
  url: string | null;
  source_type: "demo_sample" | "user_upload";
  notes: string | null;
  created_at: string;
}

export interface CompetitorInput {
  product_id: number;
  name: string;
  marketplace: string;
  price: number;
  currency: string;
  rating?: number | null;
  reviews_count?: number | null;
  monthly_sales?: number | null;
  revenue_estimate?: number | null;
  url?: string | null;
  notes?: string | null;
}

export interface ImportResult {
  imported: number;
  skipped: number;
  errors: { row: number; message: string }[];
}

export interface CompetitorAnalysis {
  product: { id: number; hs_code: string; name_en: string; name_zh: string };
  count: number;
  currency: string;
  stats: {
    min_price: number;
    max_price: number;
    median_price: number;
    mean_price: number;
    price_std: number;
    avg_rating: number | null;
    avg_reviews: number | null;
    total_monthly_sales: number | null;
    converted_records: number;
  };
  price_bands: { band: "budget" | "mid" | "premium"; min: number | null; max: number | null; count: number; share_pct: number }[];
  positioning: {
    competitor_id: number;
    name: string;
    marketplace: string;
    price: number;
    price_index: number;
    tier: "budget" | "mid" | "premium";
    rating: number | null;
    reviews_count: number | null;
    monthly_sales: number | null;
    value_score: number | null;
    source_type: string;
  }[];
  opportunities: string[];
  evidence: { label: string; value: string; source: string }[];
  sources: SourceRef[];
  disclaimer: string;
  generated_at: string;
}

/* ---------- Suppliers ---------- */

export type VerificationStatus = "demo_sample" | "user_provided" | "document_verified";

export interface Supplier {
  id: number;
  product_id: number;
  name: string;
  country_code: string | null;
  contact: string | null;
  price_per_unit: number;
  currency: string;
  moq: number | null;
  lead_time_days: number;
  on_time_rate_pct: number | null;
  defect_rate_pct: number | null;
  certifications: string | null;
  verification_status: VerificationStatus;
  verified_source: string | null;
  notes: string | null;
  created_at: string;
}

export interface SupplierInput {
  product_id: number;
  name: string;
  price_per_unit: number;
  currency: string;
  lead_time_days: number;
  country_code?: string | null;
  contact?: string | null;
  moq?: number | null;
  on_time_rate_pct?: number | null;
  defect_rate_pct?: number | null;
  certifications?: string | null;
  verified_source?: string | null;
  notes?: string | null;
  verification_status?: "user_provided" | "document_verified";
}

export interface SupplierWeights {
  price: number;
  delivery: number;
  reliability: number;
  quality: number;
}

export interface SupplierComponent {
  raw: number | null;
  unit: string;
  raw_usd?: number;
  normalized: number;
  weight: number;
  contribution: number;
  explanation: string;
  missing_data: boolean;
}

export interface SupplierEvaluationResult {
  rank: number;
  supplier_id: number;
  name: string;
  country_code: string | null;
  total_score: number;
  grade: Grade;
  verification_status: string;
  components: Record<keyof SupplierWeights, SupplierComponent>;
  flags: string[];
}

export interface SupplierEvaluation {
  product: { id: number; hs_code: string; name_en: string; name_zh: string };
  weights: SupplierWeights;
  results: SupplierEvaluationResult[];
  assumptions: string[];
  evidence: { label: string; value: string; source: string }[];
  sources: SourceRef[];
  disclaimer: string;
  generated_at: string;
}

/* ---------- Profitability ---------- */

export interface ProfitabilityInput {
  product_id?: number;
  scenario_name?: string;
  unit_cost: number;
  currency?: string;
  exchange_rate?: number;
  selling_price: number;
  freight_per_unit?: number;
  duty_rate_pct?: number;
  platform_fee_pct?: number;
  payment_fee_pct?: number;
  marketing_per_unit?: number;
  other_per_unit?: number;
  units_per_month?: number;
  quantity?: number;
  save?: boolean;
  project_id?: number;
}

export interface ProfitabilityResponse {
  saving_id: number | null;
  inputs: {
    product_id: number | null;
    scenario_name: string | null;
    unit_cost_cny: number;
    currency: string;
    exchange_rate: number;
    exchange_rate_source: string;
    selling_price: number;
    freight_per_unit: number;
    duty_rate_pct: number;
    platform_fee_pct: number;
    payment_fee_pct: number;
    marketing_per_unit: number;
    other_per_unit: number;
    units_per_month: number;
    quantity: number;
  };
  per_unit: {
    selling_price: number;
    unit_cost_cny: number;
    unit_cost_selling: number;
    freight: number;
    duty: number;
    platform_fee: number;
    payment_fee: number;
    marketing: number;
    other_costs: number;
    landed_cost: number;
    total_cost: number;
    profit: number;
    profit_margin_pct: number;
    roi_pct: number | null;
    break_even_price: number | null;
  };
  monthly: { units: number; revenue: number; total_cost: number; profit: number };
  order: { units: number; revenue: number; total_cost: number; profit: number };
  currency: string;
  classification: { verified: string[]; estimated: string[]; note: string };
  assumptions: string[];
  warnings: string[];
  generated_at: string;
}

export interface CompareScenario extends ProfitabilityInput {
  name: string;
}

export interface ProfitabilityCompareResponse {
  currency: string;
  scenarios: (ProfitabilityResponse & { name: string })[];
  best_scenario: string | null;
  comparison_basis: string;
  generated_at: string;
}

export interface SavedScenario {
  id: number;
  user_id: number;
  project_id: number | null;
  name: string;
  inputs: Record<string, unknown>;
  outputs: ProfitabilityResponse | Record<string, unknown>;
  created_at: string;
}

/* ---------- Marketing ---------- */

export interface MarketingRequest {
  product_id: number;
  market_country_code: string;
  language?: Language;
  channel?: Channel;
  tone?: Tone;
  features?: string[];
  use_llm?: AuthMode;
}

export interface MarketingResponse {
  product: { id: number; hs_code: string; name_en: string; name_zh: string; category: string };
  market: { code: string; name_en: string; name_zh: string };
  language: Language;
  language_label: string;
  channel: string;
  tone: string;
  mode: "offline" | "llm";
  model: string | null;
  listing: {
    title: string;
    bullet_points: string[];
    description: string;
    seo_keywords: string[];
    ad_headlines: string[];
    ad_descriptions: string[];
    campaign_ideas: { name: string; channel: string; objective: string; concept: string }[];
    hashtags: string[];
  };
  local_notes: string[];
  sources: SourceRef[];
  disclaimer: string;
  generated_at: string;
}

/* ---------- Assistant ---------- */

export type AssistantIntent =
  | "market" | "forecast" | "profitability" | "suppliers" | "competitors" | "trade_rules"
  | "hs_code" | "products" | "marketing" | "help" | "general";

export interface Citation {
  title: string;
  source: string;
  detail: string;
  url: string | null;
  data_year?: number | null;
}

export interface AssistantChatRequest {
  message: string;
  project_id?: number;
  product_id?: number;
  market_code?: string;
  history?: { role: "user" | "assistant"; content: string }[];
  use_llm?: AuthMode;
}

export interface AssistantChatResponse {
  answer: string;
  mode: "offline" | "llm";
  model: string | null;
  intent: AssistantIntent;
  citations: Citation[];
  evidence: { label: string; value: string; source: string }[];
  suggestions: string[];
  limitations: string[];
  generated_at: string;
}

/* ---------- Agents & reports ---------- */

export interface AgentInfo {
  key: AgentKey;
  name: string;
  name_zh: string;
  role_label: string;
  description: string;
  capabilities: string[];
  inputs: { name: string; type: string; required: boolean; description: string }[];
  outputs: { name: string; type: string; description: string }[];
  data_sources: string[];
  llm_optional: boolean;
  status: "ready";
}

export interface AgentRunResponse {
  agent_key: string;
  status: string;
  elapsed_ms: number;
  output: Record<string, unknown>;
  sources: SourceRef[];
}

export interface ReportRequest {
  project_id?: number;
  product_id: number;
  country_codes?: string[];
  target_market?: string;
  market_weights?: Partial<MarketWeights>;
  supplier_weights?: Partial<SupplierWeights>;
  pricing?: Partial<ProfitabilityInput>;
  marketing?: { language?: Language; channel?: string; tone?: string; features?: string[] };
  research_question?: string;
  include_demo_data?: boolean;
  use_llm?: AuthMode;
  forecast_model?: ForecastModel;
  forecast_horizon?: number;
}

export interface ReportAgentRun {
  agent_key: string;
  agent_name: string;
  status: "completed" | "skipped" | "failed";
  duration_ms: number;
  summary: string;
  data_sources: string[];
  error: string | null;
}

export interface ReportResponse {
  id: number | null;
  title: string;
  generated_at: string;
  status: "completed" | "partial";
  product: Product;
  target_market: { code: string; name_en: string; name_zh: string } | null;
  executive_summary: string[];
  market_analysis: MarketScoreResponse;
  forecast: ForecastResponse;
  trade_intelligence: {
    hs_mapping: { hs_code: string; name_en: string; name_zh: string; official_lookup: { name: string; url: string }[] };
    top_importers: { country_code: string; country_name: string; value: number; share_pct: number }[];
    constraints: string[];
    notes: string[];
  };
  competitors: CompetitorAnalysis | { status: "not_provided" } | { status: "no_data"; disclaimer: string };
  suppliers: SupplierEvaluation | { status: "not_provided" } | { status: "no_data"; disclaimer: string };
  profitability: ProfitabilityResponse | { status: "not_provided"; message: string };
  marketing: MarketingResponse;
  research_assistant: { question: string; answer: string; citations: Citation[] } | null;
  recommendations: { title: string; detail: string; priority: "high" | "medium" | "low"; basis: string[] }[];
  assumptions: string[];
  limitations: string[];
  data_sources: SourceRef[];
  agent_runs: ReportAgentRun[];
}

export interface ReportSummary {
  id: number;
  title: string;
  product_id: number;
  product_name: string;
  market_code: string | null;
  market_name: string | null;
  status: string;
  created_at: string;
}

/* ---------- Admin ---------- */

export interface AdminStats {
  users: number;
  active_users: number;
  admins: number;
  products: number;
  countries: number;
  trade_observations: number;
  country_indicators: number;
  reports: number;
  agent_executions: number;
  suppliers: number;
  competitors: number;
  forecasts: number;
  data_sources: number;
}

export interface DataSource {
  id: number;
  key: string;
  name: string;
  organization: string;
  url: string;
  license: string;
  description: string;
  last_refreshed_at: string | null;
  record_count: number | null;
  status: "ready" | "stale" | "running" | "error";
  notes: string | null;
  updated_at: string;
}

export interface DataSourceRefreshResponse {
  source: DataSource;
  message: string;
  rows_updated: number | null;
}

export interface AdminConfig {
  app_name: string;
  version: string;
  env: string;
  demo_mode: boolean;
  database_backend: string;
  llm: {
    configured: boolean;
    enabled: boolean;
    provider: "deepseek";
    model: string;
    base_url_masked: string;
    temperature: number;
    timeout_seconds: number;
  };
  rate_limit_enabled: boolean;
  model_artifacts: { name: string; algorithm: string; trained_at: string; rows: number; metrics: Record<string, unknown> }[];
  settings: { key: string; value: unknown; description: string; editable: boolean }[];
}

export interface AdminSettingsPatch {
  llm_enabled?: boolean;
  llm_temperature?: number;
  llm_model?: string;
}

export interface AdminUsersResponse {
  items: User[];
  total: number;
}

export interface HealthResponse {
  status: string;
  app: string;
  version: string;
  database: string;
  demo_mode: boolean;
  llm_configured: boolean;
  timestamp: string;
}
