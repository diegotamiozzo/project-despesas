import { useRef, useState, type ChangeEvent } from 'react';
import { Check, Download, FileSpreadsheet, Trash2, Upload } from 'lucide-react';
import {
  SUPERMARKET_CATEGORIES,
  type AppDatabase,
  type BudgetSettings,
  type Receipt,
  type SupermarketCategory,
} from '../types/receipt.ts';
import { CATEGORY_DESCRIPTIONS } from '../lib/categories.ts';
import { formatCurrency, roundMoney } from '../lib/format.ts';
import {
  exportDatabaseToJSON,
  exportReceiptsToCSV,
  parseImportedJSON,
} from '../lib/storage.ts';

interface BudgetSettingsViewProps {
  database: AppDatabase;
  onSaveBudget: (budget: BudgetSettings) => void;
  onImportDatabase: (db: AppDatabase) => void;
  onClearDatabase: () => void;
}

export default function BudgetSettingsView({
  database,
  onSaveBudget,
  onImportDatabase,
  onClearDatabase,
}: BudgetSettingsViewProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [monthlyTarget, setMonthlyTarget] = useState<string>(String(database.budget.monthlyTarget));
  const [categoryTargets, setCategoryTargets] = useState<Partial<Record<SupermarketCategory, string>>>(() => {
    const initial: Partial<Record<SupermarketCategory, string>> = {};
    for (const cat of SUPERMARKET_CATEGORIES) {
      const val = database.budget.categoryTargets[cat];
      initial[cat] = val && val > 0 ? String(val) : '';
    }
    return initial;
  });

  const [savedNotice, setSavedNotice] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const handleSaveBudget = () => {
    const totalVal = Math.max(0, roundMoney(Number(monthlyTarget.replace(',', '.')) || 0));
    const parsedCategories: Partial<Record<SupermarketCategory, number>> = {};
    for (const cat of SUPERMARKET_CATEGORIES) {
      const raw = (categoryTargets[cat] ?? '').replace(',', '.').trim();
      if (!raw) continue;
      const n = Number(raw);
      if (Number.isFinite(n) && n > 0) {
        parsedCategories[cat] = roundMoney(n);
      }
    }

    onSaveBudget({
      monthlyTarget: totalVal,
      categoryTargets: parsedCategories,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2600);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportFeedback(null);

    try {
      const text = await file.text();
      const result = parseImportedJSON(text);
      if (!result.db) {
        setImportFeedback({ type: 'error', text: result.error || 'Arquivo inválido.' });
        return;
      }
      onImportDatabase(result.db);
      setMonthlyTarget(String(result.db.budget.monthlyTarget));
      setImportFeedback({
        type: 'ok',
        text: `Backup restaurado: ${result.db.receipts.length} ${result.db.receipts.length === 1 ? 'nota carregada' : 'notas carregadas'}.`,
      });
    } catch {
      setImportFeedback({ type: 'error', text: 'Não foi possível ler o arquivo selecionado.' });
    }
  };

  const categorySum = SUPERMARKET_CATEGORIES.reduce((sum, cat) => {
    const n = Number((categoryTargets[cat] ?? '').replace(',', '.')) || 0;
    return sum + (n > 0 ? n : 0);
  }, 0);

  const totalItemsStored = database.receipts.reduce((sum: number, r: Receipt) => sum + r.items.length, 0);

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#111816]">
          Orçamento e dados
        </h1>
        <p className="text-sm text-[#5B6660] mt-0.5">
          Defina as metas mensais de supermercado da família e gerencie o backup local.
        </p>
      </div>

      {/* Budget Section */}
      <section className="bg-white border border-[#E3E7E4] rounded-xl p-6 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-end pb-6 border-b border-[#ECEEEB]">
          <div className="space-y-1.5">
            <label htmlFor="monthly-target" className="block text-sm font-medium text-[#111816]">
              Meta mensal total de supermercado (R$)
            </label>
            <p className="text-xs text-[#6B7670]">
              Usada na barra de progresso da visão geral e no gráfico de 6 meses.
            </p>
            <input
              id="monthly-target"
              type="number"
              min="0"
              step="50"
              value={monthlyTarget}
              onChange={(e) => setMonthlyTarget(e.target.value)}
              className="mt-1 w-full max-w-[240px] px-3 py-2 text-base font-mono tabular-nums font-semibold bg-white border border-[#D4DCD7] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
            />
          </div>

          <div className="sm:text-right text-xs text-[#6B7670] font-mono tabular-nums">
            Soma das metas por categoria:{' '}
            <span className="font-medium text-[#111816]">{formatCurrency(categorySum)}</span>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-[#111816]">Metas por categoria (opcional)</h2>
            <p className="text-xs text-[#6B7670] mt-0.5">
              Deixe em branco as categorias sem limite específico.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {SUPERMARKET_CATEGORIES.map((cat) => (
              <div key={cat} className="space-y-1">
                <label
                  htmlFor={`target-${cat}`}
                  className="block text-xs font-medium text-[#111816]"
                >
                  {cat}
                </label>
                <p className="text-[11px] leading-snug text-[#6B7670] line-clamp-2 min-h-[28px]">
                  {CATEGORY_DESCRIPTIONS[cat]}
                </p>
                <input
                  id={`target-${cat}`}
                  type="number"
                  min="0"
                  step="10"
                  placeholder="Sem limite"
                  value={categoryTargets[cat] ?? ''}
                  onChange={(e) =>
                    setCategoryTargets((prev) => ({ ...prev, [cat]: e.target.value }))
                  }
                  className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-[#DCE2DE] rounded-lg focus:outline-none focus:border-[#15803D]"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="pt-2 flex items-center gap-4">
          <button
            type="button"
            onClick={handleSaveBudget}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Salvar orçamento
          </button>
          {savedNotice ? (
            <span className="text-sm font-medium text-[#15803D]">Metas atualizadas.</span>
          ) : null}
        </div>
      </section>

      {/* Local Data & Backup Section */}
      <section className="bg-white border border-[#E3E7E4] rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-[#111816]">Banco de dados local e backup</h2>
          <p className="text-sm text-[#5B6660] mt-0.5 tabular-nums">
            Atualmente salvo neste navegador: {database.receipts.length}{' '}
            {database.receipts.length === 1 ? 'nota fiscal' : 'notas fiscais'}
            <span aria-hidden="true" className="mx-1.5 text-[#C2CAC5]">·</span>
            {totalItemsStored} {totalItemsStored === 1 ? 'item' : 'itens'}.
          </p>
        </div>

        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleImportFile}
          className="hidden"
        />

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => exportReceiptsToCSV(database.receipts)}
            disabled={database.receipts.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#111816] bg-white border border-[#D4DCD7] hover:bg-[#F3F5F4] disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#15803D]" />
            Exportar Excel (CSV)
          </button>

          <button
            type="button"
            onClick={() => exportDatabaseToJSON(database)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#111816] bg-white border border-[#D4DCD7] hover:bg-[#F3F5F4] rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#4B5550]" />
            Exportar backup JSON
          </button>

          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#111816] bg-white border border-[#D4DCD7] hover:bg-[#F3F5F4] rounded-lg transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#4B5550]" />
            Restaurar backup JSON
          </button>
        </div>

        {importFeedback ? (
          <p
            className={`text-sm ${
              importFeedback.type === 'ok' ? 'text-[#15803D]' : 'text-[#B91C1C]'
            }`}
          >
            {importFeedback.text}
          </p>
        ) : null}

        <div className="pt-5 border-t border-[#ECEEEB] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-[#111816]">Apagar todos os registros locais</p>
            <p className="text-xs text-[#6B7670]">
              Remove permanentemente todas as notas salvas neste navegador. Exporte um backup antes se desejar.
            </p>
          </div>

          {confirmClear ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-3 py-1.5 text-xs font-medium text-[#4B5550] bg-white border border-[#D4DCD7] rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearDatabase();
                  setConfirmClear(false);
                }}
                className="px-3 py-1.5 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer"
              >
                Confirmar limpeza
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={database.receipts.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors self-start sm:self-auto whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Limpar dados
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
