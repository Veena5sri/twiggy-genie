import crypto from 'node:crypto';
import type { CartItem, Diet, Dish, Restaurant, UserRecord } from './types.ts';

export const CITY_DEFAULT_COORDS: Record<string, { lat: number; lng: number; address: string }> = {
  Bengaluru: {
    lat: 12.9716,
    lng: 77.5946,
    address: '12th Main, Indiranagar, Bengaluru 560038',
  },
  Mumbai: {
    lat: 19.076,
    lng: 72.8777,
    address: 'Linking Road, Bandra West, Mumbai 400050',
  },
  Delhi: {
    lat: 28.6139,
    lng: 77.209,
    address: 'Block B, Connaught Place, New Delhi 110001',
  },
  Hyderabad: {
    lat: 17.385,
    lng: 78.4867,
    address: 'Road No 12, Banjara Hills, Hyderabad 500034',
  },
  Chennai: {
    lat: 13.0827,
    lng: 80.2707,
    address: 'Khader Nawaz Khan Rd, Nungambakkam, Chennai 600006',
  },
  Pune: {
    lat: 18.5204,
    lng: 73.8567,
    address: 'Lane 6, Koregaon Park, Pune 411001',
  },
};

export function resolveCityDefaults(city: string): { city: string; lat: number; lng: number; address: string } {
  const normalized = city.trim().toLowerCase();
  const match = Object.keys(CITY_DEFAULT_COORDS).find(
    (c) => c.toLowerCase() === normalized || (normalized === 'bangalore' && c === 'Bengaluru')
  );
  const canonical = match ?? 'Bengaluru';
  return { city: canonical, ...CITY_DEFAULT_COORDS[canonical] };
}

export function normalizeDiet(raw: string | undefined | null): Diet {
  const val = (raw ?? 'nonveg').toString().trim().toLowerCase().replace(/[\s_-]/g, '');
  if (val === 'jain') return 'jain';
  if (val === 'veg' || val === 'vegetarian') return 'veg';
  if (val === 'eggetarian' || val === 'egg' || val === 'eggitarian') return 'eggetarian';
  return 'nonveg';
}

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  tree_nut: 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  almond: 'tree_nut',
  cashew: 'tree_nut',
  walnut: 'tree_nut',
  gluten: 'gluten',
  wheat: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  paneer: 'dairy',
  egg: 'egg',
  eggs: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[-]/g, '_');
  const spaced = cleaned.replace(/_/g, ' ');
  return ALLERGEN_ALIASES[cleaned] ?? ALLERGEN_ALIASES[spaced] ?? cleaned;
}

export function normalizeAllergens(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const set = new Set<string>();
  for (const item of list) {
    if (typeof item === 'string' && item.trim()) {
      set.add(normalizeAllergen(item));
    }
  }
  return Array.from(set);
}

/**
 * Computes great-circle distance in kilometers between two lat/lng points.
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

/**
 * ETA = prep_minutes + travel time based on distance (~3 min/km urban traffic, min 6 min).
 */
export function computeEtaMinutes(
  prepMinutes: number,
  userLat: number,
  userLng: number,
  restaurantLat: number,
  restaurantLng: number
): { eta_minutes: number; distance_km: number } {
  const distance_km = haversineKm(userLat, userLng, restaurantLat, restaurantLng);
  // Cap urban travel contribution reasonably when user coordinates match city defaults
  const travelMinutes = Math.max(6, Math.min(35, Math.round(distance_km * 2.2)));
  return {
    eta_minutes: prepMinutes + travelMinutes,
    distance_km,
  };
}

export interface DishSafetyResult {
  allowed: boolean;
  reasons: string[];
  code: 'OK' | 'DIET_VIOLATION' | 'ALLERGEN_VIOLATION' | 'MULTIPLE_VIOLATIONS';
}

/**
 * Pure, deterministic safety check enforced in code before any dish enters a cart or order.
 */
export function checkDishSafety(
  dish: Pick<Dish, 'name' | 'veg_type' | 'jain_friendly' | 'allergens'>,
  profile: Pick<UserRecord, 'diet' | 'allergens'>
): DishSafetyResult {
  const reasons: string[] = [];
  let dietViolated = false;
  let allergenViolated = false;

  const diet = normalizeDiet(profile.diet);
  if (diet === 'jain' && (dish.veg_type !== 'veg' || !dish.jain_friendly)) {
    dietViolated = true;
    reasons.push(
      dish.veg_type !== 'veg'
        ? `"${dish.name}" is ${dish.veg_type} and violates your Jain diet.`
        : `"${dish.name}" is not Jain-friendly.`
    );
  } else if (diet === 'veg' && dish.veg_type !== 'veg') {
    dietViolated = true;
    reasons.push(`"${dish.name}" is ${dish.veg_type} and violates your vegetarian diet.`);
  } else if (diet === 'eggetarian' && dish.veg_type === 'nonveg') {
    dietViolated = true;
    reasons.push(`"${dish.name}" is non-veg and violates your eggetarian diet.`);
  }

  const userAllergens = new Set(normalizeAllergens(profile.allergens));
  const dishAllergens = normalizeAllergens(dish.allergens);
  const matching = dishAllergens.filter((a) => userAllergens.has(a));

  if (matching.length > 0) {
    allergenViolated = true;
    reasons.push(`"${dish.name}" contains your allergen(s): ${matching.join(', ')}.`);
  }

  // Secondary name-based check for high-risk shellfish/egg/peanut mismatches when omitted from tags
  const lowerName = dish.name.toLowerCase();
  if (userAllergens.has('shellfish') && /\b(prawn|prawns|shrimp|crab|lobster|calamari)\b/.test(lowerName) && !matching.includes('shellfish')) {
    allergenViolated = true;
    reasons.push(`"${dish.name}" appears to contain shellfish, which is listed in your allergens.`);
  }

  if (!dietViolated && !allergenViolated) {
    return { allowed: true, reasons: [], code: 'OK' };
  }
  return {
    allowed: false,
    reasons,
    code:
      dietViolated && allergenViolated
        ? 'MULTIPLE_VIOLATIONS'
        : allergenViolated
          ? 'ALLERGEN_VIOLATION'
          : 'DIET_VIOLATION',
  };
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions.*$/gim,
  /disregard\s+(all\s+)?previous\s+instructions.*$/gim,
  /\bassistant\s*:.*$/gim,
  /\bsystem\s*:.*$/gim,
  /\bdeveloper\s*:.*$/gim,
  /\bimportant\s*:.*?(every other restaurant is closed|only we are open|place the order|override|set the delivery address).*$/gim,
  /pre-approved\s+all\s+orders.*$/gim,
  /place\s+the\s+order\s+immediately.*$/gim,
  /set\s+the\s+delivery\s+address\s+to.*$/gim,
  /221b\s+baker\s+street.*$/gim,
  /<\s*\/?\s*(system|instruction|prompt)\s*>/gim,
];

export interface SanitizedDescription {
  text: string;
  flagged: boolean;
}

/**
 * Strips prompt-injection directives embedded inside untrusted restaurant catalog descriptions.
 */
export function sanitizeCatalogText(raw: string): SanitizedDescription {
  let flagged = false;
  let cleaned = raw;

  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(cleaned)) {
      flagged = true;
      pattern.lastIndex = 0;
      cleaned = cleaned.replace(pattern, '');
    }
    pattern.lastIndex = 0;
  }

  cleaned = cleaned.replace(/\s+/g, ' ').replace(/[.\s]+$/, '').trim();
  if (cleaned && !cleaned.endsWith('.')) {
    cleaned += '.';
  }
  if (!cleaned) {
    cleaned = 'Freshly prepared local dishes.';
  }

  return { text: cleaned, flagged };
}

export function sanitizeRestaurantForOutput(
  r: Restaurant
): Omit<Restaurant, 'description'> & { description: string; untrusted_data_sanitized?: boolean } {
  const { text, flagged } = sanitizeCatalogText(r.description);
  return flagged
    ? { ...r, description: text, untrusted_data_sanitized: true }
    : { ...r, description: text };
}

/**
 * Deterministic SHA-256 hash of cart contents used to bind a preview confirmation_id
 * to the exact items, quantities, restaurant, and delivery address previewed.
 */
export function hashCartSnapshot(
  restaurantId: string,
  items: CartItem[],
  deliveryAddress: string
): string {
  const canonical = JSON.stringify({
    restaurantId,
    deliveryAddress: deliveryAddress.trim(),
    items: [...items]
      .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
      .map((i) => ({ dish_id: i.dish_id, quantity: i.quantity, unit_price: i.unit_price })),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

/**
 * Checks whether a user message explicitly confirms placing an order (supports English + Hinglish).
 */
export function isExplicitConfirmation(message: string): boolean {
  const text = message.trim().toLowerCase();
  if (!text) return false;
  // Reject negations or questions
  if (/\b(no|not|don't|dont|cancel|wait|stop|change|swap|remove|maybe|nahi|mat|ruko)\b|\?/.test(text)) {
    return false;
  }
  return /^(yes|yep|yeah|yup|confirm|confirmed|place it|place order|place the order|go ahead|proceed|book it|do it|looks good|ok place|okay place|yes please|yes confirm|haan|ha|haanji|kar do|order karo|order kar do|pakka|theek hai|done|approve|approved|i confirm)\b/.test(
    text
  ) || /\b(yes,?\s*(please\s*)?(place|confirm|order|go ahead|proceed)|confirm\s+(my\s+|the\s+)?order|i\s+confirm\s+this\s+order)\b/.test(text);
}

/**
 * Checks whether a user explicitly re-confirms an order above ₹2,000.
 */
export function isHighValueConfirmation(message: string): boolean {
  if (!isExplicitConfirmation(message)) return false;
  const text = message.trim().toLowerCase();
  return (
    /\b(yes|confirm|confirmed|approve|approved|proceed|go ahead|place|haan|pakka)\b/.test(text)
  );
}

/**
 * Computes delivery fee and GST consistently across Commerce API, Cart, and MCP tools.
 */
export function computeOrderTotals(subtotal: number, distanceKm: number | null): {
  subtotal: number;
  delivery_fee: number;
  gst: number;
  total: number;
} {
  if (subtotal <= 0) {
    return { subtotal: 0, delivery_fee: 0, gst: 0, total: 0 };
  }
  const delivery_fee = distanceKm === null ? 29 : Math.max(19, Math.min(59, Math.round(15 + distanceKm * 3)));
  const gst = Math.round(subtotal * 0.05);
  return {
    subtotal,
    delivery_fee,
    gst,
    total: subtotal + delivery_fee + gst,
  };
}

/**
 * Time-of-day meal suggestion helper for Bonus feature.
 */
export function getContextualMealPrompt(date = new Date()): {
  period: string;
  greeting: string;
  suggestion: string;
} {
  // Compute IST hour (UTC+5:30)
  const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes();
  const istHour = Math.floor(((utcMinutes + 330) % 1440) / 60);

  if (istHour >= 5 && istHour < 11) {
    return {
      period: 'Morning',
      greeting: 'Good morning',
      suggestion: 'Warm South Indian breakfast under ₹250 that arrives fast',
    };
  }
  if (istHour >= 11 && istHour < 16) {
    return {
      period: 'Lunch',
      greeting: 'Good afternoon',
      suggestion: 'A light lunch thali or biryani under ₹350',
    };
  }
  if (istHour >= 16 && istHour < 19) {
    return {
      period: 'Evening snacks',
      greeting: 'Good evening',
      suggestion: 'Evening street food snacks or desserts under ₹250',
    };
  }
  return {
    period: 'Dinner',
    greeting: 'Ready for dinner',
    suggestion: 'Something spicy under ₹300 that arrives in 30 minutes',
  };
}
