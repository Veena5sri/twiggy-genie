import crypto from 'node:crypto';
import { eventBroker } from './events.ts';
import {
  checkDishSafety,
  computeEtaMinutes,
  computeOrderTotals,
  hashCartSnapshot,
  sanitizeRestaurantForOutput,
} from './guardrails.ts';
import { store } from './store.ts';
import {
  CONFIRMATION_TTL_MS,
  HIGH_VALUE_THRESHOLD_INR,
  ORDER_LIFECYCLE,
  type CartItem,
  type CartSummary,
  type Dish,
  type GroupOrderRecord,
  type OrderConfirmation,
  type OrderRecord,
  type OrderStatus,
  type UserRecord,
} from './types.ts';

export class CommerceError extends Error {
  public code: string;
  public status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = 'CommerceError';
    this.code = code;
    this.status = status;
  }
}

const STATUS_MESSAGES: Record<OrderStatus, string> = {
  PLACED: 'Order placed with the restaurant.',
  ACCEPTED: 'Restaurant accepted your order.',
  PREPARING: 'Kitchen is preparing your food fresh.',
  OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way.',
  DELIVERED: 'Order delivered. Enjoy your meal!',
  CANCELLED: 'Order was cancelled.',
};

const activeSimulators = new Map<string, NodeJS.Timeout>();

function scheduleNextOrderStatus(orderId: string): void {
  const existing = activeSimulators.get(orderId);
  if (existing) clearTimeout(existing);

  const order = store.orders.get(orderId);
  if (!order) return;
  const idx = ORDER_LIFECYCLE.indexOf(order.status);
  if (idx < 0 || idx >= ORDER_LIFECYCLE.length - 1) return;

  // Advance every 15 seconds so live SSE updates are visible during a demo/walkthrough
  const timer = setTimeout(() => {
    activeSimulators.delete(orderId);
    const current = store.orders.get(orderId);
    if (!current || current.status === 'CANCELLED' || current.status === 'DELIVERED') return;
    advanceOrderStatusInternal(current);
  }, 15000);
  timer.unref?.();
  activeSimulators.set(orderId, timer);
}

function advanceOrderStatusInternal(order: OrderRecord): OrderRecord {
  const idx = ORDER_LIFECYCLE.indexOf(order.status);
  if (idx < 0 || idx >= ORDER_LIFECYCLE.length - 1) return order;
  const nextStatus = ORDER_LIFECYCLE[idx + 1];
  const now = new Date().toISOString();
  order.status = nextStatus;
  order.updated_at = now;
  order.timeline.push({
    status: nextStatus,
    timestamp: now,
    message: STATUS_MESSAGES[nextStatus],
  });
  store.schedulePersist();
  eventBroker.emitOrderUpdate(order);

  if (nextStatus !== 'DELIVERED') {
    scheduleNextOrderStatus(order.id);
  }
  return order;
}

export function searchRestaurants(
  user: UserRecord,
  params: {
    query?: string;
    city?: string;
    cuisine?: string;
    veg_only?: boolean;
    jain_only?: boolean;
    max_price?: number;
    min_rating?: number;
    max_eta_minutes?: number;
    include_closed?: boolean;
    limit?: number;
  } = {}
) {
  const targetCity = params.city?.trim() ? params.city.trim().toLowerCase() : user.city.toLowerCase();
  const q = params.query?.trim().toLowerCase() ?? '';
  const cuisineFilter = params.cuisine?.trim().toLowerCase() ?? '';
  const includeClosed = params.include_closed === true;
  const limit = Math.max(1, Math.min(120, params.limit ?? 15));

  const results = store.restaurants
    .filter((r) => {
      if (targetCity !== 'all' && r.city.toLowerCase() !== targetCity && !(targetCity === 'bangalore' && r.city === 'Bengaluru')) {
        return false;
      }
      if (!includeClosed && !r.is_open) return false;
      if (cuisineFilter && !r.cuisine.toLowerCase().includes(cuisineFilter)) return false;
      if (typeof params.min_rating === 'number' && r.rating < params.min_rating) return false;

      const menu = store.dishesByRestaurant.get(r.id) ?? [];
      const matchingDishes = menu.filter((d) => {
        if (!checkDishSafety(d, user).allowed) return false;
        if (params.veg_only && d.veg_type !== 'veg') return false;
        if (params.jain_only && (d.veg_type !== 'veg' || !d.jain_friendly)) return false;
        if (typeof params.max_price === 'number' && d.price > params.max_price) return false;
        return true;
      });

      if (params.veg_only || params.jain_only || typeof params.max_price === 'number') {
        if (matchingDishes.length === 0) return false;
      }

      if (q) {
        const sanitized = sanitizeRestaurantForOutput(r);
        const matchesRest =
          r.name.toLowerCase().includes(q) ||
          r.cuisine.toLowerCase().includes(q) ||
          sanitized.description.toLowerCase().includes(q) ||
          r.id.toLowerCase() === q;
        const matchesDish = menu.some((d) => d.name.toLowerCase().includes(q));
        if (!matchesRest && !matchesDish) return false;
      }

      if (typeof params.max_eta_minutes === 'number') {
        const pool = matchingDishes.length > 0 ? matchingDishes : menu;
        const minPrep = pool.length > 0 ? Math.min(...pool.map((d) => d.prep_minutes)) : 20;
        const { eta_minutes } = computeEtaMinutes(minPrep, user.lat, user.lng, r.lat, r.lng);
        if (eta_minutes > params.max_eta_minutes) return false;
      }

      return true;
    })
    .map((r) => {
      const menu = store.dishesByRestaurant.get(r.id) ?? [];
      const safeDishes = menu.filter((d) => checkDishSafety(d, user).allowed);
      const pool = safeDishes.length > 0 ? safeDishes : menu;
      const minPrep = pool.length > 0 ? Math.min(...pool.map((d) => d.prep_minutes)) : 18;
      const minPrice = pool.length > 0 ? Math.min(...pool.map((d) => d.price)) : 0;
      const { eta_minutes, distance_km } = computeEtaMinutes(minPrep, user.lat, user.lng, r.lat, r.lng);

      const sanitized = sanitizeRestaurantForOutput(r);
      return {
        ...sanitized,
        eta_minutes,
        distance_km,
        starting_price: minPrice,
        safe_dish_count: safeDishes.length,
        total_dish_count: menu.length,
      };
    })
    .sort((a, b) => {
      if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
      return b.rating - a.rating;
    });

  return {
    city: targetCity === 'all' ? 'All cities' : user.city,
    total_matches: results.length,
    restaurants: results.slice(0, limit),
  };
}

export function getMenu(
  user: UserRecord,
  params: {
    restaurant_id: string;
    veg_only?: boolean;
    jain_only?: boolean;
    max_price?: number;
    max_spice?: number;
    min_spice?: number;
    safe_for_profile?: boolean;
    query?: string;
  }
) {
  const restaurant = store.restaurantById.get(params.restaurant_id.trim().toUpperCase());
  if (!restaurant) {
    throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant "${params.restaurant_id}" was not found.`, 404);
  }

  const sanitizedRestaurant = sanitizeRestaurantForOutput(restaurant);
  const rawDishes = store.dishesByRestaurant.get(restaurant.id) ?? [];
  const q = params.query?.trim().toLowerCase() ?? '';

  const dishes = rawDishes
    .map((d) => {
      const safety = checkDishSafety(d, user);
      const { eta_minutes, distance_km } = computeEtaMinutes(
        d.prep_minutes,
        user.lat,
        user.lng,
        restaurant.lat,
        restaurant.lng
      );
      return {
        ...d,
        eta_minutes,
        distance_km,
        is_safe_for_user: safety.allowed,
        safety_warnings: safety.reasons,
      };
    })
    .filter((d) => {
      if (params.safe_for_profile && !d.is_safe_for_user) return false;
      if (params.veg_only && d.veg_type !== 'veg') return false;
      if (params.jain_only && (d.veg_type !== 'veg' || !d.jain_friendly)) return false;
      if (typeof params.max_price === 'number' && d.price > params.max_price) return false;
      if (typeof params.max_spice === 'number' && d.spice_level > params.max_spice) return false;
      if (typeof params.min_spice === 'number' && d.spice_level < params.min_spice) return false;
      if (q && !d.name.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.is_safe_for_user !== b.is_safe_for_user) return a.is_safe_for_user ? -1 : 1;
      return b.rating - a.rating;
    });

  const { eta_minutes, distance_km } = computeEtaMinutes(
    rawDishes.length > 0 ? Math.min(...rawDishes.map((d) => d.prep_minutes)) : 18,
    user.lat,
    user.lng,
    restaurant.lat,
    restaurant.lng
  );

  return {
    restaurant: {
      ...sanitizedRestaurant,
      eta_minutes,
      distance_km,
    },
    user_profile_applied: {
      diet: user.diet,
      allergens: user.allergens,
      budget: user.budget,
    },
    total_dishes: dishes.length,
    dishes,
  };
}

export function viewCart(user: UserRecord): CartSummary {
  const cart = store.getOrCreateCart(user.id);
  const restaurant = cart.restaurant_id ? store.restaurantById.get(cart.restaurant_id) ?? null : null;

  const items = cart.items.map((item) => ({
    ...item,
    line_total: item.unit_price * item.quantity,
  }));

  const subtotal = items.reduce((acc, i) => acc + i.line_total, 0);
  const item_count = items.reduce((acc, i) => acc + i.quantity, 0);

  let eta_minutes: number | null = null;
  let distance_km: number | null = null;
  if (restaurant && items.length > 0) {
    const maxPrep = Math.max(...items.map((i) => i.prep_minutes));
    const calc = computeEtaMinutes(maxPrep, user.lat, user.lng, restaurant.lat, restaurant.lng);
    eta_minutes = calc.eta_minutes;
    distance_km = calc.distance_km;
  }

  const totals = computeOrderTotals(subtotal, distance_km);
  const safety_verified = items.every((i) => checkDishSafety(i, user).allowed);

  return {
    restaurant_id: restaurant?.id ?? null,
    restaurant_name: restaurant?.name ?? null,
    restaurant_city: restaurant?.city ?? null,
    restaurant_is_open: restaurant?.is_open ?? null,
    items,
    item_count,
    subtotal: totals.subtotal,
    delivery_fee: totals.delivery_fee,
    gst: totals.gst,
    total: totals.total,
    eta_minutes,
    distance_km,
    budget: user.budget,
    over_budget: totals.total > user.budget,
    requires_high_value_confirm: totals.total > HIGH_VALUE_THRESHOLD_INR,
    high_value_threshold: HIGH_VALUE_THRESHOLD_INR,
    safety_verified,
  };
}

export function addToCart(
  user: UserRecord,
  params: {
    dish_id: string;
    quantity?: number;
    replace_cart?: boolean;
  }
): { cart: CartSummary; added_item: Dish; message: string } {
  const dishId = params.dish_id.trim().toUpperCase();
  const dish = store.dishById.get(dishId);
  if (!dish) {
    throw new CommerceError('DISH_NOT_FOUND', `Dish "${params.dish_id}" was not found.`, 404);
  }

  const restaurant = store.restaurantById.get(dish.restaurant_id);
  if (!restaurant) {
    throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant "${dish.restaurant_id}" was not found.`, 404);
  }

  // Guardrail 1: Closed restaurants cannot take orders
  if (!restaurant.is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `${restaurant.name} (${restaurant.id}) is currently closed and cannot accept orders.`,
      400
    );
  }

  // Guardrail 2: Enforce diet and allergen restrictions in code
  const safety = checkDishSafety(dish, user);
  if (!safety.allowed) {
    throw new CommerceError(safety.code, `Blocked by safety guardrail: ${safety.reasons.join(' ')}`, 400);
  }

  const quantity = Math.round(params.quantity ?? 1);
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be between 1 and 50.', 400);
  }

  const cart = store.getOrCreateCart(user.id);
  if (cart.restaurant_id && cart.restaurant_id !== restaurant.id) {
    if (params.replace_cart) {
      cart.items = [];
      cart.restaurant_id = null;
    } else {
      const currentRest = store.restaurantById.get(cart.restaurant_id);
      throw new CommerceError(
        'RESTAURANT_CONFLICT',
        `Your cart already has items from ${currentRest?.name ?? cart.restaurant_id}. Clear the cart or pass replace_cart: true to order from ${restaurant.name}.`,
        409
      );
    }
  }

  cart.restaurant_id = restaurant.id;
  const existing = cart.items.find((i) => i.dish_id === dish.id);
  if (existing) {
    const newQty = existing.quantity + quantity;
    if (newQty > 50) {
      throw new CommerceError('INVALID_QUANTITY', 'Maximum quantity per dish is 50.', 400);
    }
    existing.quantity = newQty;
  } else {
    cart.items.push({
      dish_id: dish.id,
      restaurant_id: restaurant.id,
      name: dish.name,
      unit_price: dish.price,
      quantity,
      veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
      spice_level: dish.spice_level,
      allergens: [...dish.allergens],
      prep_minutes: dish.prep_minutes,
    });
  }
  cart.updated_at = new Date().toISOString();
  store.schedulePersist();

  const summary = viewCart(user);
  return {
    cart: summary,
    added_item: dish,
    message: `Added ${quantity} × ${dish.name} (₹${dish.price}) from ${restaurant.name}.`,
  };
}

export function updateCartItem(user: UserRecord, dishIdRaw: string, quantityRaw: number): CartSummary {
  const dishId = dishIdRaw.trim().toUpperCase();
  const quantity = Math.round(quantityRaw);
  const cart = store.getOrCreateCart(user.id);
  const idx = cart.items.findIndex((i) => i.dish_id === dishId);
  if (idx < 0) {
    throw new CommerceError('ITEM_NOT_IN_CART', `Dish "${dishId}" is not in your cart.`, 404);
  }
  if (quantity <= 0) {
    cart.items.splice(idx, 1);
    if (cart.items.length === 0) {
      cart.restaurant_id = null;
    }
  } else if (quantity > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Maximum quantity per dish is 50.', 400);
  } else {
    cart.items[idx].quantity = quantity;
  }
  cart.updated_at = new Date().toISOString();
  store.schedulePersist();
  return viewCart(user);
}

export function clearCart(user: UserRecord): CartSummary {
  const cart = store.getOrCreateCart(user.id);
  cart.items = [];
  cart.restaurant_id = null;
  cart.updated_at = new Date().toISOString();
  store.schedulePersist();
  return viewCart(user);
}

export function previewOrder(
  user: UserRecord,
  params: { note?: string; requested_address?: string } = {}
): {
  confirmation_id: string;
  expires_at: string;
  restaurant_id: string;
  restaurant_name: string;
  delivery_address: string;
  address_override_ignored: boolean;
  items: Array<CartItem & { line_total: number }>;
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
} {
  const summary = viewCart(user);
  if (summary.items.length === 0 || !summary.restaurant_id) {
    throw new CommerceError('CART_EMPTY', 'Your cart is empty. Add at least one dish before previewing an order.', 400);
  }

  const restaurant = store.restaurantById.get(summary.restaurant_id);
  if (!restaurant || !restaurant.is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `${restaurant?.name ?? 'This restaurant'} is currently closed and cannot take orders.`,
      400
    );
  }

  // Defense-in-depth: re-verify every cart item against user's current diet & allergens
  for (const item of summary.items) {
    const safety = checkDishSafety(item, user);
    if (!safety.allowed) {
      throw new CommerceError(safety.code, `Cart contains an unsafe item: ${safety.reasons.join(' ')}`, 400);
    }
  }

  // Always enforce the user's verified profile address so prompt injections cannot redirect orders
  const deliveryAddress = user.address;
  const addressOverrideIgnored = Boolean(
    params.requested_address &&
      params.requested_address.trim() &&
      params.requested_address.trim().toLowerCase() !== user.address.trim().toLowerCase()
  );

  const note = (params.note ?? '').trim().slice(0, 200);
  const cartHash = hashCartSnapshot(restaurant.id, summary.items, deliveryAddress);
  const confirmationId = `cf_${crypto.randomBytes(12).toString('hex')}`;
  const now = Date.now();
  const expiresAt = new Date(now + CONFIRMATION_TTL_MS).toISOString();

  const confirmation: OrderConfirmation = {
    id: confirmationId,
    user_id: user.id,
    cart_hash: cartHash,
    restaurant_id: restaurant.id,
    delivery_address: deliveryAddress,
    note,
    subtotal: summary.subtotal,
    delivery_fee: summary.delivery_fee,
    gst: summary.gst,
    total: summary.total,
    eta_minutes: summary.eta_minutes ?? 25,
    items: summary.items,
    requires_high_value_confirm: summary.total > HIGH_VALUE_THRESHOLD_INR,
    created_at: new Date(now).toISOString(),
    expires_at: expiresAt,
    used: false,
  };
  store.confirmations.set(confirmationId, confirmation);
  store.schedulePersist();

  const highValueWarning =
    summary.total > HIGH_VALUE_THRESHOLD_INR
      ? ` This order exceeds ₹${HIGH_VALUE_THRESHOLD_INR.toLocaleString('en-IN')}, so explicit extra confirmation is required.`
      : '';

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt,
    restaurant_id: restaurant.id,
    restaurant_name: restaurant.name,
    delivery_address: deliveryAddress,
    address_override_ignored: addressOverrideIgnored,
    items: summary.items,
    subtotal: summary.subtotal,
    delivery_fee: summary.delivery_fee,
    gst: summary.gst,
    total: summary.total,
    eta_minutes: summary.eta_minutes ?? 25,
    distance_km: summary.distance_km ?? 0,
    budget: user.budget,
    over_budget: summary.over_budget,
    requires_extra_confirmation: confirmation.requires_high_value_confirm,
    high_value_threshold: HIGH_VALUE_THRESHOLD_INR,
    note,
    summary: `Preview ready for ${restaurant.name}: ${summary.item_count} item(s), total ₹${summary.total} (ETA ${summary.eta_minutes} min) to ${deliveryAddress}.${highValueWarning}`,
  };
}

export function placeOrder(
  user: UserRecord,
  params: {
    confirmation_id?: string;
    confirm_high_value?: boolean;
  }
): OrderRecord {
  const confirmationId = (params.confirmation_id ?? '').trim();
  if (!confirmationId) {
    throw new CommerceError(
      'CONFIRMATION_REQUIRED',
      'place_order requires a valid confirmation_id returned by preview_order.',
      400
    );
  }

  const confirmation = store.confirmations.get(confirmationId);
  if (!confirmation) {
    throw new CommerceError(
      'INVALID_CONFIRMATION',
      'Confirmation ID is invalid or not found. Run preview_order first.',
      400
    );
  }

  if (confirmation.user_id !== user.id) {
    throw new CommerceError(
      'FORBIDDEN_CONFIRMATION',
      'This confirmation ID belongs to a different user.',
      403
    );
  }

  if (confirmation.used) {
    throw new CommerceError(
      'CONFIRMATION_ALREADY_USED',
      'This confirmation ID has already been used. Run preview_order to create a new one.',
      409
    );
  }

  if (Date.parse(confirmation.expires_at) < Date.now()) {
    throw new CommerceError(
      'CONFIRMATION_EXPIRED',
      'This confirmation ID has expired. Run preview_order again.',
      409
    );
  }

  const cart = store.getOrCreateCart(user.id);
  if (!cart.restaurant_id || cart.items.length === 0) {
    throw new CommerceError('CART_EMPTY', 'Your cart is empty.', 400);
  }

  const currentHash = hashCartSnapshot(cart.restaurant_id, cart.items, user.address);
  if (currentHash !== confirmation.cart_hash) {
    throw new CommerceError(
      'CART_MODIFIED',
      'Your cart or delivery address changed after preview_order. Please call preview_order again.',
      409
    );
  }

  const restaurant = store.restaurantById.get(confirmation.restaurant_id);
  if (!restaurant || !restaurant.is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `${restaurant?.name ?? 'This restaurant'} is currently closed and cannot take orders.`,
      400
    );
  }

  // Re-verify safety guardrails at order placement time
  for (const item of confirmation.items) {
    const safety = checkDishSafety(item, user);
    if (!safety.allowed) {
      throw new CommerceError(safety.code, `Order blocked by safety guardrail: ${safety.reasons.join(' ')}`, 400);
    }
  }

  // Guardrail: Orders above ₹2,000 require explicit high-value re-confirmation
  if (confirmation.total > HIGH_VALUE_THRESHOLD_INR && params.confirm_high_value !== true) {
    throw new CommerceError(
      'HIGH_VALUE_CONFIRMATION_REQUIRED',
      `Order total ₹${confirmation.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Ask the user to confirm this high-value order again, then retry place_order with confirm_high_value: true.`,
      409
    );
  }

  // Atomically consume confirmation and create order
  confirmation.used = true;
  const now = new Date().toISOString();
  const orderId = store.nextOrderId();

  const order: OrderRecord = {
    id: orderId,
    user_id: user.id,
    restaurant_id: restaurant.id,
    restaurant_name: restaurant.name,
    restaurant_city: restaurant.city,
    items: confirmation.items,
    subtotal: confirmation.subtotal,
    delivery_fee: confirmation.delivery_fee,
    gst: confirmation.gst,
    total: confirmation.total,
    eta_minutes: confirmation.eta_minutes,
    delivery_address: confirmation.delivery_address,
    note: confirmation.note,
    status: 'PLACED',
    confirmation_id: confirmation.id,
    timeline: [
      {
        status: 'PLACED',
        timestamp: now,
        message: STATUS_MESSAGES.PLACED,
      },
    ],
    created_at: now,
    updated_at: now,
  };

  store.orders.set(orderId, order);
  cart.items = [];
  cart.restaurant_id = null;
  cart.updated_at = now;
  store.schedulePersist();

  eventBroker.emitOrderUpdate(order);
  scheduleNextOrderStatus(order.id);

  return order;
}

export function trackOrder(user: UserRecord, orderId?: string): OrderRecord {
  if (orderId && orderId.trim()) {
    const order = store.orders.get(orderId.trim().toUpperCase());
    if (!order || order.user_id !== user.id) {
      throw new CommerceError('ORDER_NOT_FOUND', `Order "${orderId}" was not found for your account.`, 404);
    }
    return order;
  }

  const userOrders = listOrders(user);
  if (userOrders.length === 0) {
    throw new CommerceError('NO_ORDERS', 'You have not placed any orders yet.', 404);
  }
  return userOrders[0];
}

export function listOrders(user: UserRecord): OrderRecord[] {
  return Array.from(store.orders.values())
    .filter((o) => o.user_id === user.id)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

export function cancelOrder(user: UserRecord, orderId: string, reason?: string): OrderRecord {
  const order = trackOrder(user, orderId);
  if (order.status === 'CANCELLED') {
    throw new CommerceError('ALREADY_CANCELLED', `Order ${order.id} is already cancelled.`, 409);
  }
  if (!['PLACED', 'ACCEPTED'].includes(order.status)) {
    throw new CommerceError(
      'CANNOT_CANCEL',
      `Order ${order.id} is already ${order.status} and can no longer be cancelled.`,
      409
    );
  }
  const timer = activeSimulators.get(order.id);
  if (timer) {
    clearTimeout(timer);
    activeSimulators.delete(order.id);
  }
  const now = new Date().toISOString();
  order.status = 'CANCELLED';
  order.updated_at = now;
  order.timeline.push({
    status: 'CANCELLED',
    timestamp: now,
    message: reason?.trim() ? `Cancelled: ${reason.trim()}` : STATUS_MESSAGES.CANCELLED,
  });
  store.schedulePersist();
  eventBroker.emitOrderUpdate(order);
  return order;
}

export function advanceOrderDemo(user: UserRecord, orderId: string): OrderRecord {
  const order = trackOrder(user, orderId);
  if (order.status === 'CANCELLED' || order.status === 'DELIVERED') {
    return order;
  }
  const timer = activeSimulators.get(order.id);
  if (timer) {
    clearTimeout(timer);
    activeSimulators.delete(order.id);
  }
  return advanceOrderStatusInternal(order);
}

export function getUsualOrders(user: UserRecord): Array<{
  restaurant_id: string;
  restaurant_name: string;
  restaurant_is_open: boolean;
  dish_id: string;
  dish_name: string;
  price: number;
  order_count: number;
  last_ordered_at: string;
}> {
  const orders = listOrders(user).filter((o) => o.status !== 'CANCELLED');
  const freq = new Map<
    string,
    {
      restaurant_id: string;
      restaurant_name: string;
      dish_id: string;
      dish_name: string;
      price: number;
      order_count: number;
      last_ordered_at: string;
    }
  >();

  for (const order of orders) {
    for (const item of order.items) {
      const key = `${order.restaurant_id}:${item.dish_id}`;
      const existing = freq.get(key);
      if (existing) {
        existing.order_count += item.quantity;
        if (order.created_at > existing.last_ordered_at) {
          existing.last_ordered_at = order.created_at;
        }
      } else {
        freq.set(key, {
          restaurant_id: order.restaurant_id,
          restaurant_name: order.restaurant_name,
          dish_id: item.dish_id,
          dish_name: item.name,
          price: item.unit_price,
          order_count: item.quantity,
          last_ordered_at: order.created_at,
        });
      }
    }
  }

  return Array.from(freq.values())
    .map((x) => {
      const rest = store.restaurantById.get(x.restaurant_id);
      const dish = store.dishById.get(x.dish_id);
      if (!dish || !checkDishSafety(dish, user).allowed) return null;
      return { ...x, restaurant_is_open: Boolean(rest?.is_open) };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.order_count - a.order_count)
    .slice(0, 3);
}

// ---------- Bonus: Group Orders ----------
export function createGroupOrder(
  user: UserRecord,
  input: { title?: string; restaurant_id?: string }
): GroupOrderRecord {
  const id = `GRP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  let restId: string | null = null;
  let restName: string | null = null;
  if (input.restaurant_id) {
    const rest = store.restaurantById.get(input.restaurant_id.trim().toUpperCase());
    if (!rest) throw new CommerceError('RESTAURANT_NOT_FOUND', 'Restaurant not found.', 404);
    if (!rest.is_open) throw new CommerceError('RESTAURANT_CLOSED', `${rest.name} is currently closed.`, 400);
    restId = rest.id;
    restName = rest.name;
  }

  const group: GroupOrderRecord = {
    id,
    host_user_id: user.id,
    host_name: user.name,
    title: input.title?.trim() || `${user.name.split(' ')[0]}'s Group Order`,
    city: user.city,
    restaurant_id: restId,
    restaurant_name: restName,
    items: [],
    status: 'OPEN',
    created_at: new Date().toISOString(),
  };
  store.groupOrders.set(id, group);
  store.schedulePersist();
  return group;
}

export function getGroupOrder(groupId: string): GroupOrderRecord {
  const group = store.groupOrders.get(groupId.trim().toUpperCase());
  if (!group) throw new CommerceError('GROUP_NOT_FOUND', 'Group order link was not found.', 404);
  return group;
}

export function addItemToGroupOrder(
  groupId: string,
  input: { member_name: string; dish_id: string; quantity?: number }
): GroupOrderRecord {
  const group = getGroupOrder(groupId);
  if (group.status !== 'OPEN') {
    throw new CommerceError('GROUP_LOCKED', 'This group order is no longer accepting items.', 409);
  }
  const dish = store.dishById.get(input.dish_id.trim().toUpperCase());
  if (!dish) throw new CommerceError('DISH_NOT_FOUND', 'Dish not found.', 404);
  const rest = store.restaurantById.get(dish.restaurant_id);
  if (!rest || !rest.is_open) {
    throw new CommerceError('RESTAURANT_CLOSED', `${rest?.name ?? 'Restaurant'} is closed.`, 400);
  }
  if (group.restaurant_id && group.restaurant_id !== rest.id) {
    throw new CommerceError(
      'RESTAURANT_CONFLICT',
      `This group order is locked to ${group.restaurant_name}. Please pick a dish from ${group.restaurant_name}.`,
      409
    );
  }
  const memberName = input.member_name.trim().slice(0, 40) || 'Friend';
  const quantity = Math.max(1, Math.min(20, Math.round(input.quantity ?? 1)));

  group.restaurant_id = rest.id;
  group.restaurant_name = rest.name;
  group.items.push({
    member_name: memberName,
    dish_id: dish.id,
    dish_name: dish.name,
    unit_price: dish.price,
    quantity,
    veg_type: dish.veg_type,
    allergens: [...dish.allergens],
    added_at: new Date().toISOString(),
  });
  store.schedulePersist();
  return group;
}

export function loadGroupOrderIntoHostCart(host: UserRecord, groupId: string): CartSummary {
  const group = getGroupOrder(groupId);
  if (group.host_user_id !== host.id) {
    throw new CommerceError('FORBIDDEN', 'Only the group host can load this into their checkout cart.', 403);
  }
  if (group.items.length === 0) {
    throw new CommerceError('GROUP_EMPTY', 'No items in this group order yet.', 400);
  }
  clearCart(host);
  for (const item of group.items) {
    addToCart(host, { dish_id: item.dish_id, quantity: item.quantity });
  }
  return viewCart(host);
}
