import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { Storage } from '@google-cloud/storage';

const ALLOWED_CATEGORIES = [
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

const ALLOWED_PAYMENT_METHODS = [
  'Cartão de crédito',
  'Cartão de débito',
  'Pix',
  'Vale-alimentação',
  'Dinheiro',
  'Outro',
] as const;

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

const RECEIPT_OBJECT_PATH_REGEX = /^notas\/\d{4}\/\d{2}\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|heic|heif)$/;

const MAX_BASE64_LENGTH = 12 * 1024 * 1024; // ~9 MB binary image limit

const DEFAULT_GCS_BUCKET = 'optimize-notas-fiscais';

const RECEIPT_SCHEMA = {
  type: 'object',
  properties: {
    storeName: {
      type: 'string',
      description: 'Nome fantasia ou razão social do supermercado.',
    },
    cnpj: {
      type: 'string',
      description: 'CNPJ do estabelecimento se visível (ex: 00.000.000/0001-00), ou string vazia.',
    },
    purchaseDate: {
      type: 'string',
      description: 'Data da compra no formato YYYY-MM-DD. Se não legível, usar string vazia.',
    },
    purchaseTime: {
      type: 'string',
      description: 'Hora da compra no formato HH:MM. Se não legível, usar string vazia.',
    },
    receiptNumber: {
      type: 'string',
      description: 'Número do cupom fiscal, NFC-e, SAT ou COO se visível, ou string vazia.',
    },
    paymentMethod: {
      type: 'string',
      enum: [...ALLOWED_PAYMENT_METHODS],
      description: 'Forma de pagamento principal identificada na nota.',
    },
    subtotal: {
      type: 'number',
      description: 'Subtotal antes de descontos, ou igual ao total se não houver desconto explícito.',
    },
    discount: {
      type: 'number',
      description: 'Valor total de descontos aplicados na nota (0 se não houver).',
    },
    total: {
      type: 'number',
      description: 'Valor total final pago na nota fiscal.',
    },
    isSupermarketReceipt: {
      type: 'boolean',
      description: 'True se a imagem for realmente uma nota fiscal ou cupom de compra (de preferência de supermercado).',
    },
    confidenceNotes: {
      type: 'string',
      description: 'Observações curtas em português sobre itens borrados, dobras ou valores inferidos. String vazia se tudo estiver claro.',
    },
    items: {
      type: 'array',
      description: 'Lista completa de todos os itens/produtos comprados na nota.',
      items: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'Nome do produto limpo e legível em português (expanda abreviações óbvias de cupom fiscal brasileiro, ex: LEITE INT -> Leite Integral, TOM ITAL -> Tomate Italiano).',
          },
          code: {
            type: 'string',
            description: 'Código interno ou EAN se visível, ou string vazia.',
          },
          quantity: {
            type: 'number',
            description: 'Quantidade comprada (ex: 1, 2, 0.845).',
          },
          unit: {
            type: 'string',
            description: 'Unidade de medida (UN, KG, G, L, ML, CX, PCT, BD).',
          },
          unitPrice: {
            type: 'number',
            description: 'Preço unitário do produto em reais.',
          },
          totalPrice: {
            type: 'number',
            description: 'Valor total da linha do produto em reais.',
          },
          category: {
            type: 'string',
            enum: [...ALLOWED_CATEGORIES],
            description: 'Categoria de supermercado mais adequada para o item.',
          },
        },
        required: ['name', 'quantity', 'unit', 'unitPrice', 'totalPrice', 'category'],
      },
    },
  },
  required: [
    'storeName',
    'purchaseDate',
    'paymentMethod',
    'subtotal',
    'discount',
    'total',
    'isSupermarketReceipt',
    'confidenceNotes',
    'items',
  ],
};

function sanitizeReceiptOutput(raw: Record<string, unknown>) {
  const safeStr = (val: unknown, fallback = ''): string =>
    typeof val === 'string' ? val.trim() : fallback;
  const safeNum = (val: unknown, fallback = 0): number => {
    const n = typeof val === 'number' ? val : Number(val);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : fallback;
  };
  const safeQty = (val: unknown): number => {
    const n = typeof val === 'number' ? val : Number(val);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : 1;
  };

  const itemsRaw = Array.isArray(raw.items) ? raw.items : [];
  const items = itemsRaw
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
    .map((entry) => {
      const categoryCandidate = safeStr(entry.category, 'Outros');
      const category = (ALLOWED_CATEGORIES as readonly string[]).includes(categoryCandidate)
        ? categoryCandidate
        : 'Outros';
      const quantity = safeQty(entry.quantity);
      const totalPrice = safeNum(entry.totalPrice, 0);
      const rawUnitPrice = safeNum(entry.unitPrice, 0);
      const unitPrice =
        rawUnitPrice > 0
          ? rawUnitPrice
          : quantity > 0
            ? Math.round((totalPrice / quantity) * 100) / 100
            : 0;
      return {
        name: safeStr(entry.name, 'Item sem nome'),
        code: safeStr(entry.code),
        quantity,
        unit: (safeStr(entry.unit, 'UN') || 'UN').toUpperCase().slice(0, 8),
        unitPrice,
        totalPrice: totalPrice > 0 ? totalPrice : Math.round(quantity * unitPrice * 100) / 100,
        category,
      };
    });

  const paymentCandidate = safeStr(raw.paymentMethod, 'Outro');
  const paymentMethod = (ALLOWED_PAYMENT_METHODS as readonly string[]).includes(paymentCandidate)
    ? paymentCandidate
    : 'Outro';

  const itemsSum = Math.round(items.reduce((acc, item) => acc + item.totalPrice, 0) * 100) / 100;
  const discount = safeNum(raw.discount, 0);
  const subtotal = safeNum(raw.subtotal, itemsSum);
  const total = safeNum(raw.total, Math.max(0, Math.round((subtotal - discount) * 100) / 100));

  const dateRaw = safeStr(raw.purchaseDate);
  const purchaseDate = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : '';

  const timeRaw = safeStr(raw.purchaseTime);
  const purchaseTime = /^\d{2}:\d{2}$/.test(timeRaw) ? timeRaw : '';

  return {
    storeName: safeStr(raw.storeName, 'Supermercado'),
    cnpj: safeStr(raw.cnpj),
    purchaseDate,
    purchaseTime,
    receiptNumber: safeStr(raw.receiptNumber),
    paymentMethod,
    subtotal,
    discount,
    total,
    isSupermarketReceipt: Boolean(raw.isSupermarketReceipt),
    confidenceNotes: safeStr(raw.confidenceNotes),
    items,
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getBucketConfig(): { bucketName: string; storage: Storage } | null {
  const bucketName = (process.env.GCS_BUCKET_NAME || DEFAULT_GCS_BUCKET).trim();
  if (!bucketName || !/^[a-z0-9._-]+$/.test(bucketName)) {
    return null;
  }

  let rawJson = process.env.GCS_SERVICE_ACCOUNT_JSON?.trim();
  if (!rawJson) {
    return null;
  }

  try {
    // Handle values accidentally wrapped in matching single or double quotes
    if (
      (rawJson.startsWith("'") && rawJson.endsWith("'")) ||
      (rawJson.startsWith('"') && rawJson.endsWith('"'))
    ) {
      rawJson = rawJson.slice(1, -1).trim();
    }

    let parsed: unknown = JSON.parse(rawJson);
    if (typeof parsed === 'string') {
      parsed = JSON.parse(parsed);
    }

    const credentials = parsed as {
      project_id?: string;
      client_email?: string;
      private_key?: string;
    };
    if (!credentials || !credentials.client_email || !credentials.private_key) {
      return null;
    }
    const normalizedKey = credentials.private_key.replace(/\\n/g, '\n');
    const storage = new Storage({
      projectId: credentials.project_id,
      credentials: {
        client_email: credentials.client_email,
        private_key: normalizedKey,
      },
    });
    return { bucketName, storage };
  } catch {
    console.error('Invalid GCS_SERVICE_ACCOUNT_JSON configuration.');
    return null;
  }
}

function buildReceiptObjectPath(purchaseDate: unknown, mimeType: string): string {
  const ext = MIME_TO_EXT[mimeType] || 'jpg';
  const today = new Date().toISOString().slice(0, 10);
  const validDate =
    typeof purchaseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)
      ? purchaseDate
      : today;
  const [year, month] = validDate.split('-');
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `notas/${year}/${month}/${validDate}_${id}.${ext}`;
}

function isValidReceiptObjectPath(value: unknown): value is string {
  return typeof value === 'string' && RECEIPT_OBJECT_PATH_REGEX.test(value);
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '15mb' }));

  app.post('/api/receipts/parse', async (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body ?? {};

      if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
        res.status(400).json({ error: 'Envie a imagem da nota fiscal para leitura.' });
        return;
      }

      if (typeof mimeType !== 'string' || !ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({
          error: 'Formato de imagem não suportado. Use JPG, PNG, WebP ou HEIC.',
        });
        return;
      }

      const cleanedBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '').trim();
      if (!cleanedBase64 || cleanedBase64.length > MAX_BASE64_LENGTH) {
        res.status(400).json({
          error: 'Imagem muito grande ou inválida. Tente uma foto menor que 9 MB.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'A chave da API Gemini não está configurada no ambiente do servidor.',
        });
        return;
      }

      const systemInstruction = [
        'Você é um especialista em leitura de notas fiscais e cupons fiscais de supermercado brasileiros (NFC-e, SAT, Cupom Fiscal eletrônico).',
        'Extraia com máxima precisão todos os dados do cabeçalho e CADA linha de produto.',
        'Regras obrigatórias:',
        '1. Expanda abreviações comuns de cupom brasileiro para nomes claros e legíveis (ex: "BAN PRATA KG" -> "Banana Prata", "ARR T1 5KG" -> "Arroz Tipo 1 5kg", "DET LIQ YPE" -> "Detergente Líquido Ypê").',
        '2. Use ponto decimal nos números JSON (ex: 12.90, 0.745).',
        '3. Ignore linhas que sejam apenas tributos aproximados (IBPT), troco, mensagem promocional ou endereço do cliente.',
        '4. Classifique cada item exatamente em uma das 13 categorias abaixo:',
        '   - Mercearia Básica: arroz, feijão, macarrão, óleo, açúcar, café, farinhas e temperos.',
        '   - Hortifrúti: frutas, legumes, verduras e ovos.',
        '   - Açougue e Peixaria: carnes bovinas, suínas, aves, peixes, linguiça e salsicha.',
        '   - Frios e Laticínios: leite, queijos, iogurtes, manteiga, requeijão, presunto e outros fatiados.',
        '   - Padaria e Matinais: pães, bolos, biscoitos simples, cereais e geleias.',
        '   - Bebidas: água, sucos, refrigerantes, cervejas e vinhos.',
        '   - Limpeza: sabão em pó, detergente, água sanitária, desinfetante e sacos de lixo.',
        '   - Higiene e Perfumaria: papel higiênico, pasta de dente, sabonete, xampu e fraldas.',
        '   - Bazar e Utilidades: pilhas, lâmpadas, utensílios domésticos e descartáveis.',
        '   - Congelados e Pratos Prontos: pizzas, lasanhas, nuggets, pão de queijo, polpas de fruta e sorvetes.',
        '   - Doces e Snacks: chocolates, balas, salgadinhos, sobremesas e biscoitos recheados.',
        '   - Pet Shop: ração, areia higiênica e petiscos.',
        '   - Outros: compras esporádicas que não se encaixam nas demais.',
        '5. Se houver desconto por item ou no rodapé, registre no campo discount e mantenha o total final efetivamente pago.',
        '6. Se algum trecho estiver borrado, cortado ou ilegível, registre um aviso curto em português em confidenceNotes.',
        '7. Se a foto não for de uma nota fiscal ou cupom de compra, defina isSupermarketReceipt como false e explique em confidenceNotes.',
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction: systemInstruction,
        store: false,
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: cleanedBase64,
          },
          {
            type: 'text',
            text: 'Leia esta foto de nota fiscal de supermercado e retorne todos os dados e itens estruturados em JSON.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RECEIPT_SCHEMA,
        },
      });

      const rawOutput = interaction.output_text?.trim();
      if (!rawOutput) {
        res.status(502).json({
          error: 'Não foi possível extrair dados da imagem. Tente uma foto mais nítida e bem iluminada.',
        });
        return;
      }

      const jsonText = rawOutput
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      const parsedJson = JSON.parse(jsonText) as Record<string, unknown>;
      const sanitized = sanitizeReceiptOutput(parsedJson);

      res.json({ receipt: sanitized });
    } catch (error) {
      const errStatus =
        typeof error === 'object' && error !== null && 'status' in error
          ? Number((error as { status?: unknown }).status)
          : typeof error === 'object' && error !== null && 'statusCode' in error
            ? Number((error as { statusCode?: unknown }).statusCode)
            : 0;
      const errMessage = error instanceof Error ? error.message : String(error);
      console.error('Receipt parse error:', errStatus, errMessage);

      if (
        errStatus === 402 ||
        errMessage.includes('payment_required') ||
        errMessage.includes('prepayment credits are depleted')
      ) {
        res.status(402).json({
          error:
            'Os créditos pré-pagos da API Gemini acabaram. Adicione saldo em AI Studio > Billing (ou selecione outra chave com saldo em Settings > Secrets) para voltar a ler fotos de notas fiscais. Enquanto isso, você pode usar o modo "Lançar manualmente".',
        });
        return;
      }

      if (
        errStatus === 403 ||
        errMessage.includes('PERMISSION_DENIED') ||
        errMessage.includes('API_KEY_INVALID')
      ) {
        res.status(403).json({
          error: 'Falha de autenticação com a API Gemini. Verifique a chave configurada em Settings > Secrets.',
        });
        return;
      }

      if (errStatus === 429 || errMessage.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Limite de requisições atingido no momento. Aguarde alguns instantes e tente novamente.',
        });
        return;
      }

      if (error instanceof SyntaxError) {
        res.status(502).json({
          error: 'A leitura retornou um formato inesperado. Tente novamente com uma foto mais nítida.',
        });
        return;
      }

      res.status(500).json({
        error: 'Erro ao processar a foto da nota fiscal. Verifique se a imagem está legível e tente novamente.',
      });
    }
  });

  app.post('/api/receipts/upload-image', async (req, res) => {
    try {
      const { imageBase64, mimeType, purchaseDate } = req.body ?? {};

      if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
        res.status(400).json({ error: 'Imagem não enviada para salvamento.' });
        return;
      }

      if (typeof mimeType !== 'string' || !ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({
          error: 'Formato de imagem não suportado. Use JPG, PNG, WebP ou HEIC.',
        });
        return;
      }

      const cleanedBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '').trim();
      if (!cleanedBase64 || cleanedBase64.length > MAX_BASE64_LENGTH) {
        res.status(400).json({
          error: 'Imagem muito grande ou inválida. Envie uma foto menor que 9 MB.',
        });
        return;
      }

      const gcs = getBucketConfig();
      if (!gcs) {
        res.status(503).json({
          error:
            'Credencial do bucket não configurada. Adicione o JSON da conta de serviço em Settings > Secrets com o nome GCS_SERVICE_ACCOUNT_JSON.',
        });
        return;
      }

      const buffer = Buffer.from(cleanedBase64, 'base64');
      if (buffer.length === 0) {
        res.status(400).json({ error: 'Conteúdo da imagem inválido.' });
        return;
      }

      const objectPath = buildReceiptObjectPath(purchaseDate, mimeType);
      const bucket = gcs.storage.bucket(gcs.bucketName);
      const file = bucket.file(objectPath);

      await file.save(buffer, {
        resumable: false,
        contentType: mimeType,
        metadata: {
          cacheControl: 'private, max-age=31536000',
        },
      });

      res.json({
        objectPath,
        bucket: gcs.bucketName,
      });
    } catch (error) {
      const errMessage = error instanceof Error ? error.message : String(error);
      console.error('GCS upload error:', errMessage);
      if (errMessage.includes('Permission') || errMessage.includes('403') || errMessage.includes('Forbidden')) {
        res.status(403).json({
          error:
            'Sem permissão para gravar no bucket optimize-notas-fiscais. Verifique se a conta de serviço possui acesso de gravação (Storage Object Admin / Creator).',
        });
        return;
      }
      if (errMessage.includes('No such bucket') || errMessage.includes('404')) {
        res.status(404).json({
          error: 'Bucket optimize-notas-fiscais não encontrado no projeto informado.',
        });
        return;
      }
      res.status(500).json({
        error: 'Não foi possível salvar a imagem da nota no bucket. Tente novamente.',
      });
    }
  });

  app.get('/api/receipts/image', async (req, res) => {
    try {
      const objectPath = req.query.path;
      if (!isValidReceiptObjectPath(objectPath)) {
        res.status(400).json({ error: 'Caminho de imagem inválido.' });
        return;
      }

      const gcs = getBucketConfig();
      if (!gcs) {
        res.status(503).json({ error: 'Armazenamento de imagens não configurado no servidor.' });
        return;
      }

      const file = gcs.storage.bucket(gcs.bucketName).file(objectPath);
      const [exists] = await file.exists();
      if (!exists) {
        res.status(404).json({ error: 'Imagem não encontrada no bucket.' });
        return;
      }

      const [metadata] = await file.getMetadata();
      const contentType =
        typeof metadata.contentType === 'string' && ALLOWED_MIME_TYPES.has(metadata.contentType)
          ? metadata.contentType
          : 'image/jpeg';

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const readStream = file.createReadStream();
      readStream.on('error', (streamErr) => {
        console.error('GCS stream error:', streamErr.message);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Erro ao carregar a imagem da nota.' });
        } else {
          res.end();
        }
      });
      readStream.pipe(res);
    } catch (error) {
      const errMessage = error instanceof Error ? error.message : String(error);
      console.error('GCS download error:', errMessage);
      res.status(500).json({ error: 'Erro ao buscar a imagem da nota.' });
    }
  });

  app.delete('/api/receipts/image', async (req, res) => {
    try {
      const objectPath = req.query.path;
      if (!isValidReceiptObjectPath(objectPath)) {
        res.status(400).json({ error: 'Caminho de imagem inválido.' });
        return;
      }

      const gcs = getBucketConfig();
      if (!gcs) {
        res.status(503).json({ error: 'Armazenamento de imagens não configurado no servidor.' });
        return;
      }

      const file = gcs.storage.bucket(gcs.bucketName).file(objectPath);
      await file.delete({ ignoreNotFound: true });
      res.json({ deleted: true });
    } catch (error) {
      const errMessage = error instanceof Error ? error.message : String(error);
      console.error('GCS delete error:', errMessage);
      res.status(500).json({ error: 'Erro ao remover imagem do bucket.' });
    }
  });

  const isProduction = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (isProduction && fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor Despensa em http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Falha ao iniciar servidor:', err);
  process.exit(1);
});
