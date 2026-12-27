import { AlertTriangle, Minus, Plus, ShieldCheck, ShoppingBag, Trash2 } from 'lucide-react';
import type { CartSummary, OrderPreview, SafeUser } from '../types';

interface CartPanelProps {
  user: SafeUser | null;
  cart: CartSummary | null;
  preview: OrderPreview | null;
  busy: boolean;
  onUpdateQty: (dishId: string, quantity: number) => void;
  onClearCart: () => void;
  onPreviewOrder: () => void;
  onConfirmOrder: (confirmationId: string, confirmHighValue: boolean) => void;
  onEditProfile: () => void;
  onOpenAuth: () => void;
}

export function CartPanel({
  user,
  cart,
  preview,
  busy,
  onUpdateQty,
  onClearCart,
  onPreviewOrder,
  onConfirmOrder,
  onEditProfile,
  onOpenAuth,
}: CartPanelProps) {
  return (
    <aside className="flex flex-col h-full bg-[#FFFFFF] border-l border-[#E7E4DD]">
      {/* Guardrail Profile Strip */}
      <div className="border-b border-[#E7E4DD] px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-[#141413]">Live Cart</h2>
          {user && (
            <button
              type="button"
              onClick={onEditProfile}
              className="text-xs font-medium text-[#C8431A] hover:underline cursor-pointer whitespace-nowrap"
            >
              Edit profile
            </button>
          )}
        </div>
        {user ? (
          <div className="mt-1.5 text-xs text-[#5C5A55] leading-relaxed">
            <span>{user.city}</span>
            <span aria-hidden="true"> · </span>
            <span className="capitalize">{user.diet}</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums">Budget ₹{user.budget}</span>
            <div className="mt-0.5 text-[#5C5A55]">
              Blocked allergens:{' '}
              <span className="text-[#141413] font-medium">
                {user.allergens.length > 0 ? user.allergens.map((a) => a.replace('_', ' ')).join(', ') : 'none'}
              </span>
            </div>
          </div>
        ) : (
          <p className="mt-1 text-xs text-[#5C5A55]">
            Sign in to activate personal diet, allergen, and budget guardrails.
          </p>
        )}
      </div>

      {/* Items */}
      <div className="flex-1 overflow-y-auto px-5 py-4">
        {!user ? (
          <div className="flex h-full flex-col items-center justify-center text-center py-12">
            <ShoppingBag className="h-8 w-8 text-[#C7C1B5] mb-3" />
            <p className="text-sm font-medium text-[#141413]">Sign in to start ordering</p>
            <p className="mt-1 text-xs text-[#5C5A55] max-w-[220px]">
              Your cart and safety rules are isolated per account.
            </p>
            <button
              type="button"
              onClick={onOpenAuth}
              className="mt-4 rounded-lg bg-[#C8431A] px-4 py-2 text-xs font-medium text-white hover:bg-[#AE3814] cursor-pointer"
            >
              Sign in or try demo
            </button>
          </div>
        ) : !cart || cart.items.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center py-12">
            <ShoppingBag className="h-8 w-8 text-[#C7C1B5] mb-3" />
            <p className="text-sm font-medium text-[#141413]">Your cart is empty</p>
            <p className="mt-1 text-xs text-[#5C5A55] max-w-[220px]">
              Ask Genie for a meal or add safe dishes from any restaurant menu.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E7E4DD]">
              <div>
                <p className="text-sm font-semibold text-[#141413]">{cart.restaurant_name}</p>
                <p className="text-xs text-[#5C5A55] tabular-nums">
                  {cart.restaurant_city} · ETA {cart.eta_minutes} min · {cart.distance_km} km
                </p>
              </div>
              <button
                type="button"
                onClick={onClearCart}
                disabled={busy}
                aria-label="Clear cart"
                className="rounded p-1.5 text-[#5C5A55] hover:bg-[#EFECE6] hover:text-[#C8431A] cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            <div className="divide-y divide-[#EFECE6]">
              {cart.items.map((item) => (
                <div key={item.dish_id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-[#141413] truncate">{item.name}</p>
                    <p className="text-xs text-[#5C5A55] font-mono tabular-nums">
                      ₹{item.unit_price} · {item.veg_type === 'veg' ? 'Veg' : item.veg_type === 'egg' ? 'Egg' : 'Non-veg'}
                      {item.jain_friendly ? ' · Jain' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex items-center rounded-md border border-[#E7E4DD] bg-[#F8F7F4]">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                        aria-label={`Decrease quantity of ${item.name}`}
                        className="p-1.5 text-[#5C5A55] hover:text-[#141413] cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-medium text-[#141413] tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                        aria-label={`Increase quantity of ${item.name}`}
                        className="p-1.5 text-[#5C5A55] hover:text-[#141413] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="w-12 text-right font-mono text-xs font-medium text-[#141413] tabular-nums">
                      ₹{item.line_total}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {cart.safety_verified && (
              <div className="flex items-center gap-2 text-xs text-[#1B6B4A] pt-1">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>Every item passes your diet and allergen rules.</span>
              </div>
            )}

            {cart.requires_high_value_confirm && (
              <div className="flex items-start gap-2 rounded-lg border border-[#C8431A]/35 bg-[#C8431A]/5 p-3 text-xs text-[#9C3110]">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Total exceeds ₹{cart.high_value_threshold.toLocaleString('en-IN')}. You will be asked to confirm twice before placing this order.
                </span>
              </div>
            )}

            {!cart.requires_high_value_confirm && cart.over_budget && (
              <p className="text-xs text-[#9C3110]">
                Note: This total is above your default ₹{cart.budget} budget.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Footer Totals + Actions */}
      {user && cart && cart.items.length > 0 && (
        <div className="border-t border-[#E7E4DD] bg-[#F8F7F4]/70 px-5 py-4 space-y-3">
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-[#5C5A55]">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums text-[#141413]">₹{cart.subtotal}</span>
            </div>
            <div className="flex justify-between text-[#5C5A55]">
              <span>Delivery fee ({cart.distance_km ?? 0} km)</span>
              <span className="font-mono tabular-nums text-[#141413]">₹{cart.delivery_fee}</span>
            </div>
            <div className="flex justify-between text-[#5C5A55]">
              <span>GST (5%)</span>
              <span className="font-mono tabular-nums text-[#141413]">₹{cart.gst}</span>
            </div>
            <div className="flex justify-between border-t border-[#E7E4DD] pt-2 text-sm font-semibold text-[#141413]">
              <span>Total</span>
              <span className="font-mono tabular-nums">₹{cart.total}</span>
            </div>
          </div>

          {preview ? (
            <div className="space-y-2">
              <div className="text-[11px] font-mono text-[#5C5A55] truncate">
                ID: {preview.confirmation_id}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => onConfirmOrder(preview.confirmation_id, preview.requires_extra_confirmation)}
                className="w-full rounded-lg bg-[#C8431A] py-2.5 text-sm font-medium text-white hover:bg-[#AE3814] disabled:opacity-60 cursor-pointer transition-colors"
              >
                {preview.requires_extra_confirmation
                  ? `Confirm high-value order · ₹${preview.total}`
                  : `Place order · ₹${preview.total}`}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={onPreviewOrder}
              className="w-full rounded-lg bg-[#141413] py-2.5 text-sm font-medium text-white hover:bg-[#2B2A27] disabled:opacity-60 cursor-pointer transition-colors"
            >
              Preview order
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
