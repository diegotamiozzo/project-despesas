import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Minus,
  Search,
  ShoppingBasket,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SUPERMARKET_CATEGORIES, type ProductAggregate, type Receipt } from '../types/receipt.ts';
import { aggregateProducts } from '../lib/storage.ts';
import { formatCurrency, formatDateBR, formatQuantity } from '../lib/format.ts';

interface ProductsTrackerViewProps {
  receipts: Receipt[];
  onOpenReceipt: (receiptId: string) => void;
}

type SortKey = 'totalSpent' | 'purchaseCount' | 'priceChange' | 'lastUnitPrice';

export default function ProductsTrackerView({
  receipts,
  onOpenReceipt,
}: ProductsTrackerViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState<SortKey>('totalSpent');
  const [selectedProductKey, setSelectedProductKey] = useState<string | null>(null);

  const products = useMemo(() => aggregateProducts(receipts), [receipts]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.lastStoreName.toLowerCase().includes(q)
      );
    });

    const getDeltaPct = (p: ProductAggregate) => {
      if (p.previousUnitPrice === null || p.previousUnitPrice <= 0) return -999;
      return ((p.lastUnitPrice - p.previousUnitPrice) / p.previousUnitPrice) * 100;
    };

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'purchaseCount':
          return b.purchaseCount - a.purchaseCount || b.totalSpent - a.totalSpent;
        case 'priceChange':
          return getDeltaPct(b) - getDeltaPct(a);
        case 'lastUnitPrice':
          return b.lastUnitPrice - a.lastUnitPrice;
        case 'totalSpent':
        default:
          return b.totalSpent - a.totalSpent;
      }
    });
  }, [products, searchQuery, categoryFilter, sortBy]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.key === selectedProductKey) ?? null,
    [products, selectedProductKey]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#111816]">
          Produtos e variação de preços
        </h1>
        <p className="text-sm text-[#5B6660] mt-0.5 tabular-nums">
          {products.length} {products.length === 1 ? 'produto único catalogado' : 'produtos únicos catalogados'} a partir das notas salvas
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8C9891] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar produto (ex: leite, arroz, café)..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#DCE2DE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filtrar por categoria"
          className="px-3 py-2 text-sm bg-white border border-[#DCE2DE] rounded-lg focus:outline-none focus:border-[#15803D]"
        >
          <option value="all">Todas as categorias</option>
          {SUPERMARKET_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          aria-label="Ordenar produtos"
          className="px-3 py-2 text-sm bg-white border border-[#DCE2DE] rounded-lg focus:outline-none focus:border-[#15803D]"
        >
          <option value="totalSpent">Maior gasto total</option>
          <option value="purchaseCount">Mais comprados</option>
          <option value="priceChange">Maior alta de preço</option>
          <option value="lastUnitPrice">Maior preço unitário</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-[#E3E7E4] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-16 text-center space-y-2">
            <ShoppingBasket className="w-8 h-8 text-[#8C9891] mx-auto" />
            <p className="text-sm font-medium text-[#111816]">
              {products.length === 0
                ? 'Nenhum produto registrado ainda'
                : 'Nenhum produto encontrado para este filtro'}
            </p>
            <p className="text-xs text-[#6B7670]">
              Os itens das notas fiscais lidas aparecem aqui automaticamente para comparar preços.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="border-b border-[#E3E7E4] text-left text-xs font-medium text-[#6B7670] bg-[#FAFBF9]">
                  <th className="px-6 py-3 font-medium">Produto</th>
                  <th className="px-4 py-3 font-medium text-right">Compras</th>
                  <th className="px-4 py-3 font-medium text-right">Qtd total</th>
                  <th className="px-4 py-3 font-medium text-right">Último preço</th>
                  <th className="px-4 py-3 font-medium text-right">Faixa (mín – máx)</th>
                  <th className="px-4 py-3 font-medium text-right">Variação</th>
                  <th className="px-6 py-3 font-medium text-right">Total gasto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEEB]">
                {filtered.map((product) => {
                  const pctChange =
                    product.previousUnitPrice !== null && product.previousUnitPrice > 0
                      ? Math.round(
                          ((product.lastUnitPrice - product.previousUnitPrice) /
                            product.previousUnitPrice) *
                            100
                        )
                      : null;

                  return (
                    <tr
                      key={product.key}
                      onClick={() => setSelectedProductKey(product.key)}
                      className="hover:bg-[#F6F8F6] transition-colors cursor-pointer"
                    >
                      <td className="px-6 py-3">
                        <p className="font-medium text-[#111816]">{product.name}</p>
                        <p className="text-xs text-[#6B7670]">
                          {product.category}
                          <span aria-hidden="true" className="mx-1.5 text-[#C2CAC5]">·</span>
                          {product.lastStoreName}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-right text-[#4B5550]">
                        {product.purchaseCount}×
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-right text-[#4B5550] whitespace-nowrap">
                        {formatQuantity(product.totalQuantity)} {product.unit}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-right font-medium text-[#111816] whitespace-nowrap">
                        {formatCurrency(product.lastUnitPrice)}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-right text-xs text-[#6B7670] whitespace-nowrap">
                        {formatCurrency(product.minUnitPrice)} – {formatCurrency(product.maxUnitPrice)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {pctChange === null ? (
                          <span className="text-xs text-[#8C9891]">1ª compra</span>
                        ) : pctChange > 0 ? (
                          <span className="inline-flex items-center justify-end gap-0.5 text-xs font-mono tabular-nums text-[#B91C1C]">
                            <ArrowUpRight className="w-3.5 h-3.5" />+{pctChange}%
                          </span>
                        ) : pctChange < 0 ? (
                          <span className="inline-flex items-center justify-end gap-0.5 text-xs font-mono tabular-nums text-[#15803D]">
                            <ArrowDownRight className="w-3.5 h-3.5" />
                            {pctChange}%
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-end gap-0.5 text-xs font-mono tabular-nums text-[#6B7670]">
                            <Minus className="w-3 h-3" />
                            0%
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-3 font-mono tabular-nums text-right font-medium text-[#111816] whitespace-nowrap">
                        {formatCurrency(product.totalSpent)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Product Price History Drawer */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#111816]/30 backdrop-blur-[1px]"
          onClick={() => setSelectedProductKey(null)}
        >
          <aside
            className="w-full max-w-lg bg-white h-full border-l border-[#E3E7E4] flex flex-col shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#E3E7E4] flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-[#111816]">{selectedProduct.name}</h2>
                <p className="text-xs text-[#6B7670] mt-0.5">
                  {selectedProduct.category}
                  <span aria-hidden="true" className="mx-1.5 text-[#C2CAC5]">·</span>
                  {selectedProduct.purchaseCount}{' '}
                  {selectedProduct.purchaseCount === 1 ? 'registro' : 'registros'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProductKey(null)}
                aria-label="Fechar histórico"
                className="p-2 text-[#5B6660] hover:text-[#111816] hover:bg-[#F3F5F4] rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              <div className="grid grid-cols-3 gap-4 pb-5 border-b border-[#ECEEEB]">
                <div>
                  <p className="text-xs text-[#6B7670]">Menor</p>
                  <p className="text-base font-semibold font-mono tabular-nums text-[#15803D] mt-0.5">
                    {formatCurrency(selectedProduct.minUnitPrice)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6B7670]">Último</p>
                  <p className="text-base font-semibold font-mono tabular-nums text-[#111816] mt-0.5">
                    {formatCurrency(selectedProduct.lastUnitPrice)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6B7670]">Maior</p>
                  <p className="text-base font-semibold font-mono tabular-nums text-[#B91C1C] mt-0.5">
                    {formatCurrency(selectedProduct.maxUnitPrice)}
                  </p>
                </div>
              </div>

              {selectedProduct.history.length >= 2 ? (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#111816]">Evolução do preço unitário</h3>
                  <div className="h-[200px] w-full pt-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={selectedProduct.history.map((h) => ({
                          ...h,
                          shortDate: formatDateBR(h.date).slice(0, 5),
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#ECEEEB" vertical={false} />
                        <XAxis
                          dataKey="shortDate"
                          tick={{ fill: '#6B7670', fontSize: 11 }}
                          axisLine={{ stroke: '#E3E7E4' }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: '#6B7670', fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                          domain={['auto', 'auto']}
                          tickFormatter={(v: number) => `R$${v.toFixed(0)}`}
                          width={48}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#FFFFFF',
                            border: '1px solid #E3E7E4',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                          formatter={(value: unknown) => [formatCurrency(Number(value)), 'Preço unitário']}
                        />
                        <Line
                          type="monotone"
                          dataKey="unitPrice"
                          stroke="#15803D"
                          strokeWidth={2}
                          dot={{ r: 3.5, fill: '#15803D' }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              ) : null}

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#111816]">Histórico de compras</h3>
                <div className="divide-y divide-[#ECEEEB] border border-[#E3E7E4] rounded-lg">
                  {[...selectedProduct.history].reverse().map((entry, idx) => (
                    <button
                      key={`${entry.receiptId}_${idx}`}
                      type="button"
                      onClick={() => {
                        setSelectedProductKey(null);
                        onOpenReceipt(entry.receiptId);
                      }}
                      className="w-full px-4 py-3 text-left flex items-center justify-between gap-4 hover:bg-[#F6F8F6] transition-colors cursor-pointer"
                    >
                      <div>
                        <p className="text-sm font-medium text-[#111816]">{entry.storeName}</p>
                        <p className="text-xs text-[#6B7670] font-mono tabular-nums mt-0.5">
                          {formatDateBR(entry.date)} · {formatQuantity(entry.quantity)} {selectedProduct.unit}
                        </p>
                      </div>
                      <p className="text-sm font-mono tabular-nums font-medium text-[#111816]">
                        {formatCurrency(entry.unitPrice)}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
