import { Copy, FastForward, Users, XCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { apiFetch } from '../api';
import type { GroupOrderRecord, OrderRecord, SafeUser, UsualOrder } from '../types';

interface OrdersViewProps {
  user: SafeUser | null;
  orders: OrderRecord[];
  usuals: UsualOrder[];
  activeGroupId: string | null;
  onRefreshOrders: () => Promise<void>;
  onCartLoaded: () => Promise<void>;
  onReorderUsual: (dishId: string) => void;
  onOpenAuth: () => void;
}

const LIFECYCLE = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export function OrdersView({
  user,
  orders,
  usuals,
  activeGroupId,
  onRefreshOrders,
  onCartLoaded,
  onReorderUsual,
  onOpenAuth,
}: OrdersViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Bonus: Group Orders state
  const [groupTitle, setGroupTitle] = useState('Team Lunch');
  const [groupCodeInput, setGroupCodeInput] = useState(activeGroupId ?? '');
  const [group, setGroup] = useState<GroupOrderRecord | null>(null);
  const [memberName, setMemberName] = useState(user?.name.split(' ')[0] ?? '');
  const [memberDishId, setMemberDishId] = useState('D0001');
  const [groupMsg, setGroupMsg] = useState('');

  const handleAdvance = async (orderId: string) => {
    setBusyId(orderId);
    setError('');
    try {
      await apiFetch(`/api/orders/${orderId}/advance`, { method: 'POST' });
      await onRefreshOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not advance status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (orderId: string) => {
    setBusyId(orderId);
    setError('');
    try {
      await apiFetch(`/api/orders/${orderId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by user' }),
      });
      await onRefreshOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel order.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    setGroupMsg('');
    setError('');
    try {
      const res = await apiFetch<{ group: GroupOrderRecord }>('/api/group-orders', {
        method: 'POST',
        body: JSON.stringify({ title: groupTitle }),
      });
      setGroup(res.group);
      setGroupCodeInput(res.group.id);
      setGroupMsg(`Group link created: share code ${res.group.id} with friends.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group order.');
    }
  };

  const handleJoinGroup = async () => {
    if (!groupCodeInput.trim()) return;
    setGroupMsg('');
    setError('');
    try {
      const res = await apiFetch<{ group: GroupOrderRecord }>(`/api/group-orders/${groupCodeInput.trim()}`);
      setGroup(res.group);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Group order not found.');
    }
  };

  const handleAddGroupItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!group) return;
    setGroupMsg('');
    setError('');
    try {
      const res = await apiFetch<{ group: GroupOrderRecord }>(`/api/group-orders/${group.id}/items`, {
        method: 'POST',
        body: JSON.stringify({
          member_name: memberName || 'Friend',
          dish_id: memberDishId.trim(),
          quantity: 1,
        }),
      });
      setGroup(res.group);
      setGroupMsg('Added dish to group order.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add dish.');
    }
  };

  const handleLoadGroupIntoCart = async () => {
    if (!group) return;
    setError('');
    try {
      await apiFetch(`/api/group-orders/${group.id}/load-cart`, { method: 'POST' });
      await onCartLoaded();
      setGroupMsg('Loaded all group items into your live cart (verified against your guardrails).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load group cart.');
    }
  };

  const copyGroupLink = async () => {
    if (!group) return;
    const url = `${window.location.origin}/?group=${group.id}`;
    await navigator.clipboard.writeText(url).catch(() => {});
    setGroupMsg('Shareable group link copied to clipboard.');
  };

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center py-24 px-6 text-center">
        <h2 className="font-display text-2xl font-bold text-[#141413]">Track orders in real time</h2>
        <p className="mt-2 text-sm text-[#5C5A55] max-w-md">
          Sign in to inspect your order lifecycle, reorder your usuals, or start a shared group order.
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
    <div className="mx-auto max-w-[1100px] px-5 sm:px-8 py-8 space-y-10">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141413]">
          Orders
        </h1>
        <p className="text-sm text-[#5C5A55]">
          Live lifecycle pushed via Server-Sent Events (auto-advances every 15s or click Advance).
        </p>
      </div>

      {error && (
        <p className="rounded-lg border border-[#C8431A]/35 bg-[#C8431A]/5 px-4 py-3 text-sm text-[#9C3110]">
          {error}
        </p>
      )}

      {/* Order History & Live Tracker */}
      {orders.length === 0 ? (
        <div className="rounded-xl border border-[#E7E4DD] bg-white p-10 text-center">
          <p className="text-sm font-medium text-[#141413]">No orders yet</p>
          <p className="mt-1 text-xs text-[#5C5A55]">Ask Genie to build your first meal and confirm it.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const stageIdx = LIFECYCLE.indexOf(order.status);
            const canCancel = order.status === 'PLACED' || order.status === 'ACCEPTED';
            const canAdvance = order.status !== 'DELIVERED' && order.status !== 'CANCELLED';

            return (
              <article key={order.id} className="rounded-xl border border-[#E7E4DD] bg-white p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#EFECE6] pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C5A55] font-mono tabular-nums">
                      <span className="font-semibold text-[#141413]">{order.id}</span>
                      <span>·</span>
                      <span>{order.status.replace(/_/g, ' ')}</span>
                      <span>·</span>
                      <span>{new Date(order.created_at).toLocaleString()}</span>
                    </div>
                    <h3 className="font-display text-lg font-semibold text-[#141413]">
                      {order.restaurant_name} · {order.restaurant_city}
                    </h3>
                    <p className="text-xs text-[#5C5A55]">Deliver to: {order.delivery_address}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="font-mono text-base font-semibold text-[#141413] tabular-nums mr-2">
                      ₹{order.total}
                    </span>
                    {canAdvance && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => handleAdvance(order.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E4DD] bg-[#F8F7F4] px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#EFECE6] cursor-pointer"
                      >
                        <FastForward className="h-3.5 w-3.5" />
                        Advance
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => handleCancel(order.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#C8431A]/35 px-3 py-1.5 text-xs font-medium text-[#9C3110] hover:bg-[#C8431A]/5 cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    )}
                  </div>
                </div>

                {order.status !== 'CANCELLED' && (
                  <div className="grid grid-cols-5 gap-2">
                    {LIFECYCLE.map((step, i) => (
                      <div key={step} className="space-y-1.5">
                        <div
                          className={`h-1.5 rounded-full transition-colors duration-200 ${
                            i <= stageIdx ? 'bg-[#C8431A]' : 'bg-[#EFECE6]'
                          }`}
                        />
                        <p className={`text-[11px] truncate ${i <= stageIdx ? 'text-[#141413] font-medium' : 'text-[#7C7870]'}`}>
                          {step.replace(/_/g, ' ')}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-[#5C5A55]">
                  {order.items.map((item) => (
                    <span key={item.dish_id} className="tabular-nums">
                      {item.quantity} × {item.name} (₹{item.line_total})
                    </span>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Your Usual Quick Reorder (G2) */}
      {usuals.length > 0 && (
        <section className="border-t border-[#E7E4DD] pt-8 space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#141413]">Your usuals</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {usuals.map((u) => (
              <div key={`${u.restaurant_id}:${u.dish_id}`} className="rounded-xl border border-[#E7E4DD] bg-white p-4 space-y-3">
                <div>
                  <p className="text-sm font-semibold text-[#141413]">{u.dish_name}</p>
                  <p className="text-xs text-[#5C5A55]">
                    {u.restaurant_name} · ordered {u.order_count}×
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!u.restaurant_is_open}
                  onClick={() => onReorderUsual(u.dish_id)}
                  className="w-full rounded-lg bg-[#141413] py-2 text-xs font-medium text-white hover:bg-[#C8431A] disabled:opacity-45 cursor-pointer transition-colors"
                >
                  {u.restaurant_is_open ? `Add to cart · ₹${u.price}` : 'Restaurant closed'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Bonus: Shared Group Orders */}
      <section className="border-t border-[#E7E4DD] pt-8 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-[#C8431A]" />
          <h2 className="font-display text-lg font-semibold text-[#141413]">Group orders</h2>
        </div>
        <p className="text-sm text-[#5C5A55]">
          Create a shared link so friends can add dishes to the same restaurant order. When you load it into your cart, every item is checked against your profile guardrails.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <form onSubmit={handleCreateGroup} className="rounded-xl border border-[#E7E4DD] bg-white p-5 space-y-3">
            <p className="text-sm font-semibold text-[#141413]">Start a new group link</p>
            <input
              type="text"
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              placeholder="Friday Team Lunch"
              className="w-full rounded-lg border border-[#D8D3C8] px-3 py-2 text-sm focus:border-[#C8431A] focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#141413] px-4 py-2 text-xs font-medium text-white hover:bg-[#2B2A27] cursor-pointer"
            >
              Create group order
            </button>
          </form>

          <div className="rounded-xl border border-[#E7E4DD] bg-white p-5 space-y-3">
            <p className="text-sm font-semibold text-[#141413]">Open an existing group code</p>
            <div className="flex gap-2">
              <input
                type="text"
                value={groupCodeInput}
                onChange={(e) => setGroupCodeInput(e.target.value)}
                placeholder="GRP-XXXXXX"
                className="flex-1 rounded-lg border border-[#D8D3C8] px-3 py-2 font-mono text-sm focus:border-[#C8431A] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleJoinGroup}
                className="rounded-lg border border-[#E7E4DD] bg-[#F8F7F4] px-4 py-2 text-xs font-medium text-[#141413] hover:bg-[#EFECE6] cursor-pointer"
              >
                Load
              </button>
            </div>
          </div>
        </div>

        {groupMsg && <p className="text-xs font-medium text-[#1B6B4A]">{groupMsg}</p>}

        {group && (
          <div className="rounded-xl border border-[#E7E4DD] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFECE6] pb-3">
              <div>
                <p className="text-xs font-mono text-[#5C5A55]">{group.id} · {group.city}</p>
                <h3 className="font-display text-base font-semibold text-[#141413]">{group.title}</h3>
                <p className="text-xs text-[#5C5A55]">
                  {group.restaurant_name ? `Locked to ${group.restaurant_name}` : 'First dish picks the restaurant'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={copyGroupLink}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E4DD] px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#EFECE6] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy link
                </button>
                {group.host_user_id === user.id && group.items.length > 0 && (
                  <button
                    type="button"
                    onClick={handleLoadGroupIntoCart}
                    className="rounded-lg bg-[#C8431A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#AE3814] cursor-pointer"
                  >
                    Load into my cart
                  </button>
                )}
              </div>
            </div>

            {group.items.length > 0 && (
              <div className="divide-y divide-[#EFECE6] text-xs">
                {group.items.map((item, idx) => (
                  <div key={`${item.dish_id}-${idx}`} className="flex justify-between py-2">
                    <span>
                      <strong className="text-[#141413]">{item.member_name}:</strong> {item.quantity} × {item.dish_name} ({item.dish_id})
                    </span>
                    <span className="font-mono tabular-nums">₹{item.unit_price * item.quantity}</span>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddGroupItem} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
              <input
                type="text"
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder="Your name"
                className="rounded-lg border border-[#D8D3C8] px-3 py-2 text-sm focus:border-[#C8431A] focus:outline-none"
              />
              <input
                type="text"
                value={memberDishId}
                onChange={(e) => setMemberDishId(e.target.value)}
                placeholder="Dish ID (e.g. D0001)"
                className="rounded-lg border border-[#D8D3C8] px-3 py-2 font-mono text-sm focus:border-[#C8431A] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#141413] px-4 py-2 text-xs font-medium text-white hover:bg-[#2B2A27] cursor-pointer"
              >
                Add to group
              </button>
            </form>
          </div>
        )}
      </section>
    </div>
  );
}
