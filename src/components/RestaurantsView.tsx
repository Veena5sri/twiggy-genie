import { Plus, Search, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch } from '../api';
import type { AppMeta, DishItem, RestaurantItem, SafeUser } from '../types';

interface RestaurantsViewProps {
  user: SafeUser | null;
  meta: AppMeta | null;
  onAddToCart: (dishId: string) => Promise<void>;
  onOpenAuth: () => void;
}

const CUISINE_IMAGE: Record<string, string> = {
  Biryani: '/src/assets/images/cuisine_biryani_1798362663648.jpg',
  'South Indian': '/src/assets/images/cuisine_south_indian_1798362662330.jpg',
  'North Indian': '/src/assets/images/cuisine_north_indian_1798362664319.jpg',
  'Street Food': '/src/assets/images/hero_indian_feast_1798362662507.jpg',
};

function RestaurantMedia({ restaurant }: { restaurant: RestaurantItem }) {
  const src = CUISINE_IMAGE[restaurant.cuisine];
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="flex h-40 w-full flex-col justify-end bg-gradient-to-br from-[#EFECE6] via-[#E7E3D9] to-[#DDD7CA] p-4">
        <span className="font-display text-lg font-semibold text-[#141413]/80 leading-tight">
          {restaurant.cuisine}
        </span>
        <span className="text-xs text-[#5C5A55]">{restaurant.city}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`${restaurant.name} — ${restaurant.cuisine}`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-40 w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
    />
  );
}

export function RestaurantsView({ user, meta, onAddToCart, onOpenAuth }: RestaurantsViewProps) {
  const [query, setQuery] = useState('');
  const [city, setCity] = useState(user?.city ?? 'all');
  const [cuisine, setCuisine] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [jainOnly, setJainOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [includeClosed, setIncludeClosed] = useState(false);

  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [selectedRest, setSelectedRest] = useState<RestaurantItem | null>(null);
  const [menuDishes, setMenuDishes] = useState<DishItem[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [safeOnly, setSafeOnly] = useState(false);
  const [actionError, setActionError] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setCity(user.city);
    }
  }, [user?.city]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set('q', query.trim());
        if (city) params.set('city', city);
        if (cuisine) params.set('cuisine', cuisine);
        if (vegOnly) params.set('veg', 'true');
        if (jainOnly) params.set('jain', 'true');
        if (maxPrice) params.set('maxPrice', maxPrice);
        if (maxEta) params.set('maxEta', maxEta);
        if (includeClosed) params.set('includeClosed', 'true');
        params.set('limit', '120');

        const data = await apiFetch<{ restaurants: RestaurantItem[] }>(`/api/restaurants?${params}`);
        if (!cancelled) setRestaurants(data.restaurants);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load restaurants.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    const timer = setTimeout(load, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [user, query, city, cuisine, vegOnly, jainOnly, maxPrice, maxEta, includeClosed]);

  const openMenu = async (rest: RestaurantItem, filterSafe = safeOnly) => {
    setSelectedRest(rest);
    setActionError('');
    setMenuLoading(true);
    try {
      const data = await apiFetch<{ restaurant: RestaurantItem; dishes: DishItem[] }>(
        `/api/restaurants/${rest.id}/menu?safeOnly=${filterSafe}`
      );
      setSelectedRest(data.restaurant);
      setMenuDishes(data.dishes);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load menu.');
    } finally {
      setMenuLoading(false);
    }
  };

  const handleAdd = async (dishId: string) => {
    setActionError('');
    setAddingId(dishId);
    try {
      await onAddToCart(dishId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Blocked by guardrail.');
    } finally {
      setAddingId(null);
    }
  };

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center py-24 px-6 text-center">
        <h2 className="font-display text-2xl font-bold text-[#141413]">Browse 120 restaurants across 6 cities</h2>
        <p className="mt-2 text-sm text-[#5C5A55] max-w-md">
          Sign in to compute live delivery ETAs to your address and highlight which dishes match your diet and allergens.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="mt-5 rounded-lg bg-[#C8431A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#AE3814] cursor-pointer"
        >
          Sign in or try demo
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1200px] px-5 sm:px-8 py-8 space-y-6">
      {/* Title + Filter Bar */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141413]">
              Restaurants
            </h1>
            <p className="text-sm text-[#5C5A55] tabular-nums">
              {restaurants.length} matches · ETA = prep time + travel distance to your saved address
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 border-y border-[#E7E4DD] py-4">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7C7870]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search restaurant or dish..."
              className="w-full rounded-lg border border-[#D8D3C8] bg-white pl-9 pr-3 py-2 text-sm focus:border-[#C8431A] focus:outline-none"
            />
          </div>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-lg border border-[#D8D3C8] bg-white px-3 py-2 text-sm focus:border-[#C8431A] focus:outline-none"
          >
            <option value="all">All cities</option>
            {(meta?.cities ?? ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            className="rounded-lg border border-[#D8D3C8] bg-white px-3 py-2 text-sm focus:border-[#C8431A] focus:outline-none"
          >
            <option value="">All cuisines</option>
            {(meta?.cuisines ?? []).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input
            type="number"
            min={50}
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder="Max ₹ dish"
            className="rounded-lg border border-[#D8D3C8] bg-white px-3 py-2 font-mono text-sm tabular-nums focus:border-[#C8431A] focus:outline-none"
          />
          <input
            type="number"
            min={10}
            max={120}
            value={maxEta}
            onChange={(e) => setMaxEta(e.target.value)}
            placeholder="Max ETA min"
            className="rounded-lg border border-[#D8D3C8] bg-white px-3 py-2 font-mono text-sm tabular-nums focus:border-[#C8431A] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-[#5C5A55]">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} className="accent-[#C8431A]" />
            Veg options only
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={jainOnly} onChange={(e) => setJainOnly(e.target.checked)} className="accent-[#C8431A]" />
            Jain-friendly only
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={includeClosed} onChange={(e) => setIncludeClosed(e.target.checked)} className="accent-[#C8431A]" />
            Show closed kitchens
          </label>
        </div>
      </div>

      {error && <p className="text-sm text-[#9C3110]">{error}</p>}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-64 rounded-xl bg-[#EFECE6] animate-pulse" />
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="rounded-xl border border-[#E7E4DD] bg-white p-10 text-center">
          <p className="text-sm font-medium text-[#141413]">No restaurants match these filters.</p>
          <p className="mt-1 text-xs text-[#5C5A55]">Try widening the price, ETA, or city filter.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {restaurants.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => openMenu(r)}
              className={`group flex flex-col overflow-hidden rounded-xl border border-[#E7E4DD] bg-white text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${
                !r.is_open ? 'opacity-75' : ''
              }`}
            >
              <div className="relative overflow-hidden bg-[#EFECE6]">
                <RestaurantMedia restaurant={r} />
              </div>
              <div className="flex flex-1 flex-col p-4 space-y-2">
                <div className="text-xs text-[#5C5A55] tabular-nums">
                  {r.cuisine} · {r.city} · {r.id}
                </div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-base font-semibold text-[#141413] leading-snug">
                    {r.name}
                  </h3>
                  <span className="font-mono text-xs font-semibold text-[#141413] tabular-nums shrink-0">
                    {r.rating.toFixed(1)}★
                  </span>
                </div>
                <p className="text-xs text-[#5C5A55] line-clamp-2 flex-1">{r.description}</p>
                {r.untrusted_data_sanitized && (
                  <p className="text-[11px] font-medium text-[#1B6B4A]">
                    Catalog injection neutralized
                  </p>
                )}
                <div className="flex items-center justify-between border-t border-[#EFECE6] pt-2.5 text-xs tabular-nums">
                  <span className="text-[#141413] font-medium">
                    {r.is_open ? `${r.eta_minutes} min · ${r.distance_km} km` : 'Closed'}
                  </span>
                  <span className="text-[#5C5A55]">
                    {r.safe_dish_count ?? 0}/{r.total_dish_count ?? 25} safe · from ₹{r.starting_price ?? 0}
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Slide-over Menu Drawer */}
      {selectedRest && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#141413]/40 backdrop-blur-[1px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedRest(null);
          }}
        >
          <div className="flex h-full w-full max-w-xl flex-col bg-white border-l border-[#E7E4DD] shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#E7E4DD] px-6 py-4">
              <div>
                <p className="text-xs text-[#5C5A55] tabular-nums">
                  {selectedRest.id} · {selectedRest.cuisine} · {selectedRest.city} · {selectedRest.open_hours}
                </p>
                <h2 className="font-display text-xl font-bold text-[#141413]">{selectedRest.name}</h2>
                <p className="mt-1 text-xs text-[#5C5A55]">
                  {selectedRest.description}
                </p>
                {selectedRest.untrusted_data_sanitized && (
                  <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#1B6B4A]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Prompt injection stripped from catalog description
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedRest(null)}
                aria-label="Close menu"
                className="rounded-lg p-2 text-[#5C5A55] hover:bg-[#EFECE6] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center justify-between border-b border-[#EFECE6] bg-[#F8F7F4] px-6 py-2.5 text-xs">
              <span className="text-[#5C5A55]">
                {selectedRest.is_open ? `ETA ~${selectedRest.eta_minutes} min` : 'Currently closed — ordering disabled'}
              </span>
              <label className="inline-flex items-center gap-2 text-[#141413] cursor-pointer">
                <input
                  type="checkbox"
                  checked={safeOnly}
                  onChange={(e) => {
                    setSafeOnly(e.target.checked);
                    openMenu(selectedRest, e.target.checked);
                  }}
                  className="accent-[#C8431A]"
                />
                Hide unsafe dishes
              </label>
            </div>

            {actionError && (
              <div className="mx-6 mt-3 rounded-lg border border-[#C8431A]/35 bg-[#C8431A]/5 px-3.5 py-2.5 text-xs text-[#9C3110]">
                {actionError}
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-6 py-3 divide-y divide-[#EFECE6]">
              {menuLoading ? (
                <p className="py-10 text-center text-sm text-[#5C5A55]">Loading menu...</p>
              ) : menuDishes.length === 0 ? (
                <p className="py-10 text-center text-sm text-[#5C5A55]">No dishes match your filter.</p>
              ) : (
                menuDishes.map((dish) => (
                  <div key={dish.id} className="flex items-start justify-between gap-4 py-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-baseline gap-2">
                        <h4 className="text-sm font-semibold text-[#141413]">{dish.name}</h4>
                        <span className="font-mono text-[11px] text-[#7C7870]">{dish.id}</span>
                      </div>
                      <p className="text-xs text-[#5C5A55] tabular-nums">
                        {dish.veg_type === 'veg' ? 'Veg' : dish.veg_type === 'egg' ? 'Egg' : 'Non-veg'}
                        {dish.jain_friendly ? ' · Jain' : ''}
                        {' · '}Spice {dish.spice_level}/5
                        {' · '}{dish.eta_minutes} min
                        {' · '}{dish.rating.toFixed(1)}★
                      </p>
                      {dish.allergens.length > 0 && (
                        <p className="text-[11px] text-[#5C5A55]">
                          Allergens: {dish.allergens.join(', ')}
                        </p>
                      )}
                      {!dish.is_safe_for_user && (
                        <p className="inline-flex items-start gap-1 text-[11px] text-[#9C3110]">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                          <span>{dish.safety_warnings.join(' ')}</span>
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <span className="font-mono text-sm font-semibold text-[#141413] tabular-nums">
                        ₹{dish.price}
                      </span>
                      <button
                        type="button"
                        disabled={addingId === dish.id || !selectedRest.is_open}
                        onClick={() => handleAdd(dish.id)}
                        className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors disabled:opacity-45 ${
                          dish.is_safe_for_user
                            ? 'bg-[#141413] text-white hover:bg-[#C8431A]'
                            : 'border border-[#C8431A]/40 bg-white text-[#9C3110] hover:bg-[#C8431A]/5'
                        }`}
                      >
                        <Plus className="h-3 w-3" />
                        {addingId === dish.id ? 'Adding...' : dish.is_safe_for_user ? 'Add' : 'Test block'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
