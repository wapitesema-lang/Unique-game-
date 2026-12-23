import { Dices, Eye, LayoutGrid, LogOut, Settings, SquarePlus } from 'lucide-react';
import { MenuOptionId } from '../types/bingo';

interface SidebarProps {
  activeTab: MenuOptionId;
  onSelectTab: (tab: MenuOptionId) => void;
  onRequestLogout: () => void;
  isOpen: boolean;
  onClose: () => void;
}

interface MenuItemConfig {
  id: MenuOptionId;
  label: string;
  icon: typeof LayoutGrid;
}

const MENU_ITEMS: MenuItemConfig[] = [
  { id: 'dashboard', label: 'DASHBOARD', icon: LayoutGrid },
  { id: 'play-bingo', label: 'PLAY BINGO!', icon: Dices },
  { id: 'add-card', label: 'ADD CARD', icon: SquarePlus },
  { id: 'card-list', label: 'CARD LIST', icon: Eye },
  { id: 'setting', label: 'SETTING', icon: Settings },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  onRequestLogout,
  isOpen,
  onClose,
}: SidebarProps) {
  const handleSelect = (id: MenuOptionId) => {
    onSelectTab(id);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      onClose();
    }
  };

  return (
    <>
      {/* Mobile / Tablet backdrop overlay */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className={`fixed inset-0 top-[60px] z-30 bg-black/55 backdrop-blur-[2px] transition-opacity duration-200 lg:hidden ${
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Drawer / Collapsible Desktop Sidebar */}
      <aside
        aria-label="Main navigation"
        aria-hidden={!isOpen}
        className={`fixed top-[60px] bottom-0 left-0 z-40 w-[72%] max-w-[290px] bg-white border-r border-slate-200 px-4 py-6 flex flex-col gap-3 overflow-y-auto transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] lg:static lg:top-auto lg:max-w-none lg:shrink-0 lg:translate-x-0 ${
          isOpen
            ? 'translate-x-0 lg:w-[272px] lg:px-4 lg:py-6 lg:border-r lg:opacity-100'
            : '-translate-x-full pointer-events-none lg:w-0 lg:px-0 lg:py-0 lg:border-r-0 lg:overflow-hidden lg:opacity-0'
        }`}
      >
        <nav className="flex flex-col gap-3">
          {MENU_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`group w-full min-h-[52px] px-4 py-3.5 rounded-xl flex items-center gap-3.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 active:scale-[0.99] whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#2563eb] text-white shadow-[0_6px_18px_-4px_rgba(37,99,235,0.4)]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80 hover:text-slate-950'
                }`}
              >
                <Icon
                  className={`w-[22px] h-[22px] shrink-0 transition-colors ${
                    isActive ? 'text-white' : 'text-slate-500 group-hover:text-slate-800'
                  }`}
                  strokeWidth={2}
                />
                <span className="text-[13.5px] font-bold tracking-[0.04em] uppercase truncate">
                  {item.label}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onRequestLogout}
            className="w-full min-h-[52px] px-4 py-3.5 rounded-xl flex items-center gap-3.5 text-left bg-red-50 text-red-600 hover:bg-red-100 hover:text-red-700 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 active:scale-[0.99] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-[22px] h-[22px] shrink-0 text-red-600" strokeWidth={2.1} />
            <span className="text-[13.5px] font-bold tracking-[0.04em] uppercase truncate">
              LOG OUT
            </span>
          </button>
        </nav>
      </aside>
    </>
  );
}
