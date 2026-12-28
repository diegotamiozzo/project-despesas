import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  ReceiptText,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  SUPERMARKET_CATEGORIES,
  type AppView,
  type BudgetSettings,
  type Receipt,
  type SupermarketCategory,
} from '../types/receipt.ts';
import { CATEGORY_COLORS } from '../lib/categories.ts';
import {
  formatCurrency,
  formatDateBR,
  formatMonthLabel,
  formatShortMonth,
  roundMoney,
  shiftMonthKey,
} from '../lib/format.ts';

interface OverviewViewProps {
  receipts: Receipt[];
  budget: BudgetSettings;
  selectedMonth: string;
  onChangeMonth: (monthKey: string) => void;
  onNavigate: (view: AppView) => void;
  onOpenManual: () => void;
  onOpenReceipt: (receiptId: string) => void;
}

export default function OverviewView({
  receipts,
  budget,
  selectedMonth,
  onChangeMonth,
  onNavigate,
  onOpenManual,
  onOpenReceipt,
}: OverviewViewProps) {
  const monthReceipts = useMemo(
    () => receipts.filter((r) => r.purchaseDate.startsWith(selectedMonth)),
    [receipts, selectedMonth]
  );

  const monthTotal = useMemo(
    () => roundMoney(monthReceipts.reduce((sum, r) => sum + r.total, 0)),
    [monthReceipts]
  );

  const monthItemsCount = useMemo(
    () => monthReceipts.reduce((sum, r) => sum + r.items.length, 0),
    [monthReceipts]
  );

  const averageTicket = useMemo(
    () => (monthReceipts.length > 0 ? roundMoney(monthTotal / monthReceipts.length) : 0),
    [monthTotal, monthReceipts.length]
  );

  const totalDiscount = useMemo(
    () => roundMoney(monthReceipts.reduce((sum, r) => sum + r.discount, 0)),
    [monthReceipts]
  );

  const budgetPct = budget.monthlyTarget > 0 ? Math.round((monthTotal / budget.monthlyTarget) * 100) : 0;
  const budgetRemaining = roundMoney(budget.monthlyTarget - monthTotal);

  const previousMonthKey = shiftMonthKey(selectedMonth, -1);
  const previousMonthTotal = useMemo(
    () =>
      roundMoney(
        receipts
          .filter((r) => r.purchaseDate.startsWith(previousMonthKey))
          .reduce((sum, r) => sum + r.total, 0)
      ),
    [receipts, previousMonthKey]
  );

  const deltaVsPrevMonth =
    previousMonthTotal > 0 ? Math.round(((monthTotal - previousMonthTotal) / previousMonthTotal) * 100) : null;

  const sixMonthSeries = useMemo(() => {
    const keys: string[] = [];
    for (let i = -5; i <= 0; i++) {
      keys.push(shiftMonthKey(selectedMonth, i));
    }
    return keys.map((key) => {
      const total = roundMoney(
        receipts.filter((r) => r.purchaseDate.startsWith(key)).reduce((sum, r) => sum + r.total, 0)
      );
      return {
        monthKey: key,
        label: formatShortMonth(key),
        total,
        isSelected: key === selectedMonth,
      };
    });
  }, [receipts, selectedMonth]);

  const categoryTotals = useMemo(() => {
    const map = new Map<SupermarketCategory, number>();
    for (const cat of SUPERMARKET_CATEGORIES) {
      map.set(cat, 0);
    }
    for (const r of monthReceipts) {
      if (r.items.length === 0) {
        map.set('Outros', roundMoney((map.get('Outros') ?? 0) + r.total));
      } else {
        for (const item of r.items) {
          map.set(item.category, roundMoney((map.get(item.category) ?? 0) + item.totalPrice));
        }
      }
    }
    const itemsSum = Array.from(map.values()).reduce((a, b) => a + b, 0);
    return SUPERMARKET_CATEGORIES.map((cat) => {
      const value = roundMoney(map.get(cat) ?? 0);
      const target = budget.categoryTargets[cat] ?? 0;
      const share = itemsSum > 0 ? Math.round((value / itemsSum) * 100) : 0;
      return {
        category: cat,
        value,
        share,
        target,
        color: CATEGORY_COLORS[cat],
      };
    })
      .filter((entry) => entry.value > 0 || entry.target > 0)
      .sort((a, b) => b.value - a.value);
  }, [monthReceipts, budget.categoryTargets]);

  const paymentSummary = useMemo(() => {
    const map = new Map<string, { method: string; total: number; count: number }>();
    for (const r of monthReceipts) {
      const curr = map.get(r.paymentMethod) ?? { method: r.paymentMethod, total: 0, count: 0 };
      curr.total = roundMoney(curr.total + r.total);
      curr.count += 1;
      map.set(r.paymentMethod, curr);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [monthReceipts]);

  if (receipts.length === 0) {
    return (
      <div className="space-y-8">
        <section className="grid grid-cols-1 lg:grid-cols-12 items-stretch bg-white border border-[#E3E7E4] rounded-xl overflow-hidden">
          <div className="lg:col-span-7 p-8 sm:p-10 lg:p-12 flex flex-col justify-between gap-8">
            <div className="space-y-4">
              <p className="text-xs font-medium text-[#15803D] tracking-wide">
                Controle mensal da família
              </p>
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#111816] leading-[1.15] text-balance">
                Fotografe a nota fiscal e organize os gastos de supermercado
              </h1>
              <p className="text-[15px] leading-relaxed text-[#4B5550] max-w-xl">
                Cada cupom fiscal é lido automaticamente com todos os itens, quantidades,
                preços unitários e categorias. Os dados ficam salvos neste navegador com
                exportação para Excel (CSV) e backup JSON quando você precisar.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('scan')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Escanear primeira nota
              </button>
              <button
                type="button"
                onClick={onOpenManual}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#111816] bg-[#F3F5F4] hover:bg-[#E7ECE9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                Lançar manualmente
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[260px] lg:min-h-0 bg-[#ECEEEB]">
            <img
              src="/src/assets/images/empty_receipt_desk_1797619751937.jpg"
              alt="Nota fiscal dobrada sobre bancada clara com ervas frescas e peras"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-right lg:h-full"
            />
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-[#E3E7E4] rounded-xl p-6 space-y-2">
            <p className="text-xs font-mono text-[#6B7670] tabular-nums">01.</p>
            <h2 className="text-base font-semibold text-[#111816]">Leitura automática da nota</h2>
            <p className="text-sm text-[#4B5550] leading-relaxed">
              Envie uma foto da NFC-e ou cupom fiscal e revise os itens antes de confirmar no controle mensal.
            </p>
          </div>
          <div className="bg-white border border-[#E3E7E4] rounded-xl p-6 space-y-2">
            <p className="text-xs font-mono text-[#6B7670] tabular-nums">02.</p>
            <h2 className="text-base font-semibold text-[#111816]">Gastos por categoria</h2>
            <p className="text-sm text-[#4B5550] leading-relaxed">
              Acompanhe quanto vai para açougue, hortifrúti, mercearia, laticínios e limpeza em cada mês.
            </p>
          </div>
          <div className="bg-white border border-[#E3E7E4] rounded-xl p-6 space-y-2">
            <p className="text-xs font-mono text-[#6B7670] tabular-nums">03.</p>
            <h2 className="text-base font-semibold text-[#111816]">Histórico de preços</h2>
            <p className="text-sm text-[#4B5550] leading-relaxed">
              Compare o menor, maior e último preço pago em cada produto entre os supermercados da família.
            </p>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#111816]">
            Visão geral do mês
          </h1>
          <p className="text-sm text-[#5B6660] mt-0.5">
            {monthReceipts.length} {monthReceipts.length === 1 ? 'nota registrada' : 'notas registradas'}
            <span aria-hidden="true" className="mx-2 text-[#C2CAC5]">·</span>
            {monthItemsCount} {monthItemsCount === 1 ? 'item' : 'itens'}
            {totalDiscount > 0 ? (
              <>
                <span aria-hidden="true" className="mx-2 text-[#C2CAC5]">·</span>
                {formatCurrency(totalDiscount)} em descontos
              </>
            ) : null}
          </p>
        </div>

        <div className="inline-flex items-center bg-white border border-[#E3E7E4] rounded-lg p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonthKey(selectedMonth, -1))}
            aria-label="Mês anterior"
            className="p-2 rounded-md text-[#4B5550] hover:text-[#111816] hover:bg-[#F3F5F4] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-4 text-sm font-medium text-[#111816] min-w-[152px] text-center whitespace-nowrap">
            {formatMonthLabel(selectedMonth)}
          </span>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonthKey(selectedMonth, 1))}
            aria-label="Próximo mês"
            className="p-2 rounded-md text-[#4B5550] hover:text-[#111816] hover:bg-[#F3F5F4] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-[#E3E7E4] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#E3E7E4]">
        <div className="p-6 space-y-1.5">
          <p className="text-xs font-medium text-[#5B6660]">Total gasto no mês</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#111816]">
            {formatCurrency(monthTotal)}
          </p>
          <p className="text-xs text-[#6B7670] tabular-nums">
            {deltaVsPrevMonth === null
              ? 'Sem base no mês anterior'
              : `${deltaVsPrevMonth > 0 ? '+' : ''}${deltaVsPrevMonth}% vs. ${formatShortMonth(previousMonthKey)} (${formatCurrency(previousMonthTotal)})`}
          </p>
        </div>

        <div className="p-6 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#5B6660]">Meta mensal</p>
            <button
              type="button"
              onClick={() => onNavigate('budget')}
              className="text-xs font-medium text-[#15803D] hover:underline whitespace-nowrap cursor-pointer"
            >
              Ajustar
            </button>
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#111816]">
            {formatCurrency(budget.monthlyTarget)}
          </p>
          {budget.monthlyTarget > 0 ? (
            <div className="space-y-1.5">
              <div className="h-1.5 w-full bg-[#ECEEEB] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    budgetPct > 100
                      ? 'bg-[#B91C1C]'
                      : budgetPct >= 85
                        ? 'bg-[#B45309]'
                        : 'bg-[#15803D]'
                  }`}
                  style={{ width: `${Math.min(100, budgetPct)}%` }}
                />
              </div>
              <p
                className={`text-xs flex items-center gap-1 tabular-nums ${
                  budgetPct > 100
                    ? 'text-[#B91C1C]'
                    : budgetPct >= 85
                      ? 'text-[#B45309]'
                      : 'text-[#5B6660]'
                }`}
              >
                {budgetPct > 100 ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Acima em {formatCurrency(Math.abs(budgetRemaining))} ({budgetPct}%)
                  </>
                ) : (
                  <>
                    {budgetPct}% usado · Restam {formatCurrency(budgetRemaining)}
                  </>
                )}
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#6B7670]">Defina uma meta na aba Orçamento</p>
          )}
        </div>

        <div className="p-6 space-y-1.5">
          <p className="text-xs font-medium text-[#5B6660]">Ticket médio</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#111816]">
            {formatCurrency(averageTicket)}
          </p>
          <p className="text-xs text-[#6B7670] tabular-nums">
            {monthReceipts.length} {monthReceipts.length === 1 ? 'compra no período' : 'compras no período'}
          </p>
        </div>

        <div className="p-6 space-y-1.5">
          <p className="text-xs font-medium text-[#5B6660]">Itens registrados</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#111816]">
            {monthItemsCount}
          </p>
          <p className="text-xs text-[#6B7670] tabular-nums">
            {categoryTotals.filter((c) => c.value > 0).length} categorias ativas no mês
          </p>
        </div>
      </div>

      {/* Main Analytics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-[#E3E7E4] rounded-xl p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <h2 className="text-base font-semibold text-[#111816]">
                Evolução dos últimos 6 meses
              </h2>
              <p className="text-xs text-[#6B7670] mt-0.5">
                Clique em uma barra para abrir o mês selecionado
              </p>
            </div>
            {budget.monthlyTarget > 0 ? (
              <span className="text-xs font-mono text-[#6B7670] tabular-nums whitespace-nowrap">
                Meta: {formatCurrency(budget.monthlyTarget)}
              </span>
            ) : null}
          </div>

          <div className="h-[260px] w-full mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sixMonthSeries}
                margin={{ top: 12, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEEEB" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#5B6660', fontSize: 12 }}
                  axisLine={{ stroke: '#E3E7E4' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#6B7670', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(val: number) =>
                    val >= 1000 ? `R$${(val / 1000).toFixed(1)}k` : `R$${val}`
                  }
                  width={56}
                />
                <Tooltip
                  cursor={{ fill: '#F3F5F4' }}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E3E7E4',
                    borderRadius: '8px',
                    fontSize: '12px',
                    boxShadow: '0 4px 12px rgba(17,24,22,0.06)',
                  }}
                  formatter={(value: unknown) => [formatCurrency(Number(value)), 'Total gasto']}
                />
                {budget.monthlyTarget > 0 ? (
                  <ReferenceLine
                    y={budget.monthlyTarget}
                    stroke="#B45309"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />
                ) : null}
                <Bar
                  dataKey="total"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={48}
                  cursor="pointer"
                  onClick={(barData) => {
                    const payload = barData?.payload as { monthKey?: string } | undefined;
                    if (payload && typeof payload.monthKey === 'string') {
                      onChangeMonth(payload.monthKey);
                    }
                  }}
                >
                  {sixMonthSeries.map((entry) => (
                    <Cell
                      key={entry.monthKey}
                      fill={entry.isSelected ? '#15803D' : '#CBD5CE'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E3E7E4] rounded-xl p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-semibold text-[#111816]">Gastos por categoria</h2>
              <p className="text-xs text-[#6B7670] mt-0.5">{formatMonthLabel(selectedMonth)}</p>
            </div>
          </div>

          {categoryTotals.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 gap-2">
              <p className="text-sm text-[#5B6660]">Nenhuma compra registrada neste mês.</p>
              <button
                type="button"
                onClick={() => onNavigate('scan')}
                className="text-sm font-medium text-[#15803D] hover:underline cursor-pointer"
              >
                Escanear nota para {formatShortMonth(selectedMonth)}
              </button>
            </div>
          ) : (
            <div className="space-y-4 overflow-y-auto max-h-[260px] pr-1">
              {categoryTotals.map((entry) => {
                const overCategoryTarget = entry.target > 0 && entry.value > entry.target;
                return (
                  <div key={entry.category} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-[#111816] font-medium truncate">
                        {entry.category}
                      </span>
                      <div className="flex items-center gap-2 font-mono tabular-nums shrink-0 text-xs">
                        <span className="text-[#6B7670]">{entry.share}%</span>
                        <span className="text-[#111816] font-medium">
                          {formatCurrency(entry.value)}
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full bg-[#ECEEEB] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{
                          width: `${Math.min(100, entry.target > 0 ? Math.round((entry.value / entry.target) * 100) : entry.share)}%`,
                          backgroundColor: overCategoryTarget ? '#B91C1C' : entry.color,
                        }}
                      />
                    </div>
                    {entry.target > 0 ? (
                      <p
                        className={`text-[11px] font-mono tabular-nums ${
                          overCategoryTarget ? 'text-[#B91C1C]' : 'text-[#6B7670]'
                        }`}
                      >
                        {overCategoryTarget
                          ? `Meta excedida (${formatCurrency(entry.target)})`
                          : `Meta: ${formatCurrency(entry.target)}`}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Recent Receipts + Payment Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-[#E3E7E4] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E3E7E4] flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-[#111816]">
              Notas de {formatMonthLabel(selectedMonth)}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('receipts')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ver todas
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {monthReceipts.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-3">
              <ReceiptText className="w-7 h-7 text-[#8C9891] mx-auto" />
              <p className="text-sm text-[#5B6660]">
                Nenhuma nota fiscal lançada em {formatMonthLabel(selectedMonth)}.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('scan')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Escanear nota
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E3E7E4] text-left text-xs font-medium text-[#6B7670]">
                    <th className="px-6 py-3 font-medium">Data</th>
                    <th className="px-4 py-3 font-medium">Supermercado</th>
                    <th className="px-4 py-3 font-medium">Pagamento</th>
                    <th className="px-4 py-3 font-medium text-right">Itens</th>
                    <th className="px-6 py-3 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEEB]">
                  {monthReceipts.slice(0, 6).map((receipt) => (
                    <tr
                      key={receipt.id}
                      onClick={() => onOpenReceipt(receipt.id)}
                      className="hover:bg-[#F6F8F6] transition-colors cursor-pointer"
                    >
                      <td className="px-6 py-3 font-mono tabular-nums text-xs text-[#4B5550] whitespace-nowrap">
                        {formatDateBR(receipt.purchaseDate)}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#111816] max-w-[220px] truncate">
                        {receipt.storeName}
                      </td>
                      <td className="px-4 py-3 text-[#5B6660] whitespace-nowrap">
                        {receipt.paymentMethod}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-right text-[#5B6660]">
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

        <div className="lg:col-span-4 bg-white border border-[#E3E7E4] rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#111816]">Formas de pagamento</h2>
          {paymentSummary.length === 0 ? (
            <p className="text-sm text-[#6B7670]">Sem registros neste mês.</p>
          ) : (
            <div className="divide-y divide-[#ECEEEB]">
              {paymentSummary.map((item) => (
                <div key={item.method} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#111816]">{item.method}</p>
                    <p className="text-xs text-[#6B7670]">
                      {item.count} {item.count === 1 ? 'compra' : 'compras'}
                    </p>
                  </div>
                  <p className="text-sm font-mono tabular-nums font-medium text-[#111816]">
                    {formatCurrency(item.total)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
