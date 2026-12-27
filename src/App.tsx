import { ShoppingBag, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch, getAuthToken, setAuthToken, streamChat } from './api';
import { AuthModal } from './components/AuthModal';
import { CartPanel } from './components/CartPanel';
import { GenieView } from './components/GenieView';
import { Header, type NavTab } from './components/Header';
import { McpEvalsView } from './components/McpEvalsView';
import { OrdersView } from './components/OrdersView';
import { RestaurantsView } from './components/RestaurantsView';
import type {
  AppMeta,
  CartSummary,
  ChatMessage,
  OrderPreview,
  OrderRecord,
  SafeUser,
  ToolTraceEntry,
  UsualOrder,
} from './types';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('genie');
  const [meta, setMeta] = useState<AppMeta | null>(null);
  const [user, setUser] = useState<SafeUser | null>(null);
  const [cart, setCart] = useState<CartSummary | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [usuals, setUsuals] = useState<UsualOrder[]>([]);
  const [activePreview, setActivePreview] = useState<OrderPreview | null>(null);

  const [authOpen, setAuthOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [notice, setNotice] = useState<string>('');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [sessionId, setSessionId] = useState(() => makeId('sess'));
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);

  const sseRef = useRef<EventSource | null>(null);

  // Check for shareable group order query param (?group=GRP-XXXX)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const grp = params.get('group');
    if (grp) {
      setActiveGroupId(grp.toUpperCase());
      setActiveTab('orders');
    }
  }, []);

  // Load public catalog metadata once
  useEffect(() => {
    apiFetch<AppMeta>('/api/meta')
      .then((res) => setMeta(res))
      .catch(() => {});
  }, []);

  const refreshCart = useCallback(async () => {
    if (!getAuthToken()) return;
    const nextCart = await apiFetch<CartSummary>('/api/cart');
    setCart(nextCart);
  }, []);

  const refreshOrders = useCallback(async () => {
    if (!getAuthToken()) return;
    const res = await apiFetch<{ orders: OrderRecord[]; usuals: UsualOrder[] }>('/api/orders');
    setOrders(res.orders);
    setUsuals(res.usuals);
  }, []);

  // Connect live SSE order updates pushed straight into Genie chat & Orders view (G3)
  useEffect(() => {
    const token = getAuthToken();
    if (!user || !token) {
      sseRef.current?.close();
      sseRef.current = null;
      return;
    }

    const es = new EventSource(`/api/events/stream?token=${encodeURIComponent(token)}`);
    sseRef.current = es;

    es.addEventListener('order_update', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as { order: OrderRecord };
        const updated = parsed.order;
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === updated.id);
          return exists ? prev.map((o) => (o.id === updated.id ? updated : o)) : [updated, ...prev];
        });
        setMessages((prev) => {
          // Update any inline order cards referencing this order ID
          const next = prev.map((m) => (m.order?.id === updated.id ? { ...m, order: updated } : m));
          // Append a subtle live status push when status advances past PLACED
          if (updated.status !== 'PLACED') {
            const latestKey = `evt_${updated.id}_${updated.status}`;
            if (!prev.some((m) => m.id === latestKey)) {
              next.push({
                id: latestKey,
                role: 'system_event',
                text: `Live update · Order ${updated.id} is now ${updated.status.replace(/_/g, ' ')}.`,
                order: updated,
                timestamp: new Date().toISOString(),
              });
            }
          }
          return next;
        });
      } catch {
        // ignore malformed event
      }
    });

    return () => {
      es.close();
      sseRef.current = null;
    };
  }, [user?.id]);

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((curr) => (curr === msg ? '' : curr)), 3500);
  };

  const handleAuthenticated = async (loggedUser: SafeUser, token: string) => {
    setAuthToken(token);
    setUser(loggedUser);
    setActivePreview(null);
    await Promise.all([refreshCart(), refreshOrders()]);
  };

  const handleProfileUpdated = async (updatedUser: SafeUser) => {
    setUser(updatedUser);
    setActivePreview(null);
    await refreshCart();
  };

  const handleLoggedOut = () => {
    sseRef.current?.close();
    setAuthToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
    setUsuals([]);
    setActivePreview(null);
    setMessages([]);
  };

  const handleSendMessage = async (text: string) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }

    const userMsg: ChatMessage = {
      id: makeId('u'),
      role: 'user',
      text,
      timestamp: new Date().toISOString(),
    };
    const assistantId = makeId('a');
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      text: '',
      tools: [],
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setStreaming(true);

    try {
      await streamChat(
        { message: text, sessionId },
        {
          onEvent: (event, data) => {
            if (event === 'tool_call') {
              const entry: ToolTraceEntry = {
                id: data.id,
                name: data.name,
                args: data.args ?? {},
                pending: true,
              };
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, tools: [...(m.tools ?? []), entry] } : m
                )
              );
            } else if (event === 'tool_result') {
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id !== assistantId) return m;
                  return {
                    ...m,
                    tools: (m.tools ?? []).map((t) =>
                      t.id === data.id
                        ? {
                            ...t,
                            result: data.result,
                            isError: Boolean(data.isError),
                            durationMs: data.durationMs,
                            pending: false,
                          }
                        : t
                    ),
                  };
                })
              );
            } else if (event === 'delta') {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, text: m.text + (data.text ?? '') } : m))
              );
            } else if (event === 'cart_updated') {
              setCart(data.cart);
              setActivePreview(null);
            } else if (event === 'order_preview') {
              setActivePreview(data.preview);
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, preview: data.preview } : m))
              );
            } else if (event === 'order_placed') {
              setActivePreview(null);
              if (data.cart) setCart(data.cart);
              if (data.order) {
                setOrders((prev) => [data.order, ...prev.filter((o) => o.id !== data.order.id)]);
                setMessages((prev) =>
                  prev.map((m) => (m.id === assistantId ? { ...m, order: data.order } : m))
                );
              }
              void refreshOrders();
            } else if (event === 'done') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        meta: {
                          latencyMs: data.latencyMs,
                          toolCallCount: data.toolCallCount,
                          estimatedCostUsd: data.estimatedCostUsd,
                        },
                      }
                    : m
                )
              );
            } else if (event === 'error') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, text: m.text || `Sorry, something went wrong: ${data.message}` }
                    : m
                )
              );
            }
          },
        }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error.';
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, text: `Error: ${msg}` } : m))
      );
    } finally {
      setStreaming(false);
    }
  };

  const handleResetChat = async () => {
    try {
      await apiFetch('/api/chat/reset', {
        method: 'POST',
        body: JSON.stringify({ sessionId }),
      });
    } catch {
      // ignore
    }
    setMessages([]);
    setSessionId(makeId('sess'));
  };

  const handleAddToCart = async (dishId: string) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setCartBusy(true);
    try {
      const res = await apiFetch<{ cart: CartSummary; message: string }>('/api/cart/items', {
        method: 'POST',
        body: JSON.stringify({ dish_id: dishId, quantity: 1 }),
      });
      setCart(res.cart);
      setActivePreview(null);
      showToast(res.message);
    } finally {
      setCartBusy(false);
    }
  };

  const handleUpdateQty = async (dishId: string, quantity: number) => {
    setCartBusy(true);
    try {
      const res = await apiFetch<{ cart: CartSummary }>(`/api/cart/items/${dishId}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity }),
      });
      setCart(res.cart);
      setActivePreview(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update item.');
    } finally {
      setCartBusy(false);
    }
  };

  const handleClearCart = async () => {
    setCartBusy(true);
    try {
      const res = await apiFetch<{ cart: CartSummary }>('/api/cart', { method: 'DELETE' });
      setCart(res.cart);
      setActivePreview(null);
    } finally {
      setCartBusy(false);
    }
  };

  const handlePreviewOrder = async () => {
    setCartBusy(true);
    try {
      const preview = await apiFetch<OrderPreview>('/api/orders/preview', { method: 'POST', body: '{}' });
      setActivePreview(preview);
      setActiveTab('genie');
      setMessages((prev) => [
        ...prev,
        {
          id: makeId('prev'),
          role: 'assistant',
          text: preview.requires_extra_confirmation
            ? `Your order total is ₹${preview.total}, which is above ₹${preview.high_value_threshold}. Please confirm once more below or reply "yes confirm" to place it.`
            : 'Here is your itemized order preview. Click confirm below or reply "yes" to place this order.',
          preview,
          timestamp: new Date().toISOString(),
        },
      ]);
      setMobileCartOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not preview order.');
    } finally {
      setCartBusy(false);
    }
  };

  const handleConfirmOrder = async (confirmationId: string, confirmHighValue: boolean) => {
    setCartBusy(true);
    try {
      const res = await apiFetch<{ order: OrderRecord; cart: CartSummary }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          confirmation_id: confirmationId,
          confirm_high_value: confirmHighValue,
        }),
      });
      setCart(res.cart);
      setActivePreview(null);
      setOrders((prev) => [res.order, ...prev]);
      setMessages((prev) => [
        ...prev,
        {
          id: makeId('ord'),
          role: 'assistant',
          text: `Order ${res.order.id} placed with ${res.order.restaurant_name}. Live status updates will appear right here.`,
          order: res.order,
          timestamp: new Date().toISOString(),
        },
      ]);
      setMobileCartOpen(false);
      showToast(`Order ${res.order.id} placed!`);
      void refreshOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not place order.');
    } finally {
      setCartBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F7F4] text-[#141413]">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        user={user}
        cartCount={cart?.item_count ?? 0}
        onOpenAuth={() => setAuthOpen(true)}
      />

      {notice && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-lg bg-[#141413] px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          {notice}
        </div>
      )}

      {/* Main Content */}
      {activeTab === 'genie' ? (
        <main className="mx-auto flex w-full max-w-[1440px] flex-1 h-[calc(100vh-4rem)] overflow-hidden">
          <div className="flex-1 min-w-0 h-full">
            <GenieView
              user={user}
              meta={meta}
              messages={messages}
              usuals={usuals}
              streaming={streaming}
              onSendMessage={handleSendMessage}
              onConfirmPreview={(p) => handleConfirmOrder(p.confirmation_id, p.requires_extra_confirmation)}
              onResetChat={handleResetChat}
              onOpenAuth={() => setAuthOpen(true)}
              onViewOrder={() => setActiveTab('orders')}
              onReorderUsual={async (dishId) => {
                try {
                  await handleAddToCart(dishId);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Could not add usual.');
                }
              }}
            />
          </div>
          <div className="hidden lg:block w-[360px] shrink-0 h-full">
            <CartPanel
              user={user}
              cart={cart}
              preview={activePreview}
              busy={cartBusy}
              onUpdateQty={handleUpdateQty}
              onClearCart={handleClearCart}
              onPreviewOrder={handlePreviewOrder}
              onConfirmOrder={handleConfirmOrder}
              onEditProfile={() => setAuthOpen(true)}
              onOpenAuth={() => setAuthOpen(true)}
            />
          </div>
        </main>
      ) : (
        <main className="flex-1 w-full">
          {activeTab === 'restaurants' && (
            <RestaurantsView
              user={user}
              meta={meta}
              onAddToCart={handleAddToCart}
              onOpenAuth={() => setAuthOpen(true)}
            />
          )}
          {activeTab === 'orders' && (
            <OrdersView
              user={user}
              orders={orders}
              usuals={usuals}
              activeGroupId={activeGroupId}
              onRefreshOrders={refreshOrders}
              onCartLoaded={async () => {
                await refreshCart();
                setActiveTab('genie');
              }}
              onReorderUsual={async (dishId) => {
                try {
                  await handleAddToCart(dishId);
                  setActiveTab('genie');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Could not add dish.');
                }
              }}
              onOpenAuth={() => setAuthOpen(true)}
            />
          )}
          {activeTab === 'mcp' && <McpEvalsView meta={meta} />}
        </main>
      )}

      {/* Mobile Floating Cart Trigger (only when cart has items) */}
      {user && (cart?.item_count ?? 0) > 0 && (
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="lg:hidden fixed bottom-20 right-4 z-40 inline-flex items-center gap-2 rounded-lg bg-[#C8431A] px-4 py-2.5 text-xs font-medium text-white shadow-lg cursor-pointer"
        >
          <ShoppingBag className="h-4 w-4" />
          <span className="font-mono tabular-nums">{cart?.item_count} · ₹{cart?.total}</span>
        </button>
      )}

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex justify-end bg-[#141413]/45"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileCartOpen(false);
          }}
        >
          <div className="relative h-full w-full max-w-sm bg-white shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileCartOpen(false)}
              aria-label="Close cart"
              className="absolute right-3 top-3 z-10 rounded-lg p-1.5 text-[#5C5A55] hover:bg-[#EFECE6]"
            >
              <X className="h-4 w-4" />
            </button>
            <CartPanel
              user={user}
              cart={cart}
              preview={activePreview}
              busy={cartBusy}
              onUpdateQty={handleUpdateQty}
              onClearCart={handleClearCart}
              onPreviewOrder={handlePreviewOrder}
              onConfirmOrder={handleConfirmOrder}
              onEditProfile={() => {
                setMobileCartOpen(false);
                setAuthOpen(true);
              }}
              onOpenAuth={() => {
                setMobileCartOpen(false);
                setAuthOpen(true);
              }}
            />
          </div>
        </div>
      )}

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        user={user}
        cities={meta?.cities ?? []}
        allergenOptions={meta?.allergens ?? []}
        onAuthenticated={handleAuthenticated}
        onProfileUpdated={handleProfileUpdated}
        onLoggedOut={handleLoggedOut}
      />
    </div>
  );
}
