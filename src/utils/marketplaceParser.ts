import { MarketplacePlatform, ProductItem, ProductSpec } from '../types';
import coverMechKeyboardImg from '../assets/images/cover_mech_keyboard_1797509961807.jpg';
import coverThermoMugImg from '../assets/images/cover_thermo_mug_1797509961023.jpg';
import coverHeavyHoodieImg from '../assets/images/cover_heavy_hoodie_1797509960595.jpg';

export interface ParseResult {
  product: ProductItem;
  statusNote: string;
}

function getWbBasketHost(vol: number): string {
  let basket = '01';
  if (vol <= 143) basket = '01';
  else if (vol <= 287) basket = '02';
  else if (vol <= 431) basket = '03';
  else if (vol <= 719) basket = '04';
  else if (vol <= 1007) basket = '05';
  else if (vol <= 1061) basket = '06';
  else if (vol <= 1115) basket = '07';
  else if (vol <= 1169) basket = '08';
  else if (vol <= 1313) basket = '09';
  else if (vol <= 1601) basket = '10';
  else if (vol <= 1655) basket = '11';
  else if (vol <= 1919) basket = '12';
  else if (vol <= 2045) basket = '13';
  else if (vol <= 2189) basket = '14';
  else if (vol <= 2405) basket = '15';
  else if (vol <= 2621) basket = '16';
  else if (vol <= 2837) basket = '17';
  else if (vol <= 3053) basket = '18';
  else if (vol <= 3269) basket = '19';
  else if (vol <= 3485) basket = '20';
  else basket = '21';
  return `https://basket-${basket}.wbbasket.ru`;
}

export function detectPlatformAndSku(rawInput: string): {
  platform: MarketplacePlatform;
  sku: string;
  normalizedUrl: string;
  slugTitle: string | null;
} {
  const input = rawInput.trim();
  const lower = input.toLowerCase();

  let platform: MarketplacePlatform = 'custom';
  if (lower.includes('wildberries') || lower.includes('wb.ru') || lower.includes('wbbasket')) {
    platform = 'wildberries';
  } else if (lower.includes('ozon')) {
    platform = 'ozon';
  }

  // Extract SKU
  let sku = '';
  const wbMatch = input.match(/catalog\/(\d{5,12})/i);
  const ozonMatch = input.match(/-(\d{6,12})\/?(?:\?|$)/) || input.match(/product\/[^/]*?(\d{6,12})/i);
  const pureDigits = input.match(/^\d{5,12}$/);
  const anyDigits = input.match(/(\d{6,12})/);

  if (wbMatch) {
    sku = wbMatch[1];
    if (platform === 'custom') platform = 'wildberries';
  } else if (ozonMatch) {
    sku = ozonMatch[1];
    if (platform === 'custom') platform = 'ozon';
  } else if (pureDigits) {
    sku = pureDigits[0];
    platform = sku.length >= 9 ? 'ozon' : 'wildberries';
  } else if (anyDigits) {
    sku = anyDigits[1];
  } else {
    sku = String(Math.floor(10000000 + Math.random() * 89999999));
  }

  // Try extracting human-readable title from Ozon URL slug
  let slugTitle: string | null = null;
  const slugMatch = input.match(/ozon\.ru\/product\/([a-z0-9-]+)-\d+/i);
  if (slugMatch && slugMatch[1]) {
    slugTitle = translitSlugToTitle(slugMatch[1]);
  }

  const normalizedUrl = input.startsWith('http')
    ? input
    : platform === 'ozon'
      ? `https://www.ozon.ru/product/${sku}/`
      : `https://www.wildberries.ru/catalog/${sku}/detail.aspx`;

  return { platform, sku, normalizedUrl, slugTitle };
}

const TRANSLIT_MAP: Record<string, string> = {
  shch: 'щ',
  sch: 'щ',
  yo: 'ё',
  zh: 'ж',
  kh: 'х',
  ts: 'ц',
  ch: 'ч',
  sh: 'ш',
  yu: 'ю',
  ya: 'я',
  a: 'а',
  b: 'б',
  v: 'в',
  g: 'г',
  d: 'д',
  e: 'е',
  z: 'з',
  i: 'и',
  y: 'й',
  k: 'к',
  l: 'л',
  m: 'м',
  n: 'н',
  o: 'о',
  p: 'п',
  r: 'р',
  s: 'с',
  t: 'т',
  u: 'у',
  f: 'ф',
  h: 'х',
  c: 'ц',
  w: 'в',
};

function translitWord(word: string): string {
  // Keep common English tech/fashion brand words untouched
  const keepEnglish = new Set([
    'apple', 'sony', 'nike', 'adidas', 'nothing', 'ear', 'pro', 'max', 'mini',
    'usb', 'type', 'led', 'rgb', 'oled', 'ssd', 'ram', 'bluetooth', 'wi', 'fi',
    'teenage', 'engineering', 'xiaomi', 'samsung', 'dyson', 'iphone', 'airpods',
    'lego', 'casio', 'g-shock', 'seiko', 'marshall', 'logitech', 'razer', 'keychron',
  ]);
  if (keepEnglish.has(word.toLowerCase())) {
    return word.charAt(0).toUpperCase() + word.slice(1);
  }
  let res = '';
  let i = 0;
  const s = word.toLowerCase();
  while (i < s.length) {
    const four = s.slice(i, i + 4);
    const two = s.slice(i, i + 2);
    const one = s[i];
    if (TRANSLIT_MAP[four]) {
      res += TRANSLIT_MAP[four];
      i += 4;
    } else if (TRANSLIT_MAP[two]) {
      res += TRANSLIT_MAP[two];
      i += 2;
    } else if (TRANSLIT_MAP[one]) {
      res += TRANSLIT_MAP[one];
      i += 1;
    } else {
      res += one;
      i += 1;
    }
  }
  return res;
}

function translitSlugToTitle(slug: string): string {
  const words = slug.split('-').filter(Boolean).slice(0, 6);
  const converted = words.map((w, idx) => {
    const t = translitWord(w);
    return idx === 0 ? t.charAt(0).toUpperCase() + t.slice(1) : t;
  });
  return converted.join(' ');
}

async function fetchWithTimeout(url: string, timeoutMs = 3500): Promise<Response> {
  const controller = new AbortController();
  const id = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res;
  } finally {
    window.clearTimeout(id);
  }
}

async function tryFetchWildberries(sku: string, sourceUrl: string): Promise<ProductItem | null> {
  const numId = Number(sku);
  if (!Number.isFinite(numId) || numId <= 0) return null;

  const vol = Math.floor(numId / 100000);
  const part = Math.floor(numId / 1000);
  const host = getWbBasketHost(vol);
  const basePath = `${host}/vol${vol}/part${part}/${numId}`;
  const cardUrl = `${basePath}/info/ru/card.json`;

  let cardData: Record<string, unknown> | null = null;

  // Try direct fetch first, then CORS proxy fallback
  const attempts = [
    cardUrl,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(cardUrl)}`,
  ];

  for (const url of attempts) {
    try {
      const res = await fetchWithTimeout(url, 3200);
      if (res.ok) {
        const json = await res.json();
        if (json && typeof json === 'object' && ('imt_name' in json || 'subj_name' in json)) {
          cardData = json;
          break;
        }
      }
    } catch {
      // continue to next attempt
    }
  }

  if (!cardData) return null;

  // Fetch price via card.wb.ru
  let price = 3490;
  let oldPrice: number | undefined;
  let brand = String(cardData.selling && typeof cardData.selling === 'object' && 'brand_name' in cardData.selling
    ? (cardData.selling as Record<string, unknown>).brand_name
    : 'Wildberries');

  try {
    const detailUrl = `https://card.wb.ru/cards/v2/detail?appType=1&curr=rub&dest=-1257786&nm=${numId}`;
    const priceRes = await fetchWithTimeout(detailUrl, 2800);
    if (priceRes.ok) {
      const priceJson = await priceRes.json();
      const prod = priceJson?.data?.products?.[0];
      if (prod) {
        if (prod.brand) brand = String(prod.brand);
        const saleU = prod.sizes?.[0]?.price?.product || prod.salePriceU;
        const basicU = prod.sizes?.[0]?.price?.basic || prod.priceU;
        if (saleU) price = Math.round(saleU / 100);
        if (basicU && basicU > (saleU || 0)) oldPrice = Math.round(basicU / 100);
      }
    }
  } catch {
    // Keep estimated price if detail endpoint is blocked
  }

  const photoCount = Math.min(Number((cardData.media as Record<string, unknown> | undefined)?.photo_count) || 3, 5);
  const images: string[] = [];
  for (let i = 1; i <= Math.max(1, photoCount); i++) {
    images.push(`${basePath}/images/big/${i}.webp`);
  }

  const specs: ProductSpec[] = [];
  const options = cardData.options as Array<{ name?: string; value?: string }> | undefined;
  if (Array.isArray(options)) {
    for (const opt of options.slice(0, 10)) {
      if (opt.name && opt.value) {
        specs.push({ label: opt.name, value: opt.value });
      }
    }
  }
  if (specs.length === 0) {
    specs.push(
      { label: 'Артикул WB', value: sku },
      { label: 'Категория', value: String(cardData.subj_name || 'Товар маркетплейса') },
      { label: 'Доставка', value: 'Пункт выдачи WB' }
    );
  }

  return {
    id: `wb-${sku}-${Date.now()}`,
    sku,
    platform: 'wildberries',
    title: String(cardData.imt_name || cardData.subj_name || `Товар Wildberries #${sku}`),
    brand,
    price,
    oldPrice,
    images,
    description: String(cardData.description || 'Оригинальный товар, загруженный напрямую из карточки Wildberries.'),
    specs,
    sourceUrl,
    addedAt: Date.now(),
    isFallback: false,
  };
}

async function tryFetchOzon(sku: string, sourceUrl: string, slugTitle: string | null): Promise<ProductItem | null> {
  try {
    const proxyUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(sourceUrl)}`;
    const res = await fetchWithTimeout(proxyUrl, 3400);
    if (!res.ok) return null;
    const html = await res.text();
    // Anti-bot challenge detection
    if (html.includes('Antibot') || html.includes('cf-browser-verification') || html.length < 1500) {
      return null;
    }

    const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1];
    const ogDesc = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1];
    const ogImage = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1];
    const priceMatch = html.match(/"price"\s*:\s*"?(\d{2,7})"?/);

    if (!ogTitle) return null;

    return {
      id: `ozon-${sku}-${Date.now()}`,
      sku,
      platform: 'ozon',
      title: ogTitle.replace(/\s*—\s*купить.*$/i, '').trim() || slugTitle || `Товар Ozon #${sku}`,
      brand: 'Ozon Select',
      price: priceMatch ? Number(priceMatch[1]) : 4290,
      images: ogImage ? [ogImage] : [],
      description: ogDesc || 'Карточка получена через метаданные Ozon.',
      specs: [
        { label: 'Код товара', value: sku },
        { label: 'Площадка', value: 'Ozon' },
        { label: 'Статус', value: 'Метаданные загружены' },
      ],
      sourceUrl,
      addedAt: Date.now(),
      isFallback: false,
    };
  } catch {
    return null;
  }
}

function buildSmartFallbackProduct(
  platform: MarketplacePlatform,
  sku: string,
  sourceUrl: string,
  slugTitle: string | null
): ProductItem {
  const isOzon = platform === 'ozon';
  const seed = Number(sku.slice(-4)) || 1337;
  const price = 1490 + (seed % 18) * 450;
  const oldPrice = Math.round(price * 1.24);

  const fallbackCatalogPresets = [
    {
      title: 'Беспроводная механика Low-Profile 75%',
      brand: isOzon ? 'Ozon Tech' : 'WB Hardware',
      image: coverMechKeyboardImg,
      desc: 'Анодированный алюминиевый корпус, тактильные свитчи и минималистичная белая подсветка. Позиция распознана по артикулу в автономном режиме.',
      specs: [
        { label: 'Подключение', value: 'USB-C / Bluetooth 5.3' },
        { label: 'Корпус', value: 'CNC Алюминий' },
        { label: 'Раскладка', value: 'RU / EN ANSI' },
        { label: 'Уровень стиля', value: 'Строгий монохром' },
      ],
    },
    {
      title: 'Термокружка индустриальная 480 мл',
      brand: isOzon ? 'Ozon Home' : 'WB Studio',
      image: coverThermoMugImg,
      desc: 'Матовая нержавеющая сталь с порошковым покрытием цвета графит. Держит температуру кофе до 12 часов даже в сибирскую метель.',
      specs: [
        { label: 'Объём', value: '480 мл' },
        { label: 'Материал', value: 'Сталь 18/8' },
        { label: 'Покрытие', value: 'Matte Powder Coat' },
        { label: 'Шанс пролить на клавиатуру', value: '0.02%' },
      ],
    },
    {
      title: 'Тяжёлый худи Oversize 520 г/м²',
      brand: isOzon ? 'Ozon Archive' : 'WB Essential',
      image: coverHeavyHoodieImg,
      desc: 'Плотный футер без начёса с архитектурой кроя, идеальной посадкой и скрытыми швами. Можно надевать поверх костюма горничной для маскировки.',
      specs: [
        { label: 'Плотность', value: '520 г/м²' },
        { label: 'Состав', value: '100% хлопок пенье' },
        { label: 'Цвет', value: 'Угольный матовый' },
        { label: 'Одобрение Егора', value: 'Подтверждено' },
      ],
    },
  ];

  const preset = fallbackCatalogPresets[seed % fallbackCatalogPresets.length];
  const resolvedTitle = slugTitle || `${preset.title}`;

  return {
    id: `${platform}-${sku}-${Date.now()}`,
    sku,
    platform: platform === 'custom' ? 'wildberries' : platform,
    title: resolvedTitle,
    brand: preset.brand,
    price,
    oldPrice,
    images: [preset.image],
    description: preset.desc,
    specs: [
      { label: 'Артикул', value: sku },
      { label: 'Площадка', value: isOzon ? 'Ozon' : 'Wildberries' },
      ...preset.specs,
    ],
    sourceUrl,
    addedAt: Date.now(),
    isFallback: true,
  };
}

export async function parseMarketplaceLink(rawInput: string): Promise<ParseResult> {
  const { platform, sku, normalizedUrl, slugTitle } = detectPlatformAndSku(rawInput);

  if (platform === 'wildberries') {
    const wbProduct = await tryFetchWildberries(sku, normalizedUrl);
    if (wbProduct) {
      return {
        product: wbProduct,
        statusNote: `Данные загружены с серверов Wildberries (арт. ${sku})`,
      };
    }
  }

  if (platform === 'ozon') {
    const ozonProduct = await tryFetchOzon(sku, normalizedUrl, slugTitle);
    if (ozonProduct) {
      return {
        product: ozonProduct,
        statusNote: `Метаданные получены с Ozon (код ${sku})`,
      };
    }
  }

  // Guaranteed smart fallback when anti-bot / CORS / offline blocks direct JSON
  const fallback = buildSmartFallbackProduct(platform, sku, normalizedUrl, slugTitle);
  return {
    product: fallback,
    statusNote: `Площадка ${fallback.platform === 'ozon' ? 'Ozon' : 'Wildberries'} ограничила прямой запрос — включён резервный режим (арт. ${sku}). Карточку можно сразу донастроить.`,
  };
}
