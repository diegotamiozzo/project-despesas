export const SUPERMARKET_CATEGORIES = [
  'Mercearia Básica',
  'Hortifrúti',
  'Açougue e Peixaria',
  'Frios e Laticínios',
  'Padaria e Matinais',
  'Bebidas',
  'Limpeza',
  'Higiene e Perfumaria',
  'Bazar e Utilidades',
  'Congelados e Pratos Prontos',
  'Doces e Snacks',
  'Pet Shop',
  'Outros',
] as const;

export type SupermarketCategory = (typeof SUPERMARKET_CATEGORIES)[number];

export const PAYMENT_METHODS = [
  'Cartão de crédito',
  'Cartão de débito',
  'Pix',
  'Vale-alimentação',
  'Dinheiro',
  'Outro',
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface ReceiptItem {
  id: string;
  name: string;
  code: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
  category: SupermarketCategory;
}

export interface Receipt {
  id: string;
  storeName: string;
  cnpj: string;
  purchaseDate: string; // YYYY-MM-DD
  purchaseTime: string; // HH:MM
  receiptNumber: string;
  paymentMethod: PaymentMethod;
  subtotal: number;
  discount: number;
  total: number;
  notes: string;
  createdAt: string;
  source: 'photo' | 'manual';
  imageObjectPath?: string;
  imageBucket?: string;
  items: ReceiptItem[];
}

export interface ParsedReceiptDraft {
  storeName: string;
  cnpj: string;
  purchaseDate: string;
  purchaseTime: string;
  receiptNumber: string;
  paymentMethod: PaymentMethod;
  subtotal: number;
  discount: number;
  total: number;
  isSupermarketReceipt: boolean;
  confidenceNotes: string;
  items: Omit<ReceiptItem, 'id'>[];
}

export interface BudgetSettings {
  monthlyTarget: number;
  categoryTargets: Partial<Record<SupermarketCategory, number>>;
}

export interface AppDatabase {
  version: number;
  receipts: Receipt[];
  budget: BudgetSettings;
}

export type AppView = 'overview' | 'scan' | 'receipts' | 'products' | 'budget';

export interface ProductAggregate {
  key: string;
  name: string;
  category: SupermarketCategory;
  unit: string;
  purchaseCount: number;
  totalQuantity: number;
  totalSpent: number;
  minUnitPrice: number;
  maxUnitPrice: number;
  lastUnitPrice: number;
  previousUnitPrice: number | null;
  lastPurchaseDate: string;
  lastStoreName: string;
  history: Array<{
    date: string;
    storeName: string;
    unitPrice: number;
    quantity: number;
    receiptId: string;
  }>;
}
