import type { SafeUser } from '../types';

export type NavTab = 'genie' | 'restaurants' | 'orders' | 'mcp';

interface HeaderProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  user: SafeUser | null;
  cartCount: number;
  onOpenAuth: () => void;
  onOpenMobileCart?: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'genie', label: 'Genie' },
  { id: 'restaurants', label: 'Restaurants' },
  { id: 'orders', label: 'Orders' },
  { id: 'mcp', label: 'MCP & Evals' },
];

export function Header({ activeTab, onTabChange, user, cartCount, onOpenAuth }: HeaderProps) {
  const firstName = user?.name?.split(' ')[0] ?? 'Sign in';

  return (
    <header className="sticky top-0 z-30 h-16 border-b border-[#E7E4DD] bg-[#F8F7F4]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onTabChange('genie')}
          className="font-display text-xl font-bold tracking-tight text-[#141413] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8431A]/40 rounded"
        >
          Twiggy
        </button>

        {/* Zone 2: 4 concise single-line navigation links */}
        <nav aria-label="Primary" className="flex items-center gap-4 sm:gap-7 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8431A]/40 rounded ${
                  isActive ? 'text-[#141413]' : 'text-[#5C5A55] hover:text-[#141413]'
                }`}
              >
                {item.label}
                {item.id === 'genie' && cartCount > 0 ? (
                  <span className="ml-1.5 font-mono text-xs text-[#C8431A] tabular-nums">({cartCount})</span>
                ) : null}
                {isActive && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#C8431A]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-4 py-2 text-sm font-medium text-white bg-[#141413] hover:bg-[#2B2A27] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8431A]"
          >
            {user ? firstName : 'Sign in'}
          </button>
        </div>
      </div>
    </header>
  );
}
