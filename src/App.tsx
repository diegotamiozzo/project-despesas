import { useEffect, useState } from 'react';
import {
  Camera,
  LayoutDashboard,
  Menu,
  ReceiptText,
  ShoppingBasket,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { AppDatabase, AppView, BudgetSettings, Receipt } from './types/receipt.ts';
import { getCurrentMonthKey } from './lib/format.ts';
import { createEmptyDatabase, loadDatabase, saveDatabase } from './lib/storage.ts';
import OverviewView from './components/OverviewView.tsx';
import ScanReceiptView from './components/ScanReceiptView.tsx';
import ReceiptsLedgerView from './components/ReceiptsLedgerView.tsx';
import ProductsTrackerView from './components/ProductsTrackerView.tsx';
import BudgetSettingsView from './components/BudgetSettingsView.tsx';

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Visão geral', icon: LayoutDashboard },
  { id: 'scan', label: 'Escanear nota', icon: Camera },
  { id: 'receipts', label: 'Notas fiscais', icon: ReceiptText },
  { id: 'products', label: 'Produtos & preços', icon: ShoppingBasket },
  { id: 'budget', label: 'Orçamento', icon: SlidersHorizontal },
];

const VIEW_LABELS: Record<AppView, string> = {
  overview: 'Visão geral',
  scan: 'Escanear nota',
  receipts: 'Notas fiscais',
  products: 'Produtos & preços',
  budget: 'Orçamento',
};

export default function App() {
  const [database, setDatabase] = useState<AppDatabase>(() => loadDatabase());
  const [activeView, setActiveView] = useState<AppView>('overview');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthKey());
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(null);
  const [editingReceipt, setEditingReceipt] = useState<Receipt | null>(null);
  const [scanInitialMode, setScanInitialMode] = useState<'photo' | 'manual'>('photo');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    saveDatabase(database);
  }, [database]);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 3200);
  };

  const navigate = (view: AppView) => {
    if (view === 'scan') {
      setScanInitialMode('photo');
    } else {
      setEditingReceipt(null);
    }
    setActiveView(view);
    setMobileMenuOpen(false);
  };

  const handleOpenManual = () => {
    setEditingReceipt(null);
    setScanInitialMode('manual');
    setActiveView('scan');
    setMobileMenuOpen(false);
  };

  const handleSaveReceipt = (receipt: Receipt) => {
    const isUpdate = database.receipts.some((r) => r.id === receipt.id);
    setDatabase((prev) => {
      const others = prev.receipts.filter((r) => r.id !== receipt.id);
      const next = [receipt, ...others].sort(
        (a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.createdAt.localeCompare(a.createdAt)
      );
      return { ...prev, receipts: next };
    });

    setSelectedMonth(receipt.purchaseDate.slice(0, 7));
    setEditingReceipt(null);
    setSelectedReceiptId(receipt.id);
    setActiveView('receipts');
    showToast(isUpdate ? 'Nota fiscal atualizada.' : 'Nota salva no controle mensal.');
  };

  const handleDeleteReceipt = (id: string) => {
    const target = database.receipts.find((r) => r.id === id);
    if (target?.imageObjectPath) {
      void fetch(`/api/receipts/image?path=${encodeURIComponent(target.imageObjectPath)}`, {
        method: 'DELETE',
      }).catch(() => {
        // Best-effort remote cleanup; local record is still removed
      });
    }
    setDatabase((prev) => ({
      ...prev,
      receipts: prev.receipts.filter((r) => r.id !== id),
    }));
    setSelectedReceiptId(null);
    showToast('Nota fiscal excluída.');
  };

  const handleEditReceipt = (receipt: Receipt) => {
    setEditingReceipt(receipt);
    setActiveView('scan');
  };

  const handleOpenReceipt = (id: string) => {
    setSelectedReceiptId(id);
    setActiveView('receipts');
  };

  const handleSaveBudget = (budget: BudgetSettings) => {
    setDatabase((prev) => ({ ...prev, budget }));
    showToast('Orçamento mensal atualizado.');
  };

  const handleImportDatabase = (nextDb: AppDatabase) => {
    setDatabase(nextDb);
    if (nextDb.receipts.length > 0) {
      setSelectedMonth(nextDb.receipts[0].purchaseDate.slice(0, 7));
    }
    showToast('Backup restaurado com sucesso.');
  };

  const handleClearDatabase = () => {
    setDatabase(createEmptyDatabase());
    setSelectedReceiptId(null);
    setEditingReceipt(null);
    setActiveView('overview');
    showToast('Banco de dados local limpo.');
  };

  return (
    <div className="min-h-screen flex bg-[#F6F7F6] text-[#111816]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[236px] lg:shrink-0 bg-white border-r border-[#E3E7E4] sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center border-b border-[#ECEEEB]">
          <button
            type="button"
            onClick={() => navigate('overview')}
            className="font-display text-xl font-bold tracking-tight text-[#111816] whitespace-nowrap cursor-pointer"
          >
            Despensa
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Navegação principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#F0FDF4] text-[#15803D] font-semibold'
                    : 'text-[#4B5550] hover:bg-[#F3F5F4] hover:text-[#111816] font-medium'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-5 py-4 border-t border-[#ECEEEB]">
          <p className="text-xs text-[#6B7670] tabular-nums">
            {database.receipts.length}{' '}
            {database.receipts.length === 1 ? 'nota salva' : 'notas salvas'}
          </p>
          <p className="text-[11px] text-[#8C9891] mt-0.5">
            Armazenamento local neste navegador
          </p>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-[#111816]/35"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-[260px] max-w-[82vw] h-full bg-white border-r border-[#E3E7E4] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-14 px-5 flex items-center justify-between border-b border-[#ECEEEB]">
              <span className="font-display text-lg font-bold tracking-tight text-[#111816]">
                Despensa
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="p-2 text-[#4B5550] hover:text-[#111816] rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-3 text-sm rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#F0FDF4] text-[#15803D] font-semibold'
                        : 'text-[#4B5550] hover:bg-[#F3F5F4] font-medium'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      ) : null}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/95 backdrop-blur-sm border-b border-[#E3E7E4] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              className="lg:hidden p-2 -ml-2 text-[#4B5550] hover:text-[#111816] rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="lg:hidden font-display font-bold text-[#111816] whitespace-nowrap">
                Despensa
              </span>
              <span className="lg:hidden text-[#C2CAC5]" aria-hidden="true">
                /
              </span>
              <span className="hidden lg:inline text-[#6B7670] whitespace-nowrap">
                Supermercado da família
              </span>
              <span className="hidden lg:inline text-[#C2CAC5]" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-[#111816] truncate">
                {editingReceipt && activeView === 'scan'
                  ? 'Editar nota'
                  : VIEW_LABELS[activeView]}
              </span>
            </div>
          </div>

          {activeView !== 'scan' ? (
            <button
              type="button"
              onClick={() => navigate('scan')}
              className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              Escanear nota
            </button>
          ) : (
            <div className="w-4 shrink-0" />
          )}
        </header>

        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          {activeView === 'overview' && (
            <OverviewView
              receipts={database.receipts}
              budget={database.budget}
              selectedMonth={selectedMonth}
              onChangeMonth={setSelectedMonth}
              onNavigate={navigate}
              onOpenManual={handleOpenManual}
              onOpenReceipt={handleOpenReceipt}
            />
          )}

          {activeView === 'scan' && (
            <ScanReceiptView
              key={editingReceipt?.id ?? `new-scan-${scanInitialMode}`}
              existingReceipts={database.receipts}
              editingReceipt={editingReceipt}
              initialMode={scanInitialMode}
              onSaveReceipt={handleSaveReceipt}
              onCancelEdit={() => {
                setEditingReceipt(null);
                setActiveView('receipts');
              }}
            />
          )}

          {activeView === 'receipts' && (
            <ReceiptsLedgerView
              receipts={database.receipts}
              selectedReceiptId={selectedReceiptId}
              onSelectReceipt={setSelectedReceiptId}
              onEditReceipt={handleEditReceipt}
              onDeleteReceipt={handleDeleteReceipt}
              onNavigate={navigate}
            />
          )}

          {activeView === 'products' && (
            <ProductsTrackerView
              receipts={database.receipts}
              onOpenReceipt={handleOpenReceipt}
            />
          )}

          {activeView === 'budget' && (
            <BudgetSettingsView
              database={database}
              onSaveBudget={handleSaveBudget}
              onImportDatabase={handleImportDatabase}
              onClearDatabase={handleClearDatabase}
            />
          )}
        </main>
      </div>

      {/* Transient Confirmation Toast */}
      {toast ? (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 text-sm font-medium text-white bg-[#111816] rounded-lg shadow-lg"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
