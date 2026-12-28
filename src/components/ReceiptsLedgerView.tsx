import { useMemo, useState } from 'react';
import {
  Camera,
  Download,
  Pencil,
  ReceiptText,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { PAYMENT_METHODS, type AppView, type Receipt } from '../types/receipt.ts';
import {
  formatCurrency,
  formatDateBR,
  formatMonthLabel,
  formatQuantity,
  roundMoney,
} from '../lib/format.ts';
import { exportReceiptsToCSV } from '../lib/storage.ts';

interface ReceiptsLedgerViewProps {
  receipts: Receipt[];
  selectedReceiptId: string | null;
  onSelectReceipt: (id: string | null) => void;
  onEditReceipt: (receipt: Receipt) => void;
  onDeleteReceipt: (id: string) => void;
  onNavigate: (view: AppView) => void;
}

export default function ReceiptsLedgerView({
  receipts,
  selectedReceiptId,
  onSelectReceipt,
  onEditReceipt,
  onDeleteReceipt,
  onNavigate,
}: ReceiptsLedgerViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [monthFilter, setMonthFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState<string | null>(null);
  const [imageZoomed, setImageZoomed] = useState(false);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const r of receipts) {
      set.add(r.purchaseDate.slice(0, 7));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [receipts]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return receipts.filter((r) => {
      if (monthFilter !== 'all' && !r.purchaseDate.startsWith(monthFilter)) return false;
      if (paymentFilter !== 'all' && r.paymentMethod !== paymentFilter) return false;
      if (!q) return true;
      const inHeader =
        r.storeName.toLowerCase().includes(q) ||
        r.cnpj.toLowerCase().includes(q) ||
        r.receiptNumber.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q);
      if (inHeader) return true;
      return r.items.some((item) => item.name.toLowerCase().includes(q));
    });
  }, [receipts, searchQuery, monthFilter, paymentFilter]);

  const filteredTotal = useMemo(
    () => roundMoney(filtered.reduce((sum, r) => sum + r.total, 0)),
    [filtered]
  );

  const selectedReceipt = useMemo(
    () => receipts.find((r) => r.id === selectedReceiptId) ?? null,
    [receipts, selectedReceiptId]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#111816]">Notas fiscais</h1>
          <p className="text-sm text-[#5B6660] mt-0.5 tabular-nums">
            {filtered.length} {filtered.length === 1 ? 'nota encontrada' : 'notas encontradas'}
            <span aria-hidden="true" className="mx-2 text-[#C2CAC5]">·</span>
            Total: <span className="font-mono font-medium text-[#111816]">{formatCurrency(filteredTotal)}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {filtered.length > 0 ? (
            <button
              type="button"
              onClick={() => exportReceiptsToCSV(filtered)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#111816] bg-white border border-[#D4DCD7] hover:bg-[#F3F5F4] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar CSV
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => onNavigate('scan')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            Nova nota
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8C9891] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por supermercado, produto ou CNPJ..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#DCE2DE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
          />
        </div>

        <select
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          aria-label="Filtrar por mês"
          className="px-3 py-2 text-sm bg-white border border-[#DCE2DE] rounded-lg focus:outline-none focus:border-[#15803D]"
        >
          <option value="all">Todos os meses</option>
          {availableMonths.map((m) => (
            <option key={m} value={m}>
              {formatMonthLabel(m)}
            </option>
          ))}
        </select>

        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value)}
          aria-label="Filtrar por forma de pagamento"
          className="px-3 py-2 text-sm bg-white border border-[#DCE2DE] rounded-lg focus:outline-none focus:border-[#15803D]"
        >
          <option value="all">Todos os pagamentos</option>
          {PAYMENT_METHODS.map((pm) => (
            <option key={pm} value={pm}>
              {pm}
            </option>
          ))}
        </select>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-[#E3E7E4] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-16 text-center space-y-3">
            <ReceiptText className="w-8 h-8 text-[#8C9891] mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-[#111816]">
                {receipts.length === 0
                  ? 'Nenhuma nota fiscal salva ainda'
                  : 'Nenhuma nota corresponde aos filtros aplicados'}
              </p>
              <p className="text-xs text-[#6B7670]">
                {receipts.length === 0
                  ? 'Escaneie sua primeira nota de supermercado para começar o histórico mensal.'
                  : 'Tente limpar a busca ou selecionar outro mês.'}
              </p>
            </div>
            {receipts.length === 0 ? (
              <button
                type="button"
                onClick={() => onNavigate('scan')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Escanear nota
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setMonthFilter('all');
                  setPaymentFilter('all');
                }}
                className="px-4 py-2 text-xs font-medium text-[#111816] bg-[#F3F5F4] hover:bg-[#E7ECE9] rounded-lg cursor-pointer"
              >
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="border-b border-[#E3E7E4] text-left text-xs font-medium text-[#6B7670] bg-[#FAFBF9]">
                  <th className="px-6 py-3 font-medium">Data</th>
                  <th className="px-4 py-3 font-medium">Supermercado</th>
                  <th className="px-4 py-3 font-medium">Pagamento</th>
                  <th className="px-4 py-3 font-medium">Origem</th>
                  <th className="px-4 py-3 font-medium text-right">Itens</th>
                  <th className="px-6 py-3 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEEB]">
                {filtered.map((receipt) => (
                  <tr
                    key={receipt.id}
                    onClick={() => {
                      setConfirmDeleteId(null);
                      onSelectReceipt(receipt.id);
                    }}
                    className={`transition-colors cursor-pointer ${
                      receipt.id === selectedReceiptId ? 'bg-[#F0FDF4]' : 'hover:bg-[#F6F8F6]'
                    }`}
                  >
                    <td className="px-6 py-3 font-mono tabular-nums text-xs text-[#4B5550] whitespace-nowrap">
                      {formatDateBR(receipt.purchaseDate)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#111816] truncate max-w-[260px]">
                        {receipt.storeName}
                      </p>
                      {receipt.receiptNumber ? (
                        <p className="text-xs font-mono text-[#6B7670] tabular-nums">
                          Cupom {receipt.receiptNumber}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-[#4B5550] whitespace-nowrap">
                      {receipt.paymentMethod}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#6B7670] whitespace-nowrap">
                      {receipt.imageObjectPath
                        ? 'Foto salva'
                        : receipt.source === 'photo'
                          ? 'Foto'
                          : 'Manual'}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-right text-[#4B5550]">
                      {receipt.items.length}
                    </td>
                    <td className="px-6 py-3 font-mono tabular-nums text-right font-medium text-[#111816] whitespace-nowrap">
                      {formatCurrency(receipt.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Receipt Detail Drawer */}
      {selectedReceipt && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#111816]/30 backdrop-blur-[1px]"
          onClick={() => {
            setConfirmDeleteId(null);
            onSelectReceipt(null);
          }}
        >
          <aside
            className="w-full max-w-xl bg-white h-full border-l border-[#E3E7E4] flex flex-col shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#E3E7E4] flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-[#111816] truncate">
                  {selectedReceipt.storeName}
                </h2>
                <p className="text-xs text-[#5B6660] mt-0.5 tabular-nums">
                  {formatDateBR(selectedReceipt.purchaseDate)}
                  {selectedReceipt.purchaseTime ? ` · ${selectedReceipt.purchaseTime}` : ''}
                  <span aria-hidden="true" className="mx-1.5 text-[#C2CAC5]">·</span>
                  {selectedReceipt.paymentMethod}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteId(null);
                  onSelectReceipt(null);
                }}
                aria-label="Fechar detalhes da nota"
                className="p-2 text-[#5B6660] hover:text-[#111816] hover:bg-[#F3F5F4] rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pb-5 border-b border-[#ECEEEB]">
                <div>
                  <p className="text-xs text-[#6B7670]">Total pago</p>
                  <p className="text-xl font-semibold font-mono tabular-nums text-[#111816] mt-0.5">
                    {formatCurrency(selectedReceipt.total)}
                  </p>
                </div>
                {selectedReceipt.discount > 0 ? (
                  <div>
                    <p className="text-xs text-[#6B7670]">Descontos</p>
                    <p className="text-base font-medium font-mono tabular-nums text-[#15803D] mt-1">
                      -{formatCurrency(selectedReceipt.discount)}
                    </p>
                  </div>
                ) : null}
                {selectedReceipt.cnpj ? (
                  <div className="col-span-2 sm:col-span-1">
                    <p className="text-xs text-[#6B7670]">CNPJ</p>
                    <p className="text-xs font-mono tabular-nums text-[#111816] mt-1.5">
                      {selectedReceipt.cnpj}
                    </p>
                  </div>
                ) : null}
              </div>

              {selectedReceipt.notes ? (
                <div className="text-sm text-[#4B5550] bg-[#FAFBF9] border border-[#ECEEEB] rounded-lg px-4 py-3">
                  {selectedReceipt.notes}
                </div>
              ) : null}

              {selectedReceipt.imageObjectPath ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#111816]">Imagem da nota</h3>
                    <button
                      type="button"
                      onClick={() => setImageZoomed((z) => !z)}
                      className="text-xs font-medium text-[#15803D] hover:underline cursor-pointer"
                    >
                      {imageZoomed ? 'Ajustar' : 'Ampliar'}
                    </button>
                  </div>
                  {imageFailed === selectedReceipt.imageObjectPath ? (
                    <div className="rounded-lg border border-[#E3E7E4] bg-[#FAFBF9] px-4 py-6 text-center text-xs text-[#6B7670]">
                      Não foi possível carregar a foto do bucket{' '}
                      <span className="font-mono">{selectedReceipt.imageBucket || 'optimize-notas-fiscais'}</span>.
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[#E3E7E4] bg-[#F6F8F6] p-2 overflow-auto max-h-[360px]">
                      <img
                        src={`/api/receipts/image?path=${encodeURIComponent(selectedReceipt.imageObjectPath)}`}
                        alt={`Nota fiscal de ${selectedReceipt.storeName}`}
                        referrerPolicy="no-referrer"
                        onError={() => setImageFailed(selectedReceipt.imageObjectPath ?? null)}
                        className={`rounded-md mx-auto transition-transform ${
                          imageZoomed ? 'w-[175%] max-w-none' : 'w-full h-auto object-contain'
                        }`}
                      />
                    </div>
                  )}
                  <p className="text-[11px] font-mono text-[#6B7670] truncate">
                    {selectedReceipt.imageBucket || 'optimize-notas-fiscais'}/{selectedReceipt.imageObjectPath}
                  </p>
                </div>
              ) : null}

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#111816]">
                  Itens ({selectedReceipt.items.length})
                </h3>
                {selectedReceipt.items.length === 0 ? (
                  <p className="text-sm text-[#6B7670]">Nenhum item detalhado nesta nota.</p>
                ) : (
                  <div className="divide-y divide-[#ECEEEB] border border-[#E3E7E4] rounded-lg">
                    {selectedReceipt.items.map((item) => (
                      <div key={item.id} className="px-4 py-3 flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111816]">{item.name}</p>
                          <p className="text-xs text-[#6B7670] mt-0.5 tabular-nums">
                            {item.category}
                            <span aria-hidden="true" className="mx-1.5 text-[#C2CAC5]">·</span>
                            {formatQuantity(item.quantity)} {item.unit} × {formatCurrency(item.unitPrice)}
                          </p>
                        </div>
                        <p className="text-sm font-mono tabular-nums font-medium text-[#111816] shrink-0">
                          {formatCurrency(item.totalPrice)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#E3E7E4] bg-[#FAFBF9] flex items-center justify-between gap-3">
              {confirmDeleteId === selectedReceipt.id ? (
                <div className="flex items-center gap-2 w-full justify-between">
                  <span className="text-xs font-medium text-[#991B1B]">
                    Excluir esta nota permanentemente?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-3 py-1.5 text-xs font-medium text-[#4B5550] bg-white border border-[#D4DCD7] rounded-lg cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteReceipt(selectedReceipt.id);
                        setConfirmDeleteId(null);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer"
                    >
                      Confirmar exclusão
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selectedReceipt.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectReceipt(null);
                      onEditReceipt(selectedReceipt);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#111816] bg-white border border-[#D4DCD7] hover:bg-[#F3F5F4] rounded-lg transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Editar nota
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
