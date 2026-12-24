interface SheetTabItem {
  id: string;
  label: string;
  count: number;
}

interface SheetTabsProps {
  tabs: SheetTabItem[];
  activeTab: string;
  onSelect: (tabId: string) => void;
}

export function SheetTabs({ tabs, activeTab, onSelect }: SheetTabsProps) {
  return (
    <div className="tabs-bar" role="tablist" aria-label="Аркуші прайсу залишків">
      {tabs.map((tab) => {
        const selected = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(tab.id)}
          >
            <span>{tab.label}</span>
            <span className="tab-count">{tab.count}</span>
          </button>
        );
      })}
    </div>
  );
}
