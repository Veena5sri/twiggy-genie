import { LogOut, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch, setAuthToken } from '../api';
import type { Diet, SafeUser } from '../types';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  user: SafeUser | null;
  cities: string[];
  allergenOptions: string[];
  onAuthenticated: (user: SafeUser, token: string) => void;
  onProfileUpdated: (user: SafeUser) => void;
  onLoggedOut: () => void;
}

const DIET_OPTIONS: Array<{ value: Diet; label: string }> = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'nonveg', label: 'Non-veg' },
];

export function AuthModal({
  open,
  onClose,
  user,
  cities,
  allergenOptions,
  onAuthenticated,
  onProfileUpdated,
  onLoggedOut,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup' | 'profile'>(user ? 'profile' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState<Diet>('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState('500');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (open) {
      setError('');
      setSavedNotice('');
      if (user) {
        setMode('profile');
        setName(user.name);
        setCity(user.city);
        setAddress(user.address);
        setDiet(user.diet);
        setAllergens(user.allergens);
        setBudget(String(user.budget));
      } else {
        setMode('login');
      }
    }
  }, [open, user]);

  if (!open) return null;

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: SafeUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickDemo = async (demoEmail: string) => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: SafeUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: demoEmail, password: 'TwiggyDemo123!' }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: SafeUser }>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          name,
          email,
          password,
          city,
          address: address.trim() || undefined,
          diet,
          allergens,
          budget: Number(budget) || 500,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedNotice('');
    setBusy(true);
    try {
      const res = await apiFetch<{ user: SafeUser }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name,
          city,
          address,
          diet,
          allergens,
          budget: Number(budget) || 500,
        }),
      });
      onProfileUpdated(res.user);
      setSavedNotice('Profile saved. Guardrails updated immediately.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    } finally {
      setAuthToken(null);
      setBusy(false);
      onLoggedOut();
      onClose();
    }
  };

  const availableAllergens = allergenOptions.length > 0
    ? allergenOptions
    : ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/45 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl border border-[#E7E4DD] bg-[#FFFFFF] shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#E7E4DD] px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#141413]">
              {mode === 'profile' ? 'Profile & Guardrails' : mode === 'signup' ? 'Create account' : 'Sign in to Twiggy'}
            </h2>
            <p className="text-xs text-[#5C5A55]">
              {mode === 'profile'
                ? user?.email
                : 'Every cart, order, and MCP token stays isolated to your account.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-2 text-[#5C5A55] hover:bg-[#EFECE6] hover:text-[#141413] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {!user && (
            <div className="flex items-center gap-1 rounded-lg bg-[#EFECE6] p-1">
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); }}
                className={`flex-1 rounded-md py-2 text-xs font-medium cursor-pointer transition-colors ${
                  mode === 'login' ? 'bg-white text-[#141413] shadow-sm' : 'text-[#5C5A55] hover:text-[#141413]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => { setMode('signup'); setError(''); }}
                className={`flex-1 rounded-md py-2 text-xs font-medium cursor-pointer transition-colors ${
                  mode === 'signup' ? 'bg-white text-[#141413] shadow-sm' : 'text-[#5C5A55] hover:text-[#141413]'
                }`}
              >
                Create account
              </button>
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-[#C8431A]/30 bg-[#C8431A]/5 px-3.5 py-2.5 text-sm text-[#9C3110]">
              {error}
            </p>
          )}
          {savedNotice && (
            <p className="rounded-lg border border-[#1B6B4A]/30 bg-[#1B6B4A]/5 px-3.5 py-2.5 text-sm text-[#1B6B4A]">
              {savedNotice}
            </p>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#5C5A55] mb-1.5">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-[#D8D3C8] bg-white px-3.5 py-2.5 text-sm text-[#141413] focus:border-[#C8431A] focus:outline-none focus:ring-2 focus:ring-[#C8431A]/15"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C5A55] mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-lg border border-[#D8D3C8] bg-white px-3.5 py-2.5 text-sm text-[#141413] focus:border-[#C8431A] focus:outline-none focus:ring-2 focus:ring-[#C8431A]/15"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#C8431A] py-2.5 text-sm font-medium text-white hover:bg-[#AE3814] disabled:opacity-60 cursor-pointer transition-colors"
              >
                {busy ? 'Signing in...' : 'Sign in'}
              </button>

              <div className="border-t border-[#E7E4DD] pt-4 space-y-2.5">
                <p className="text-xs text-[#5C5A55]">Or try a pre-seeded reviewer account</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleQuickDemo('aarav@twiggy.demo')}
                    className="rounded-lg border border-[#E7E4DD] bg-[#F8F7F4] px-3 py-2.5 text-left hover:border-[#C8431A]/50 cursor-pointer transition-colors"
                  >
                    <div className="text-sm font-medium text-[#141413]">Aarav · Bengaluru</div>
                    <div className="text-xs text-[#5C5A55]">Veg · No peanut · ₹500</div>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleQuickDemo('meera@twiggy.demo')}
                    className="rounded-lg border border-[#E7E4DD] bg-[#F8F7F4] px-3 py-2.5 text-left hover:border-[#C8431A]/50 cursor-pointer transition-colors"
                  >
                    <div className="text-sm font-medium text-[#141413]">Meera · Mumbai</div>
                    <div className="text-xs text-[#5C5A55]">Jain · No dairy · ₹400</div>
                  </button>
                </div>
              </div>
            </form>
          )}

          {(mode === 'signup' || mode === 'profile') && (
            <form onSubmit={mode === 'signup' ? handleSignup : handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#5C5A55] mb-1">Full name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Priya Nair"
                    className="w-full rounded-lg border border-[#D8D3C8] px-3 py-2 text-sm focus:border-[#C8431A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C5A55] mb-1">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-lg border border-[#D8D3C8] bg-white px-3 py-2 text-sm focus:border-[#C8431A] focus:outline-none"
                  >
                    {(cities.length > 0 ? cities : ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']).map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              {mode === 'signup' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#5C5A55] mb-1">Email</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="priya@example.com"
                      className="w-full rounded-lg border border-[#D8D3C8] px-3 py-2 text-sm focus:border-[#C8431A] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5C5A55] mb-1">Password</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="w-full rounded-lg border border-[#D8D3C8] px-3 py-2 text-sm focus:border-[#C8431A] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#5C5A55] mb-1">Delivery address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Optional — defaults to city center"
                  className="w-full rounded-lg border border-[#D8D3C8] px-3 py-2 text-sm focus:border-[#C8431A] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#5C5A55] mb-1">Dietary rule (hard enforced)</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as Diet)}
                    className="w-full rounded-lg border border-[#D8D3C8] bg-white px-3 py-2 text-sm focus:border-[#C8431A] focus:outline-none"
                  >
                    {DIET_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C5A55] mb-1">Default budget (₹)</label>
                  <input
                    type="number"
                    min={100}
                    max={25000}
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    className="w-full rounded-lg border border-[#D8D3C8] px-3 py-2 font-mono text-sm tabular-nums focus:border-[#C8431A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5C5A55] mb-2">Allergens to strictly block</label>
                <div className="flex flex-wrap gap-2">
                  {availableAllergens.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium border cursor-pointer transition-colors ${
                          active
                            ? 'border-[#C8431A] bg-[#C8431A] text-white'
                            : 'border-[#E7E4DD] bg-[#F8F7F4] text-[#5C5A55] hover:text-[#141413]'
                        }`}
                      >
                        {a.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                {mode === 'profile' ? (
                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-[#5C5A55] hover:bg-[#EFECE6] hover:text-[#141413] cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#C8431A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#AE3814] disabled:opacity-60 cursor-pointer transition-colors"
                >
                  {busy ? 'Saving...' : mode === 'signup' ? 'Create account' : 'Save profile'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
