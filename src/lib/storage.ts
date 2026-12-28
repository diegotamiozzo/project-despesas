import {
  PAYMENT_METHODS,
  SUPERMARKET_CATEGORIES,
  type AppDatabase,
  type BudgetSettings,
  type PaymentMethod,
  type ProductAggregate,
  type Receipt,
  type ReceiptItem,
  type SupermarketCategory,
} from '../types/receipt.ts';
import { createId, normalizeProductKey, roundMoney } from './format.ts';

const STORAGE_KEY = 'despensa_familia_db_v1';

export const DEFAULT_BUDGET: BudgetSettings = {
  monthlyTarget: 1800,
  categoryTargets: {},
};

export function createEmptyDatabase(): AppDatabase {
  return {
    version: 1,
    receipts: [],
    budget: { ...DEFAULT_BUDGET },
  };
}

const LEGACY_CATEGORY_MAP: Record<string, SupermarketCategory> = {
  Mercearia: 'Mercearia Básica',
  'Açougue & Peixaria': 'Açougue e Peixaria',
  'Laticínios & Ovos': 'Frios e Laticínios',
  Padaria: 'Padaria e Matinais',
  Congelados: 'Congelados e Pratos Prontos',
  'Higiene Pessoal': 'Higiene e Perfumaria',
};

function sanitizeCategory(value: unknown): SupermarketCategory {
  if (typeof value !== 'string') return 'Outros';
  if ((SUPERMARKET_CATEGORIES as readonly string[]).includes(value)) {
    return value as SupermarketCategory;
  }
  if (value in LEGACY_CATEGORY_MAP) {
    return LEGACY_CATEGORY_MAP[value];
  }
  return 'Outros';
}

function sanitizeCategoryKey(key: string): SupermarketCategory | null {
  if ((SUPERMARKET_CATEGORIES as readonly string[]).includes(key)) {
    return key as SupermarketCategory;
  }
  if (key in LEGACY_CATEGORY_MAP) {
    return LEGACY_CATEGORY_MAP[key];
  }
  return null;
}

function sanitizePaymentMethod(value: unknown): PaymentMethod {
  if (typeof value === 'string' && (PAYMENT_METHODS as readonly string[]).includes(value)) {
    return value as PaymentMethod;
  }
  return 'Outro';
}

function sanitizeItem(raw: unknown): ReceiptItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) return null;
  const quantity = Number(obj.quantity);
  const safeQty = Number.isFinite(quantity) && quantity > 0 ? Math.round(quantity * 1000) / 1000 : 1;
  const unitPrice = roundMoney(Number(obj.unitPrice));
  const rawTotal = roundMoney(Number(obj.totalPrice));
  const totalPrice = rawTotal >= 0 ? rawTotal : roundMoney(safeQty * unitPrice);

  return {
    id: typeof obj.id === 'string' && obj.id ? obj.id : createId('item'),
    name,
    code: typeof obj.code === 'string' ? obj.code.trim() : '',
    quantity: safeQty,
    unit: typeof obj.unit === 'string' && obj.unit.trim() ? obj.unit.trim().toUpperCase().slice(0, 8) : 'UN',
    unitPrice: unitPrice >= 0 ? unitPrice : 0,
    totalPrice,
    category: sanitizeCategory(obj.category),
  };
}

function sanitizeReceipt(raw: unknown): Receipt | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const purchaseDate = typeof obj.purchaseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.purchaseDate)
    ? obj.purchaseDate
    : '';
  if (!purchaseDate) return null;

  const items = Array.isArray(obj.items)
    ? obj.items.map(sanitizeItem).filter((item): item is ReceiptItem => item !== null)
    : [];

  const itemsTotal = roundMoney(items.reduce((sum, i) => sum + i.totalPrice, 0));
  const discount = Math.max(0, roundMoney(Number(obj.discount)));
  const subtotal = Math.max(0, roundMoney(Number(obj.subtotal) || itemsTotal));
  const total = Math.max(0, roundMoney(Number(obj.total) || Math.max(0, subtotal - discount)));

  const rawImagePath = typeof obj.imageObjectPath === 'string' ? obj.imageObjectPath.trim() : '';
  const imageObjectPath = /^notas\/\d{4}\/\d{2}\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|heic|heif)$/.test(rawImagePath)
    ? rawImagePath
    : undefined;
  const rawBucket = typeof obj.imageBucket === 'string' ? obj.imageBucket.trim() : '';
  const imageBucket = imageObjectPath && /^[a-z0-9._-]+$/.test(rawBucket) ? rawBucket : undefined;

  return {
    id: typeof obj.id === 'string' && obj.id ? obj.id : createId('nota'),
    storeName: typeof obj.storeName === 'string' && obj.storeName.trim() ? obj.storeName.trim() : 'Supermercado',
    cnpj: typeof obj.cnpj === 'string' ? obj.cnpj.trim() : '',
    purchaseDate,
    purchaseTime: typeof obj.purchaseTime === 'string' ? obj.purchaseTime.trim() : '',
    receiptNumber: typeof obj.receiptNumber === 'string' ? obj.receiptNumber.trim() : '',
    paymentMethod: sanitizePaymentMethod(obj.paymentMethod),
    subtotal,
    discount,
    total,
    notes: typeof obj.notes === 'string' ? obj.notes.trim() : '',
    createdAt: typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : new Date().toISOString(),
    source: obj.source === 'photo' ? 'photo' : 'manual',
    ...(imageObjectPath ? { imageObjectPath } : {}),
    ...(imageBucket ? { imageBucket } : {}),
    items,
  };
}

export function loadDatabase(): AppDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyDatabase();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const receipts = Array.isArray(parsed.receipts)
      ? parsed.receipts.map(sanitizeReceipt).filter((r): r is Receipt => r !== null)
      : [];

    const budgetRaw = parsed.budget as Record<string, unknown> | undefined;
    const monthlyTarget = Number(budgetRaw?.monthlyTarget);
    const categoryTargets: Partial<Record<SupermarketCategory, number>> = {};

    if (budgetRaw?.categoryTargets && typeof budgetRaw.categoryTargets === 'object') {
      for (const [key, val] of Object.entries(budgetRaw.categoryTargets as Record<string, unknown>)) {
        const mapped = sanitizeCategoryKey(key);
        if (mapped) {
          const n = Number(val);
          if (Number.isFinite(n) && n >= 0) {
            categoryTargets[mapped] = roundMoney(n);
          }
        }
      }
    }

    return {
      version: 1,
      receipts: receipts.sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.createdAt.localeCompare(a.createdAt)),
      budget: {
        monthlyTarget: Number.isFinite(monthlyTarget) && monthlyTarget >= 0 ? roundMoney(monthlyTarget) : DEFAULT_BUDGET.monthlyTarget,
        categoryTargets,
      },
    };
  } catch {
    return createEmptyDatabase();
  }
}

export function saveDatabase(db: AppDatabase): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

export function findPossibleDuplicate(receipts: Receipt[], candidate: {
  storeName: string;
  purchaseDate: string;
  total: number;
  receiptNumber: string;
}): Receipt | null {
  const normStore = normalizeProductKey(candidate.storeName);
  const cleanNum = candidate.receiptNumber.replace(/\D/g, '');
  return (
    receipts.find((existing) => {
      if (cleanNum && existing.receiptNumber.replace(/\D/g, '') === cleanNum && existing.purchaseDate === candidate.purchaseDate) {
        return true;
      }
      const sameDate = existing.purchaseDate === candidate.purchaseDate;
      const sameTotal = Math.abs(existing.total - candidate.total) < 0.02;
      const sameStore = normStore && normalizeProductKey(existing.storeName) === normStore;
      return sameDate && sameTotal && sameStore;
    }) ?? null
  );
}

export function aggregateProducts(receipts: Receipt[]): ProductAggregate[] {
  const map = new Map<string, ProductAggregate>();
  const chronological = [...receipts].sort(
    (a, b) => a.purchaseDate.localeCompare(b.purchaseDate) || a.createdAt.localeCompare(b.createdAt)
  );

  for (const receipt of chronological) {
    for (const item of receipt.items) {
      const key = normalizeProductKey(item.name);
      if (!key) continue;

      const existing = map.get(key);
      const historyEntry = {
        date: receipt.purchaseDate,
        storeName: receipt.storeName,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        receiptId: receipt.id,
      };

      if (!existing) {
        map.set(key, {
          key,
          name: item.name,
          category: item.category,
          unit: item.unit,
          purchaseCount: 1,
          totalQuantity: item.quantity,
          totalSpent: item.totalPrice,
          minUnitPrice: item.unitPrice,
          maxUnitPrice: item.unitPrice,
          lastUnitPrice: item.unitPrice,
          previousUnitPrice: null,
          lastPurchaseDate: receipt.purchaseDate,
          lastStoreName: receipt.storeName,
          history: [historyEntry],
        });
      } else {
        existing.previousUnitPrice = existing.lastUnitPrice;
        existing.lastUnitPrice = item.unitPrice;
        existing.lastPurchaseDate = receipt.purchaseDate;
        existing.lastStoreName = receipt.storeName;
        existing.category = item.category;
        existing.purchaseCount += 1;
        existing.totalQuantity = Math.round((existing.totalQuantity + item.quantity) * 1000) / 1000;
        existing.totalSpent = roundMoney(existing.totalSpent + item.totalPrice);
        existing.minUnitPrice = Math.min(existing.minUnitPrice, item.unitPrice);
        existing.maxUnitPrice = Math.max(existing.maxUnitPrice, item.unitPrice);
        existing.history.push(historyEntry);
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => b.totalSpent - a.totalSpent);
}

export function exportDatabaseToJSON(db: AppDatabase): void {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `despensa-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function csvCell(value: string | number): string {
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

export function exportReceiptsToCSV(receipts: Receipt[]): void {
  const header = [
    'Data',
    'Hora',
    'Supermercado',
    'CNPJ',
    'Numero Nota',
    'Pagamento',
    'Categoria',
    'Produto',
    'Codigo',
    'Quantidade',
    'Unidade',
    'Preco Unitario',
    'Total Item',
    'Desconto Nota',
    'Total Nota',
  ];

  const rows: string[] = [header.map(csvCell).join(';')];

  for (const r of receipts) {
    if (r.items.length === 0) {
      rows.push(
        [
          r.purchaseDate,
          r.purchaseTime,
          r.storeName,
          r.cnpj,
          r.receiptNumber,
          r.paymentMethod,
          'Outros',
          '(sem itens detalhados)',
          '',
          1,
          'UN',
          r.total.toFixed(2).replace('.', ','),
          r.total.toFixed(2).replace('.', ','),
          r.discount.toFixed(2).replace('.', ','),
          r.total.toFixed(2).replace('.', ','),
        ]
          .map(csvCell)
          .join(';')
      );
      continue;
    }

    for (const item of r.items) {
      rows.push(
        [
          r.purchaseDate,
          r.purchaseTime,
          r.storeName,
          r.cnpj,
          r.receiptNumber,
          r.paymentMethod,
          item.category,
          item.name,
          item.code,
          String(item.quantity).replace('.', ','),
          item.unit,
          item.unitPrice.toFixed(2).replace('.', ','),
          item.totalPrice.toFixed(2).replace('.', ','),
          r.discount.toFixed(2).replace('.', ','),
          r.total.toFixed(2).replace('.', ','),
        ]
          .map(csvCell)
          .join(';')
      );
    }
  }

  const bom = '\uFEFF';
  const blob = new Blob([bom + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `despensa-itens-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseImportedJSON(text: string): { db: AppDatabase | null; error?: string } {
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    if (!raw || !Array.isArray(raw.receipts)) {
      return { db: null, error: 'Arquivo inválido: não contém a lista de notas fiscais.' };
    }
    const receipts = raw.receipts
      .map(sanitizeReceipt)
      .filter((r): r is Receipt => r !== null);
    const budgetRaw = raw.budget as Record<string, unknown> | undefined;
    const monthlyTarget = Number(budgetRaw?.monthlyTarget);
    const categoryTargets: Partial<Record<SupermarketCategory, number>> = {};
    if (budgetRaw?.categoryTargets && typeof budgetRaw.categoryTargets === 'object') {
      for (const [k, v] of Object.entries(budgetRaw.categoryTargets as Record<string, unknown>)) {
        const mapped = sanitizeCategoryKey(k);
        if (mapped) {
          const n = Number(v);
          if (Number.isFinite(n) && n >= 0) {
            categoryTargets[mapped] = roundMoney(n);
          }
        }
      }
    }

    return {
      db: {
        version: 1,
        receipts: receipts.sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.createdAt.localeCompare(a.createdAt)),
        budget: {
          monthlyTarget: Number.isFinite(monthlyTarget) && monthlyTarget >= 0 ? roundMoney(monthlyTarget) : DEFAULT_BUDGET.monthlyTarget,
          categoryTargets,
        },
      },
    };
  } catch {
    return { db: null, error: 'Não foi possível ler o JSON. Verifique se o arquivo está íntegro.' };
  }
}
