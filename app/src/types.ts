// Типи відповідей API — за api/CONTRACT.md (v0.6.0).

export type Reading = {
  category: "pokemon" | "sports" | "other";
  name: string | null;
  set_name: string | null;
  number: string | null;
  language: string | null;
  year: number | null;
  variant: string | null;
  is_graded: boolean;
  grade_company: string | null;
  grade: string | null;
  confidence: number;
};

export type Candidate = {
  id: string;
  name: string;
  number: string | null;
  set_name: string | null;
  image: string | null;
};

export type ScanResponse = {
  reading: Reading;
  candidates: Candidate[];
  mock: boolean;
  scans_left: number | null;
};

export type PricePoint = {
  source: string;
  currency: string;
  low: number | null;
  market: number | null;
  high: number | null;
  updated: string | null;
  variant: string | null;
};

export type PriceResponse = {
  card_id: string;
  name: string;
  set_name: string | null;
  image: string | null;
  raw: PricePoint[];
  graded: unknown | null;
  notes: string[];
};

export type GradeAdviceRequest = {
  raw_price: number;
  psa9_price: number;
  psa10_price: number;
  p10: number;
  p9: number;
  grading_fee: number;
};

export type GradeAdvice = {
  expected_value_graded: number;
  expected_profit: number;
  roi: number;
  recommendation: "grade" | "borderline" | "dont_grade";
  explanation: string;
};

export type PortfolioItem = {
  id: number;
  card_id: string;
  name: string;
  set_name: string | null;
  image: string | null;
  quantity: number;
  purchase_price: number | null;
  condition: "raw" | "graded";
  grade_company: string | null;
  grade: string | null;
  variant: string | null;
  added_at: string;
  unit_value: number | null;
  total_value: number | null;
  pnl: number | null;
  price_source: string | null;
  price_updated: string | null;
};

export type PortfolioResponse = {
  items: PortfolioItem[];
  total_value: number;
  total_cost: number | null;
  pnl: number | null;
  currency: string;
  cards_count: number;
  unpriced_items: number;
  notes: string[];
};

export type Me = {
  user_id: string;
  is_anonymous: boolean;
  auth_provider: string | null;
  created_at: string;
  portfolio_items: number;
};
