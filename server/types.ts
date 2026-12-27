export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export const ORDER_LIFECYCLE: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface Dish {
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
}

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  password_hash: string; // scrypt:salt:derivedHex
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
}

export interface CartRecord {
  user_id: string;
  restaurant_id: string | null;
  items: CartItem[];
  updated_at: string;
}

export interface CartSummary {
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_city: string | null;
  restaurant_is_open: boolean | null;
  items: Array<CartItem & { line_total: number }>;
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

export interface OrderConfirmation {
  id: string;
  user_id: string;
  cart_hash: string;
  restaurant_id: string;
  delivery_address: string;
  note: string;
  subtotal: number;
  delivery_fee: number;
  gst: number;
  total: number;
  eta_minutes: number;
  items: Array<CartItem & { line_total: number }>;
  requires_high_value_confirm: boolean;
  created_at: string;
  expires_at: string;
  used: boolean;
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
  items: Array<CartItem & { line_total: number }>;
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

export interface GroupOrderMemberItem {
  member_name: string;
  dish_id: string;
  dish_name: string;
  unit_price: number;
  quantity: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  allergens: string[];
  added_at: string;
}

export interface GroupOrderRecord {
  id: string;
  host_user_id: string;
  host_name: string;
  title: string;
  city: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  items: GroupOrderMemberItem[];
  status: 'OPEN' | 'LOCKED' | 'ORDERED';
  order_id?: string;
  created_at: string;
}

export interface SessionRecord {
  token_hash: string;
  user_id: string;
  created_at: string;
  expires_at: string;
}
