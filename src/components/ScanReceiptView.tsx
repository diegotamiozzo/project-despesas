import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Check,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  PAYMENT_METHODS,
  SUPERMARKET_CATEGORIES,
  type ParsedReceiptDraft,
  type PaymentMethod,
  type Receipt,
  type ReceiptItem,
  type SupermarketCategory,
} from '../types/receipt.ts';
import { createId, formatCurrency, formatDateBR, getTodayISO, roundMoney } from '../lib/format.ts';
import { prepareReceiptImage } from '../lib/image.ts';
import { findPossibleDuplicate } from '../lib/storage.ts';

interface ScanReceiptViewProps {
  existingReceipts: Receipt[];
  onSaveReceipt: (receipt: Receipt) => void;
  editingReceipt?: Receipt | null;
  initialMode?: 'photo' | 'manual';
  onCancelEdit?: () => void;
}

type DraftItem = ReceiptItem;

function makeEmptyItem(): DraftItem {
  return {
    id: createId('item'),
    name: '',
    code: '',
    quantity: 1,
    unit: 'UN',
    unitPrice: 0,
    totalPrice: 0,
    category: 'Mercearia Básica',
  };
}

function makeManualDraft(): {
  storeName: string;
  cnpj: string;
  purchaseDate: string;
  purchaseTime: string;
  receiptNumber: string;
  paymentMethod: PaymentMethod;
  discount: number;
  total: number;
  notes: string;
  source: 'photo' | 'manual';
  items: DraftItem[];
} {
  return {
    storeName: '',
    cnpj: '',
    purchaseDate: getTodayISO(),
    purchaseTime: '',
    receiptNumber: '',
    paymentMethod: 'Cartão de crédito',
    discount: 0,
    total: 0,
    notes: '',
    source: 'manual',
    items: [makeEmptyItem()],
  };
}

function parseNumberInput(value: string): number {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  let normalized = trimmed;
  if (trimmed.includes(',') && trimmed.includes('.')) {
    normalized = trimmed.replace(/\./g, '').replace(',', '.');
  } else if (trimmed.includes(',')) {
    normalized = trimmed.replace(',', '.');
  }
  normalized = normalized.replace(/[^0-9.-]/g, '');
  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export default function ScanReceiptView({
  existingReceipts,
  onSaveReceipt,
  editingReceipt = null,
  initialMode = 'photo',
  onCancelEdit,
}: ScanReceiptViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<'photo' | 'manual'>(
    editingReceipt ? editingReceipt.source : initialMode
  );
  const [isDragging, setIsDragging] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [confidenceNotes, setConfidenceNotes] = useState<string>('');
  const [notReceiptWarning, setNotReceiptWarning] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(() =>
    editingReceipt?.imageObjectPath
      ? `/api/receipts/image?path=${encodeURIComponent(editingReceipt.imageObjectPath)}`
      : null
  );
  const [pendingImage, setPendingImage] = useState<{ base64: string; mimeType: string } | null>(null);
  const [isSavingImage, setIsSavingImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [imageZoomed, setImageZoomed] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [draft, setDraft] = useState(() => {
    if (editingReceipt) {
      return {
        storeName: editingReceipt.storeName,
        cnpj: editingReceipt.cnpj,
        purchaseDate: editingReceipt.purchaseDate,
        purchaseTime: editingReceipt.purchaseTime,
        receiptNumber: editingReceipt.receiptNumber,
        paymentMethod: editingReceipt.paymentMethod,
        discount: editingReceipt.discount,
        total: editingReceipt.total,
        notes: editingReceipt.notes,
        source: editingReceipt.source,
        items: editingReceipt.items.map((item) => ({ ...item })),
      };
    }
    if (initialMode === 'manual') {
      return makeManualDraft();
    }
    return null as ReturnType<typeof makeManualDraft> | null;
  });

  const itemsSum = useMemo(
    () => (draft ? roundMoney(draft.items.reduce((sum, item) => sum + item.totalPrice, 0)) : 0),
    [draft]
  );

  const expectedTotal = useMemo(
    () => (draft ? Math.max(0, roundMoney(itemsSum - draft.discount)) : 0),
    [itemsSum, draft]
  );

  const totalDifference = useMemo(
    () => (draft ? roundMoney(draft.total - expectedTotal) : 0),
    [draft, expectedTotal]
  );

  const duplicateMatch = useMemo(() => {
    if (!draft || editingReceipt) return null;
    if (!draft.storeName.trim() || !draft.purchaseDate || draft.total <= 0) return null;
    return findPossibleDuplicate(existingReceipts, {
      storeName: draft.storeName,
      purchaseDate: draft.purchaseDate,
      total: draft.total,
      receiptNumber: draft.receiptNumber,
    });
  }, [draft, existingReceipts, editingReceipt]);

  const handleFile = async (file: File) => {
    setScanError(null);
    setUploadError(null);
    setFormError(null);
    setConfidenceNotes('');
    setNotReceiptWarning(false);
    setIsScanning(true);

    try {
      const prepared = await prepareReceiptImage(file);
      setPreviewUrl(prepared.previewUrl);
      setPendingImage({ base64: prepared.base64, mimeType: prepared.mimeType });

      const response = await fetch('/api/receipts/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: prepared.base64,
          mimeType: prepared.mimeType,
        }),
      });

      const data = (await response.json()) as { receipt?: ParsedReceiptDraft; error?: string };

      if (!response.ok || !data.receipt) {
        throw new Error(data.error || 'Não foi possível ler a nota fiscal. Tente novamente.');
      }

      const parsed = data.receipt;
      setConfidenceNotes(parsed.confidenceNotes || '');
      setNotReceiptWarning(!parsed.isSupermarketReceipt);

      const items: DraftItem[] =
        parsed.items.length > 0
          ? parsed.items.map((item) => ({
              id: createId('item'),
              name: item.name,
              code: item.code || '',
              quantity: item.quantity > 0 ? item.quantity : 1,
              unit: item.unit || 'UN',
              unitPrice: roundMoney(item.unitPrice),
              totalPrice: roundMoney(item.totalPrice),
              category: item.category,
            }))
          : [makeEmptyItem()];

      setDraft({
        storeName: parsed.storeName || '',
        cnpj: parsed.cnpj || '',
        purchaseDate: parsed.purchaseDate || getTodayISO(),
        purchaseTime: parsed.purchaseTime || '',
        receiptNumber: parsed.receiptNumber || '',
        paymentMethod: parsed.paymentMethod || 'Outro',
        discount: roundMoney(parsed.discount || 0),
        total: roundMoney(parsed.total || items.reduce((acc, i) => acc + i.totalPrice, 0)),
        notes: '',
        source: 'photo',
        items,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro inesperado ao processar a foto.';
      setScanError(msg);
    } finally {
      setIsScanning(false);
    }
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void handleFile(file);
    }
    event.target.value = '';
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const updateItem = (id: string, patch: Partial<DraftItem>, recalcTotal = false) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((item) => {
          if (item.id !== id) return item;
          const updated = { ...item, ...patch };
          if (recalcTotal) {
            updated.totalPrice = roundMoney(updated.quantity * updated.unitPrice);
          }
          return updated;
        }),
      };
    });
  };

  const removeItem = (id: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = prev.items.filter((i) => i.id !== id);
      return { ...prev, items: next };
    });
  };

  const addItem = () => {
    setDraft((prev) => {
      if (!prev) return prev;
      return { ...prev, items: [...prev.items, makeEmptyItem()] };
    });
  };

  const resetScanner = () => {
    setDraft(null);
    setPreviewUrl(null);
    setPendingImage(null);
    setUploadError(null);
    setScanError(null);
    setFormError(null);
    setConfidenceNotes('');
    setNotReceiptWarning(false);
    setImageZoomed(false);
    if (editingReceipt && onCancelEdit) {
      onCancelEdit();
    }
  };

  const handleSave = async (skipImageUpload = false) => {
    if (!draft) return;
    setFormError(null);
    setUploadError(null);

    const storeName = draft.storeName.trim();
    if (!storeName) {
      setFormError('Informe o nome do supermercado.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.purchaseDate)) {
      setFormError('Informe uma data de compra válida.');
      return;
    }

    const cleanItems = draft.items
      .map((item) => ({
        ...item,
        name: item.name.trim(),
        code: item.code.trim(),
        unit: (item.unit.trim() || 'UN').toUpperCase().slice(0, 8),
        quantity: item.quantity > 0 ? Math.round(item.quantity * 1000) / 1000 : 1,
        unitPrice: roundMoney(item.unitPrice),
        totalPrice: roundMoney(item.totalPrice),
      }))
      .filter((item) => item.name.length > 0);

    const finalTotal = draft.total > 0 ? roundMoney(draft.total) : expectedTotal;
    if (finalTotal <= 0) {
      setFormError('O valor total da nota precisa ser maior que zero.');
      return;
    }

    let imageObjectPath = editingReceipt?.imageObjectPath;
    let imageBucket = editingReceipt?.imageBucket;

    if (pendingImage && !skipImageUpload) {
      setIsSavingImage(true);
      try {
        const uploadResponse = await fetch('/api/receipts/upload-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: pendingImage.base64,
            mimeType: pendingImage.mimeType,
            purchaseDate: draft.purchaseDate,
          }),
        });
        const uploadData = (await uploadResponse.json()) as {
          objectPath?: string;
          bucket?: string;
          error?: string;
        };
        if (!uploadResponse.ok || !uploadData.objectPath) {
          throw new Error(
            uploadData.error || 'Não foi possível salvar a foto no bucket optimize-notas-fiscais.'
          );
        }
        imageObjectPath = uploadData.objectPath;
        imageBucket = uploadData.bucket;
      } catch (err) {
        setUploadError(
          err instanceof Error
            ? err.message
            : 'Falha ao enviar a foto para o bucket optimize-notas-fiscais.'
        );
        return;
      } finally {
        setIsSavingImage(false);
      }
    }

    const receipt: Receipt = {
      id: editingReceipt?.id ?? createId('nota'),
      storeName,
      cnpj: draft.cnpj.trim(),
      purchaseDate: draft.purchaseDate,
      purchaseTime: draft.purchaseTime.trim(),
      receiptNumber: draft.receiptNumber.trim(),
      paymentMethod: draft.paymentMethod,
      subtotal: roundMoney(cleanItems.reduce((acc, i) => acc + i.totalPrice, 0) || finalTotal),
      discount: roundMoney(draft.discount),
      total: finalTotal,
      notes: draft.notes.trim(),
      createdAt: editingReceipt?.createdAt ?? new Date().toISOString(),
      source: draft.source,
      ...(imageObjectPath ? { imageObjectPath } : {}),
      ...(imageBucket ? { imageBucket } : {}),
      items: cleanItems,
    };

    onSaveReceipt(receipt);
  };

  const handleSwitchMode = (nextMode: 'photo' | 'manual') => {
    setMode(nextMode);
    setScanError(null);
    setFormError(null);
    if (nextMode === 'manual' && !draft) {
      setDraft(makeManualDraft());
      setPreviewUrl(null);
    } else if (nextMode === 'photo' && draft && draft.source === 'manual' && !editingReceipt) {
      setDraft(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#111816]">
            {editingReceipt ? 'Editar nota fiscal' : 'Adicionar nota fiscal'}
          </h1>
          <p className="text-sm text-[#5B6660] mt-0.5">
            {editingReceipt
              ? 'Ajuste os dados e itens salvos no seu controle mensal.'
              : 'Envie uma foto da nota ou cupom fiscal para preencher os itens automaticamente.'}
          </p>
        </div>

        {!editingReceipt ? (
          <div className="inline-flex items-center gap-1 p-1 bg-[#E9EDE9] rounded-lg self-start sm:self-auto">
            <button
              type="button"
              onClick={() => handleSwitchMode('photo')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'photo'
                  ? 'bg-white text-[#111816] shadow-xs'
                  : 'text-[#4B5550] hover:text-[#111816]'
              }`}
            >
              Ler foto da nota
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('manual')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'manual'
                  ? 'bg-white text-[#111816] shadow-xs'
                  : 'text-[#4B5550] hover:text-[#111816]'
              }`}
            >
              Lançar manualmente
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={resetScanner}
            className="px-4 py-2 text-xs font-medium text-[#4B5550] bg-white border border-[#E3E7E4] hover:bg-[#F3F5F4] rounded-lg transition-colors self-start sm:self-auto cursor-pointer"
          >
            Cancelar edição
          </button>
        )}
      </div>

      {/* Upload Dropzone */}
      {!draft && mode === 'photo' && (
        <div className="bg-white border border-[#E3E7E4] rounded-xl p-6 sm:p-10">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            onChange={onFileChange}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={onFileChange}
            className="hidden"
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={onDrop}
            className={`rounded-xl border border-dashed px-6 py-14 text-center transition-colors ${
              isDragging
                ? 'border-[#15803D] bg-[#F0FDF4]'
                : 'border-[#C7D0CA] bg-[#FAFBF9]'
            }`}
          >
            {isScanning ? (
              <div className="max-w-md mx-auto space-y-4">
                <div className="w-12 h-12 rounded-full bg-[#DCFCE7] text-[#15803D] flex items-center justify-center mx-auto">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-[#111816]">
                    Lendo os itens da nota fiscal
                  </h2>
                  <p className="text-sm text-[#5B6660]">
                    Identificando supermercado, data, quantidades, preços e categorias...
                  </p>
                </div>
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Prévia da nota enviada"
                    className="max-h-48 mx-auto rounded-lg border border-[#E3E7E4] object-contain"
                  />
                ) : null}
              </div>
            ) : (
              <div className="max-w-lg mx-auto space-y-5">
                <div className="w-12 h-12 rounded-xl bg-[#EAF2EC] text-[#15803D] flex items-center justify-center mx-auto">
                  <Upload className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-semibold text-[#111816]">
                    Arraste a foto do cupom fiscal aqui
                  </h2>
                  <p className="text-sm text-[#5B6660]">
                    Suporta NFC-e, SAT e cupons de supermercado em JPG, PNG, WebP ou HEIC.
                    Para melhor leitura, fotografe de frente e com boa luz.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    Escolher foto
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#111816] bg-white border border-[#D4DCD7] hover:bg-[#F3F5F4] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    Tirar foto
                  </button>
                </div>

                {scanError ? (
                  <div className="mt-4 space-y-3 text-left p-4 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{scanError}</span>
                    </div>
                    {pendingImage ? (
                      <div className="flex flex-wrap items-center gap-2 pl-6">
                        <button
                          type="button"
                          onClick={() => {
                            setScanError(null);
                            setDraft({ ...makeManualDraft(), source: 'photo' });
                          }}
                          className="px-3.5 py-1.5 text-xs font-medium text-[#111816] bg-white border border-[#D4DCD7] hover:bg-[#F3F5F4] rounded-md cursor-pointer"
                        >
                          Preencher manualmente mantendo esta foto
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Review & Edit Form */}
      {draft && (
        <div className="space-y-6">
          {notReceiptWarning ? (
            <div className="flex items-start gap-3 p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">A imagem pode não ser uma nota fiscal de supermercado.</p>
                <p className="text-[#92400E]/90 mt-0.5">
                  Revise os campos abaixo com atenção antes de salvar, ou envie uma nova foto.
                </p>
              </div>
            </div>
          ) : null}

          {confidenceNotes ? (
            <div className="flex items-start gap-3 p-4 rounded-xl bg-[#F3F5F4] border border-[#DCE2DE] text-[#37413D] text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#4B5550]" />
              <div>
                <p className="font-medium">Observação da leitura</p>
                <p className="mt-0.5 text-[#4B5550]">{confidenceNotes}</p>
              </div>
            </div>
          ) : null}

          {duplicateMatch ? (
            <div className="flex items-start gap-3 p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">Possível nota duplicada</p>
                <p className="mt-0.5">
                  Já existe uma nota de <strong>{duplicateMatch.storeName}</strong> em{' '}
                  {formatDateBR(duplicateMatch.purchaseDate)} no valor de{' '}
                  <span className="font-mono tabular-nums">{formatCurrency(duplicateMatch.total)}</span>.
                </p>
              </div>
            </div>
          ) : null}

          <div className={`grid grid-cols-1 ${previewUrl ? 'lg:grid-cols-12' : ''} gap-6 items-start`}>
            {previewUrl ? (
              <div className="lg:col-span-4 bg-white border border-[#E3E7E4] rounded-xl overflow-hidden lg:sticky lg:top-20">
                <div className="px-4 py-3 border-b border-[#E3E7E4] flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#4B5550]">Foto enviada</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setImageZoomed((z) => !z)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#4B5550] hover:text-[#111816] hover:bg-[#F3F5F4] rounded-md cursor-pointer"
                    >
                      {imageZoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                      {imageZoomed ? 'Ajustar' : 'Ampliar'}
                    </button>
                    <button
                      type="button"
                      onClick={resetScanner}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#4B5550] hover:text-[#111816] hover:bg-[#F3F5F4] rounded-md cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Nova foto
                    </button>
                  </div>
                </div>
                <div className={`p-3 bg-[#F6F8F6] overflow-auto max-h-[560px]`}>
                  <img
                    src={previewUrl}
                    alt="Nota fiscal carregada para conferência"
                    className={`rounded-lg border border-[#E3E7E4] mx-auto transition-transform ${
                      imageZoomed ? 'w-[175%] max-w-none' : 'w-full h-auto object-contain'
                    }`}
                  />
                </div>
              </div>
            ) : null}

            <div className={`${previewUrl ? 'lg:col-span-8' : 'w-full'} space-y-6`}>
              {/* Header Form */}
              <div className="bg-white border border-[#E3E7E4] rounded-xl p-6 space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-base font-semibold text-[#111816]">Dados da nota</h2>
                  {!previewUrl && !editingReceipt ? (
                    <button
                      type="button"
                      onClick={resetScanner}
                      className="text-xs font-medium text-[#5B6660] hover:text-[#111816] cursor-pointer"
                    >
                      Limpar formulário
                    </button>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="sm:col-span-2 lg:col-span-2 space-y-1.5">
                    <label className="block text-xs font-medium text-[#4B5550]" htmlFor="store-name">
                      Supermercado
                    </label>
                    <input
                      id="store-name"
                      type="text"
                      value={draft.storeName}
                      onChange={(e) => setDraft({ ...draft, storeName: e.target.value })}
                      placeholder="Ex: Pão de Açúcar, Atacadão, Carrefour"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#D4DCD7] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#4B5550]" htmlFor="purchase-date">
                      Data da compra
                    </label>
                    <input
                      id="purchase-date"
                      type="date"
                      value={draft.purchaseDate}
                      onChange={(e) => setDraft({ ...draft, purchaseDate: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4DCD7] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#4B5550]" htmlFor="payment-method">
                      Pagamento
                    </label>
                    <select
                      id="payment-method"
                      value={draft.paymentMethod}
                      onChange={(e) => setDraft({ ...draft, paymentMethod: e.target.value as PaymentMethod })}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#D4DCD7] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                    >
                      {PAYMENT_METHODS.map((pm) => (
                        <option key={pm} value={pm}>
                          {pm}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#4B5550]" htmlFor="cnpj">
                      CNPJ (opcional)
                    </label>
                    <input
                      id="cnpj"
                      type="text"
                      value={draft.cnpj}
                      onChange={(e) => setDraft({ ...draft, cnpj: e.target.value })}
                      placeholder="00.000.000/0001-00"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4DCD7] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#4B5550]" htmlFor="receipt-num">
                      Nº do cupom (opcional)
                    </label>
                    <input
                      id="receipt-num"
                      type="text"
                      value={draft.receiptNumber}
                      onChange={(e) => setDraft({ ...draft, receiptNumber: e.target.value })}
                      placeholder="NFC-e / SAT"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4DCD7] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#4B5550]" htmlFor="discount">
                      Descontos (R$)
                    </label>
                    <input
                      id="discount"
                      type="number"
                      min="0"
                      step="0.01"
                      value={draft.discount}
                      onChange={(e) =>
                        setDraft({ ...draft, discount: roundMoney(parseNumberInput(e.target.value)) })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4DCD7] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#4B5550]" htmlFor="total">
                      Total final pago (R$)
                    </label>
                    <input
                      id="total"
                      type="number"
                      min="0"
                      step="0.01"
                      value={draft.total}
                      onChange={(e) =>
                        setDraft({ ...draft, total: roundMoney(parseNumberInput(e.target.value)) })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold text-[#111816] bg-white border border-[#D4DCD7] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#4B5550]" htmlFor="notes">
                      Observação (opcional)
                    </label>
                    <input
                      id="notes"
                      type="text"
                      value={draft.notes}
                      onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                      placeholder="Ex: Compra do mês"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#D4DCD7] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                    />
                  </div>
                </div>
              </div>

              {/* Editable Items Table */}
              <div className="bg-white border border-[#E3E7E4] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[#E3E7E4] flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-[#111816]">
                      Itens da nota ({draft.items.length})
                    </h2>
                    <p className="text-xs text-[#6B7670] mt-0.5">
                      Corrija qualquer nome, categoria ou valor antes de salvar
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addItem}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#15803D] bg-[#F0FDF4] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar item
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[740px]">
                    <thead>
                      <tr className="border-b border-[#E3E7E4] text-left text-xs font-medium text-[#6B7670] bg-[#FAFBF9]">
                        <th className="px-4 py-2.5 font-medium">Produto</th>
                        <th className="px-2 py-2.5 font-medium w-[196px]">Categoria</th>
                        <th className="px-2 py-2.5 font-medium w-[72px] text-right">Qtd</th>
                        <th className="px-2 py-2.5 font-medium w-[64px]">Unid.</th>
                        <th className="px-2 py-2.5 font-medium w-[92px] text-right">Unit. (R$)</th>
                        <th className="px-2 py-2.5 font-medium w-[98px] text-right">Total (R$)</th>
                        <th className="px-3 py-2.5 w-[44px]" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEEEB]">
                      {draft.items.map((item) => (
                        <tr key={item.id} className="hover:bg-[#FAFBF9]">
                          <td className="px-4 py-2">
                            <input
                              type="text"
                              value={item.name}
                              onChange={(e) => updateItem(item.id, { name: e.target.value })}
                              placeholder="Nome do produto"
                              className="w-full px-2 py-1.5 text-sm bg-transparent border border-transparent hover:border-[#D4DCD7] focus:bg-white focus:border-[#15803D] rounded-md focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <select
                              value={item.category}
                              onChange={(e) =>
                                updateItem(item.id, { category: e.target.value as SupermarketCategory })
                              }
                              className="w-full px-2 py-1.5 text-xs bg-white border border-[#DCE2DE] rounded-md focus:outline-none focus:border-[#15803D]"
                            >
                              {SUPERMARKET_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min="0.001"
                              step="any"
                              value={item.quantity}
                              onChange={(e) =>
                                updateItem(
                                  item.id,
                                  { quantity: parseNumberInput(e.target.value) || 0 },
                                  true
                                )
                              }
                              className="w-full px-2 py-1.5 text-xs font-mono tabular-nums text-right bg-white border border-[#DCE2DE] rounded-md focus:outline-none focus:border-[#15803D]"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              value={item.unit}
                              onChange={(e) =>
                                updateItem(item.id, { unit: e.target.value.toUpperCase().slice(0, 6) })
                              }
                              className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-[#DCE2DE] rounded-md focus:outline-none focus:border-[#15803D]"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.unitPrice}
                              onChange={(e) =>
                                updateItem(
                                  item.id,
                                  { unitPrice: roundMoney(parseNumberInput(e.target.value)) },
                                  true
                                )
                              }
                              className="w-full px-2 py-1.5 text-xs font-mono tabular-nums text-right bg-white border border-[#DCE2DE] rounded-md focus:outline-none focus:border-[#15803D]"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.totalPrice}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  totalPrice: roundMoney(parseNumberInput(e.target.value)),
                                })
                              }
                              className="w-full px-2 py-1.5 text-xs font-mono tabular-nums font-medium text-right bg-white border border-[#DCE2DE] rounded-md focus:outline-none focus:border-[#15803D]"
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => removeItem(item.id)}
                              aria-label={`Remover ${item.name || 'item'}`}
                              className="p-1.5 text-[#8C9891] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Reconciliation Footer */}
                <div className="px-6 py-4 bg-[#FAFBF9] border-t border-[#E3E7E4] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#4B5550] font-mono tabular-nums">
                    <span>Soma itens: {formatCurrency(itemsSum)}</span>
                    {draft.discount > 0 ? <span>Desconto: -{formatCurrency(draft.discount)}</span> : null}
                    <span className="font-semibold text-[#111816]">
                      Total da nota: {formatCurrency(draft.total)}
                    </span>
                  </div>

                  {Math.abs(totalDifference) > 0.05 && draft.items.length > 0 ? (
                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-[#B45309] font-medium">
                        Diferença de {formatCurrency(Math.abs(totalDifference))}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, total: expectedTotal })}
                        className="px-2.5 py-1 font-medium text-[#111816] bg-white border border-[#D4DCD7] hover:bg-[#F3F5F4] rounded-md whitespace-nowrap cursor-pointer"
                      >
                        Usar {formatCurrency(expectedTotal)}
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>

              {uploadError ? (
                <div className="space-y-3 p-4 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-sm">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-medium">Não foi possível salvar a foto no bucket</p>
                      <p className="mt-0.5 text-[#92400E]/90">{uploadError}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    <button
                      type="button"
                      onClick={() => void handleSave(false)}
                      disabled={isSavingImage}
                      className="px-3 py-1.5 text-xs font-medium text-[#111816] bg-white border border-[#D4DCD7] hover:bg-[#F3F5F4] rounded-md cursor-pointer"
                    >
                      Tentar enviar foto novamente
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSave(true)}
                      disabled={isSavingImage}
                      className="px-3 py-1.5 text-xs font-medium text-[#92400E] hover:underline cursor-pointer"
                    >
                      Salvar nota sem imagem
                    </button>
                  </div>
                </div>
              ) : null}

              {formError ? (
                <div className="flex items-center gap-2 p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={resetScanner}
                  disabled={isSavingImage}
                  className="px-4 py-2.5 text-sm font-medium text-[#4B5550] bg-white border border-[#D4DCD7] hover:bg-[#F3F5F4] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {editingReceipt ? 'Cancelar' : 'Descartar'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave(false)}
                  disabled={isSavingImage}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isSavingImage ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Salvando foto no bucket...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      {editingReceipt ? 'Atualizar nota fiscal' : 'Salvar no controle mensal'}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
