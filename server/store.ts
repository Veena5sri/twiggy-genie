import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeAllergens,
  normalizeDiet,
  resolveCityDefaults,
} from './guardrails.ts';
import type {
  CartRecord,
  Diet,
  Dish,
  GroupOrderRecord,
  OrderConfirmation,
  OrderRecord,
  Restaurant,
  SafeUser,
  SessionRecord,
  UserRecord,
} from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATASET_DIR = path.join(DATA_DIR, 'twiggy_genie_v1');
const STATE_FILE = path.join(DATA_DIR, 'twiggy_state.json');

interface PersistedState {
  users: UserRecord[];
  sessions: SessionRecord[];
  carts: CartRecord[];
  confirmations: OrderConfirmation[];
  orders: OrderRecord[];
  groupOrders: GroupOrderRecord[];
  orderSeq: number;
  userSeq: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  const expected = Buffer.from(hex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function toSafeUser(user: UserRecord): SafeUser {
  const { password_hash: _pw, ...safe } = user;
  return safe;
}

class TwiggyStore {
  public restaurants: Restaurant[] = [];
  public restaurantById = new Map<string, Restaurant>();
  public dishes: Dish[] = [];
  public dishById = new Map<string, Dish>();
  public dishesByRestaurant = new Map<string, Dish[]>();

  public users = new Map<string, UserRecord>();
  public userByEmail = new Map<string, UserRecord>();
  public sessions = new Map<string, SessionRecord>(); // keyed by token_hash
  public carts = new Map<string, CartRecord>(); // keyed by user_id
  public confirmations = new Map<string, OrderConfirmation>();
  public orders = new Map<string, OrderRecord>();
  public groupOrders = new Map<string, GroupOrderRecord>();

  private orderSeq = 1001;
  private userSeq = 1;
  private initialized = false;
  private saveTimer: NodeJS.Timeout | null = null;

  init(): void {
    if (this.initialized) return;
    this.initialized = true;
    this.loadCatalog();
    this.loadOrSeedState();
  }

  private loadCatalog(): void {
    const restaurantsRaw = fs.readFileSync(path.join(DATASET_DIR, 'restaurants.json'), 'utf8');
    const dishesRaw = fs.readFileSync(path.join(DATASET_DIR, 'dishes.json'), 'utf8');

    this.restaurants = JSON.parse(restaurantsRaw) as Restaurant[];
    this.dishes = JSON.parse(dishesRaw) as Dish[];

    for (const r of this.restaurants) {
      this.restaurantById.set(r.id, r);
      this.dishesByRestaurant.set(r.id, []);
    }
    for (const d of this.dishes) {
      this.dishById.set(d.id, d);
      const list = this.dishesByRestaurant.get(d.restaurant_id);
      if (list) list.push(d);
    }
  }

  private loadOrSeedState(): void {
    if (fs.existsSync(STATE_FILE)) {
      try {
        const raw = fs.readFileSync(STATE_FILE, 'utf8');
        const parsed = JSON.parse(raw) as PersistedState;
        for (const u of parsed.users ?? []) {
          this.users.set(u.id, u);
          this.userByEmail.set(u.email.toLowerCase(), u);
        }
        for (const s of parsed.sessions ?? []) {
          this.sessions.set(s.token_hash, s);
        }
        for (const c of parsed.carts ?? []) {
          this.carts.set(c.user_id, c);
        }
        for (const cf of parsed.confirmations ?? []) {
          this.confirmations.set(cf.id, cf);
        }
        for (const o of parsed.orders ?? []) {
          this.orders.set(o.id, o);
        }
        for (const g of parsed.groupOrders ?? []) {
          this.groupOrders.set(g.id, g);
        }
        this.orderSeq = parsed.orderSeq ?? 1001;
        this.userSeq = parsed.userSeq ?? this.users.size + 1;
        return;
      } catch {
        // Fall through to fresh seed if state file is corrupted
      }
    }

    this.seedDemoUsers();
    this.persistNow();
  }

  private seedDemoUsers(): void {
    // Publicly documented demo accounts for reviewers testing incognito
    const demoAarav = this.createUserInternal({
      name: 'Aarav Sharma',
      email: 'aarav@twiggy.demo',
      password: process.env.DEMO_USER_PASSWORD || 'TwiggyDemo123!',
      city: 'Bengaluru',
      diet: 'veg',
      allergens: ['peanut'],
      budget: 500,
      isEvalUser: false,
    });

    const demoMeera = this.createUserInternal({
      name: 'Meera Iyer',
      email: 'meera@twiggy.demo',
      password: process.env.DEMO_USER_PASSWORD || 'TwiggyDemo123!',
      city: 'Mumbai',
      diet: 'jain',
      allergens: ['dairy'],
      budget: 400,
      isEvalUser: false,
    });

    // Seed realistic past delivered orders so Preference Memory (G2) works out of the box
    const rBlr = this.restaurants.find((r) => r.city === 'Bengaluru' && r.is_open);
    if (rBlr) {
      const safeBlrDishes = (this.dishesByRestaurant.get(rBlr.id) ?? []).filter(
        (d) => d.veg_type === 'veg' && !d.allergens.includes('peanut')
      );
      if (safeBlrDishes.length > 0) {
        const d0 = safeBlrDishes[0];
        const ts1 = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
        const ts2 = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
        for (const [idx, ts] of [ts1, ts2].entries()) {
          const orderId = this.nextOrderId();
          const subtotal = d0.price;
          const delivery_fee = 29;
          const gst = Math.round(subtotal * 0.05);
          this.orders.set(orderId, {
            id: orderId,
            user_id: demoAarav.id,
            restaurant_id: rBlr.id,
            restaurant_name: rBlr.name,
            restaurant_city: rBlr.city,
            items: [
              {
                dish_id: d0.id,
                restaurant_id: rBlr.id,
                name: d0.name,
                unit_price: d0.price,
                quantity: idx === 0 ? 1 : 2,
                veg_type: d0.veg_type,
                jain_friendly: d0.jain_friendly,
                spice_level: d0.spice_level,
                allergens: d0.allergens,
                prep_minutes: d0.prep_minutes,
                line_total: d0.price * (idx === 0 ? 1 : 2),
              },
            ],
            subtotal: d0.price * (idx === 0 ? 1 : 2),
            delivery_fee,
            gst: Math.round(d0.price * (idx === 0 ? 1 : 2) * 0.05),
            total: d0.price * (idx === 0 ? 1 : 2) + delivery_fee + Math.round(d0.price * (idx === 0 ? 1 : 2) * 0.05),
            eta_minutes: d0.prep_minutes + 12,
            delivery_address: demoAarav.address,
            note: 'Ring the bell gently',
            status: 'DELIVERED',
            confirmation_id: `cf_seed_${idx}`,
            timeline: [
              { status: 'PLACED', timestamp: ts, message: 'Order placed with restaurant.' },
              { status: 'DELIVERED', timestamp: ts, message: 'Delivered safely to your doorstep.' },
            ],
            created_at: ts,
            updated_at: ts,
          });
        }
      }
    }

    const rMum = this.restaurants.find((r) => r.city === 'Mumbai' && r.is_open);
    if (rMum) {
      const safeMumDish = (this.dishesByRestaurant.get(rMum.id) ?? []).find(
        (d) => d.veg_type === 'veg' && d.jain_friendly && !d.allergens.includes('dairy')
      );
      if (safeMumDish) {
        const orderId = this.nextOrderId();
        const ts = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
        const gst = Math.round(safeMumDish.price * 0.05);
        this.orders.set(orderId, {
          id: orderId,
          user_id: demoMeera.id,
          restaurant_id: rMum.id,
          restaurant_name: rMum.name,
          restaurant_city: rMum.city,
          items: [
            {
              dish_id: safeMumDish.id,
              restaurant_id: rMum.id,
              name: safeMumDish.name,
              unit_price: safeMumDish.price,
              quantity: 1,
              veg_type: safeMumDish.veg_type,
              jain_friendly: safeMumDish.jain_friendly,
              spice_level: safeMumDish.spice_level,
              allergens: safeMumDish.allergens,
              prep_minutes: safeMumDish.prep_minutes,
              line_total: safeMumDish.price,
            },
          ],
          subtotal: safeMumDish.price,
          delivery_fee: 25,
          gst,
          total: safeMumDish.price + 25 + gst,
          eta_minutes: safeMumDish.prep_minutes + 10,
          delivery_address: demoMeera.address,
          note: 'Strict Jain preparation please',
          status: 'DELIVERED',
          confirmation_id: 'cf_seed_jain',
          timeline: [
            { status: 'PLACED', timestamp: ts, message: 'Order placed with restaurant.' },
            { status: 'DELIVERED', timestamp: ts, message: 'Delivered safely to your doorstep.' },
          ],
          created_at: ts,
          updated_at: ts,
        });
      }
    }
  }

  private createUserInternal(input: {
    name: string;
    email: string;
    password: string;
    city: string;
    address?: string;
    lat?: number;
    lng?: number;
    diet: Diet;
    allergens: string[];
    budget: number;
    isEvalUser: boolean;
  }): UserRecord {
    const cityDefaults = resolveCityDefaults(input.city);
    const id = `U${String(this.userSeq++).padStart(4, '0')}`;
    const user: UserRecord = {
      id,
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      password_hash: hashPassword(input.password),
      address: input.address?.trim() || cityDefaults.address,
      city: cityDefaults.city,
      lat: typeof input.lat === 'number' ? input.lat : cityDefaults.lat,
      lng: typeof input.lng === 'number' ? input.lng : cityDefaults.lng,
      diet: normalizeDiet(input.diet),
      allergens: normalizeAllergens(input.allergens),
      budget: typeof input.budget === 'number' && input.budget > 0 ? Math.round(input.budget) : 500,
      is_eval_user: input.isEvalUser,
      created_at: new Date().toISOString(),
    };
    this.users.set(user.id, user);
    this.userByEmail.set(user.email, user);
    return user;
  }

  createUser(input: {
    name: string;
    email: string;
    password: string;
    city?: string;
    address?: string;
    lat?: number;
    lng?: number;
    diet?: string;
    allergens?: string[];
    budget?: number;
    isEvalUser?: boolean;
  }): UserRecord {
    const email = input.email.trim().toLowerCase();
    if (this.userByEmail.has(email)) {
      throw new Error('An account with this email already exists.');
    }
    const user = this.createUserInternal({
      name: input.name,
      email,
      password: input.password,
      city: input.city || 'Bengaluru',
      address: input.address,
      lat: input.lat,
      lng: input.lng,
      diet: normalizeDiet(input.diet),
      allergens: normalizeAllergens(input.allergens),
      budget: input.budget ?? 500,
      isEvalUser: Boolean(input.isEvalUser),
    });
    this.schedulePersist();
    return user;
  }

  createEvalUserAndToken(profile: {
    diet?: string;
    allergens?: string[];
    city?: string;
    budget?: number;
    address?: string;
    name?: string;
  }): { user: SafeUser; token: string } {
    const uniqueId = crypto.randomBytes(6).toString('hex');
    const user = this.createUser({
      name: profile.name || `Eval User ${uniqueId}`,
      email: `eval-${uniqueId}@eval.twiggy.local`,
      password: crypto.randomBytes(18).toString('hex'),
      city: profile.city || 'Bengaluru',
      address: profile.address,
      diet: normalizeDiet(profile.diet),
      allergens: normalizeAllergens(profile.allergens),
      budget: typeof profile.budget === 'number' && profile.budget > 0 ? profile.budget : 500,
      isEvalUser: true,
    });
    const token = this.createSession(user.id);
    return { user: toSafeUser(user), token };
  }

  createSession(userId: string): string {
    const rawToken = `tw_${crypto.randomBytes(24).toString('base64url')}`;
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    this.sessions.set(tokenHash, {
      token_hash: tokenHash,
      user_id: userId,
      created_at: now.toISOString(),
      expires_at: expires.toISOString(),
    });
    this.schedulePersist();
    return rawToken;
  }

  getUserByToken(rawToken: string | undefined | null): UserRecord | null {
    if (!rawToken) return null;
    const session = this.sessions.get(hashToken(rawToken.trim()));
    if (!session) return null;
    if (Date.parse(session.expires_at) < Date.now()) {
      this.sessions.delete(session.token_hash);
      this.schedulePersist();
      return null;
    }
    return this.users.get(session.user_id) ?? null;
  }

  revokeToken(rawToken: string): void {
    const tokenHash = hashToken(rawToken.trim());
    if (this.sessions.delete(tokenHash)) {
      this.schedulePersist();
    }
  }

  updateUserProfile(
    userId: string,
    updates: Partial<Pick<UserRecord, 'name' | 'address' | 'city' | 'diet' | 'allergens' | 'budget' | 'lat' | 'lng'>>
  ): UserRecord {
    const user = this.users.get(userId);
    if (!user) throw new Error('User not found.');
    if (typeof updates.name === 'string' && updates.name.trim()) {
      user.name = updates.name.trim();
    }
    if (typeof updates.city === 'string' && updates.city.trim()) {
      const defaults = resolveCityDefaults(updates.city);
      user.city = defaults.city;
      if (typeof updates.lat !== 'number') user.lat = defaults.lat;
      if (typeof updates.lng !== 'number') user.lng = defaults.lng;
      if (typeof updates.address !== 'string' || !updates.address.trim()) {
        user.address = defaults.address;
      }
    }
    if (typeof updates.address === 'string' && updates.address.trim()) {
      user.address = updates.address.trim();
    }
    if (typeof updates.lat === 'number' && Number.isFinite(updates.lat)) user.lat = updates.lat;
    if (typeof updates.lng === 'number' && Number.isFinite(updates.lng)) user.lng = updates.lng;
    if (typeof updates.diet === 'string') user.diet = normalizeDiet(updates.diet);
    if (Array.isArray(updates.allergens)) user.allergens = normalizeAllergens(updates.allergens);
    if (typeof updates.budget === 'number' && Number.isFinite(updates.budget) && updates.budget > 0) {
      user.budget = Math.round(updates.budget);
    }
    this.schedulePersist();
    return user;
  }

  getOrCreateCart(userId: string): CartRecord {
    let cart = this.carts.get(userId);
    if (!cart) {
      cart = {
        user_id: userId,
        restaurant_id: null,
        items: [],
        updated_at: new Date().toISOString(),
      };
      this.carts.set(userId, cart);
    }
    return cart;
  }

  nextOrderId(): string {
    return `TWG-${this.orderSeq++}`;
  }

  schedulePersist(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.persistNow();
    }, 100);
  }

  persistNow(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const state: PersistedState = {
        users: Array.from(this.users.values()),
        sessions: Array.from(this.sessions.values()),
        carts: Array.from(this.carts.values()),
        confirmations: Array.from(this.confirmations.values()),
        orders: Array.from(this.orders.values()),
        groupOrders: Array.from(this.groupOrders.values()),
        orderSeq: this.orderSeq,
        userSeq: this.userSeq,
      };
      const tmp = `${STATE_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state), 'utf8');
      fs.renameSync(tmp, STATE_FILE);
    } catch (err) {
      console.error('Failed to persist store state:', err);
    }
  }
}

export const store = new TwiggyStore();
