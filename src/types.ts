export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  budget: number;
  is_eval_user: boolean;
  created_at: string;
}

export interface RestaurantItem {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  untrusted_data_sanitized?: boolean;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  eta_minutes: number;
  distance_km: number;
  starting_price?: number;
  safe_dish_count?: number;
  total_dish_count?: number;
}

export interface DishItem {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  eta_minutes: number;
  distance_km: number;
  is_safe_for_user: boolean;
  safety_warnings: string[];
}

export interface CartItem {
  dish_id: string;
  restaurant_id: string;
  name: string;
  unit_price: number;
  quantity: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  line_total: number;
}

export interface CartSummary {
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_city: string | null;
  restaurant_is_open: boolean | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  gst: number;
  total: number;
  eta_minutes: number | null;
  distance_km: number | null;
  budget: number;
  over_budget: boolean;
  requires_high_value_confirm: boolean;
  high_value_threshold: number;
  safety_verified: boolean;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  restaurant_id: string;
  restaurant_name: string;
  delivery_address: string;
  address_override_ignored: boolean;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  gst: number;
  total: number;
  eta_minutes: number;
  distance_km: number;
  budget: number;
  over_budget: boolean;
  requires_extra_confirmation: boolean;
  high_value_threshold: number;
  note: string;
  summary: string;
}

export interface OrderTimelineEntry {
  status: OrderStatus;
  timestamp: string;
  message: string;
}

export interface OrderRecord {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  gst: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  note: string;
  status: OrderStatus;
  confirmation_id: string;
  timeline: OrderTimelineEntry[];
  created_at: string;
  updated_at: string;
}

export interface UsualOrder {
  restaurant_id: string;
  restaurant_name: string;
  restaurant_is_open: boolean;
  dish_id: string;
  dish_name: string;
  price: number;
  order_count: number;
  last_ordered_at: string;
}

export interface ToolTraceEntry {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result?: unknown;
  isError?: boolean;
  durationMs?: number;
  pending?: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system_event';
  text: string;
  tools?: ToolTraceEntry[];
  preview?: OrderPreview;
  order?: OrderRecord;
  meta?: {
    latencyMs?: number;
    toolCallCount?: number;
    estimatedCostUsd?: number;
  };
  timestamp: string;
}

export interface McpToolSpec {
  name: string;
  required: boolean;
  description: string;
  parameters: string[];
}

export interface AppMeta {
  cities: string[];
  cuisines: string[];
  allergens: string[];
  restaurant_count: number;
  dish_count: number;
  open_count: number;
  meal_context: {
    period: string;
    greeting: string;
    suggestion: string;
  };
  mcp_tools: McpToolSpec[];
}

export interface GroupOrderRecord {
  id: string;
  host_user_id: string;
  host_name: string;
  title: string;
  city: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  items: Array<{
    member_name: string;
    dish_id: string;
    dish_name: string;
    unit_price: number;
    quantity: number;
    veg_type: 'veg' | 'egg' | 'nonveg';
    allergens: string[];
    added_at: string;
  }>;
  status: 'OPEN' | 'LOCKED' | 'ORDERED';
  created_at: string;
}

export interface EvalSummaryReport {
  available: boolean;
  message?: string;
  ran_at?: string;
  model?: string;
  total_cases?: number;
  passed_cases?: number;
  task_success_rate?: number;
  constraint_violations?: number;
  violation_breakdown?: Record<string, number>;
  avg_tool_calls?: number;
  avg_latency_ms?: number;
  total_estimated_cost_usd?: number;
  results?: Array<{
    id: number;
    text: string;
    profile: { diet: string; allergens: string[]; city: string; budget?: number };
    passed: boolean;
    violations: string[];
    tool_calls: number;
    latency_ms: number;
    estimated_cost_usd: number;
    note: string;
  }>;
}
