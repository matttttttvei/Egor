import { EgorBoutiqueItem, ProductItem, Transaction } from '../types';
import egorAvatarImg from '../assets/images/egor_avatar_1797499744150.jpg';
import coverEp133Img from '../assets/images/cover_ep133_sampler_1797509959790.jpg';
import coverNothingEarImg from '../assets/images/cover_nothing_ear_1797509960764.jpg';
import coverMechKeyboardImg from '../assets/images/cover_mech_keyboard_1797509961807.jpg';
import coverThermoMugImg from '../assets/images/cover_thermo_mug_1797509961023.jpg';
import coverHeavyHoodieImg from '../assets/images/cover_heavy_hoodie_1797509960595.jpg';
import egorMaidClassicImg from '../assets/images/egor_maid_classic_1797499743945.jpg';
import egorMaidTacticalImg from '../assets/images/egor_maid_tactical_1797499743619.jpg';
import coverLaceMaidImg from '../assets/images/cover_lace_maid_1797509961346.jpg';
import egorPinkSuitImg from '../assets/images/egor_pink_suit_1797499742945.jpg';
import egorCatEarsImg from '../assets/images/egor_cat_ears_1797499741381.jpg';
import egorThighHighsImg from '../assets/images/egor_thigh_highs_1797499741853.jpg';

export const AVATAR_IMAGE = egorAvatarImg;

export const LEGACY_IMAGE_URL_MAP: Record<string, string> = {
  './src/assets/images/egor_avatar_1797499744150.jpg': egorAvatarImg,
  './src/assets/images/cover_ep133_sampler_1797509959790.jpg': coverEp133Img,
  './src/assets/images/cover_nothing_ear_1797509960764.jpg': coverNothingEarImg,
  './src/assets/images/cover_mech_keyboard_1797509961807.jpg': coverMechKeyboardImg,
  './src/assets/images/cover_thermo_mug_1797509961023.jpg': coverThermoMugImg,
  './src/assets/images/cover_heavy_hoodie_1797509960595.jpg': coverHeavyHoodieImg,
  './src/assets/images/egor_maid_classic_1797499743945.jpg': egorMaidClassicImg,
  './src/assets/images/egor_maid_tactical_1797499743619.jpg': egorMaidTacticalImg,
  './src/assets/images/cover_lace_maid_1797509961346.jpg': coverLaceMaidImg,
  './src/assets/images/egor_pink_suit_1797499742945.jpg': egorPinkSuitImg,
  './src/assets/images/egor_cat_ears_1797499741381.jpg': egorCatEarsImg,
  './src/assets/images/egor_thigh_highs_1797499741853.jpg': egorThighHighsImg,
};

export const SEED_COVER_MAP: Record<string, string[]> = {
  'seed-wb-218493012': [coverEp133Img],
  'seed-ozon-1492038412': [coverNothingEarImg],
};

export const INITIAL_CATALOG_ITEMS: ProductItem[] = [
  {
    id: 'seed-wb-218493012',
    sku: '218493012',
    platform: 'wildberries',
    title: 'Компактный синтезатор-сэмплер EP-133 K.O. II',
    brand: 'Teenage Engineering',
    price: 34900,
    oldPrice: 41200,
    images: [coverEp133Img],
    description:
      'Портативный сэмплер в индустриальном корпусе с механическими клавишами, 64 МБ памяти и встроенным секвенсором. Незаменим, чтобы записывать биты под звук метели.',
    specs: [
      { label: 'Артикул WB', value: '218493012' },
      { label: 'Полифония', value: '12 моно / 6 стерео' },
      { label: 'Питание', value: '4×AAA или USB-C' },
      { label: 'Вес', value: '620 г' },
    ],
    sourceUrl: 'https://www.wildberries.ru/catalog/218493012/detail.aspx',
    addedAt: Date.now() - 86400000 * 2,
  },
  {
    id: 'seed-ozon-1492038412',
    sku: '1492038412',
    platform: 'ozon',
    title: 'Беспроводные наушники Nothing Ear (a) Black',
    brand: 'Nothing',
    price: 9490,
    oldPrice: 12990,
    images: [coverNothingEarImg],
    description:
      'Полупрозрачный корпус, активное шумоподавление до 45 дБ и поддержка LDAC. Идеально отсекают вопросы окружающих, зачем Егору розовый бархатный пиджак.',
    specs: [
      { label: 'Код Ozon', value: '1492038412' },
      { label: 'Шумоподавление', value: 'ANC 45 дБ' },
      { label: 'Автономность', value: 'До 42.5 ч' },
      { label: 'Защита', value: 'IP54' },
    ],
    sourceUrl: 'https://www.ozon.ru/product/besprovodnye-naushniki-nothing-ear-1492038412/',
    addedAt: Date.now() - 86400000,
  },
];

export const INITIAL_TRANSACTIONS: Transaction[] = [
  {
    id: 'tx-init-1',
    type: 'topup',
    title: 'Стартовый депозит',
    subtitle: 'Пополнение личного счёта',
    amount: 25000,
    createdAt: Date.now() - 86400000 * 2,
  },
  {
    id: 'tx-init-2',
    type: 'game',
    title: 'Кэшбэк: Тушканчик-Гонки 3D',
    subtitle: 'Премия за уклонение от сугробов',
    amount: 1200,
    createdAt: Date.now() - 3600000 * 5,
  },
];

export const DAILY_PRIZES = [
  { day: 1, reward: 500, label: 'Базовый кэшбэк' },
  { day: 2, reward: 750, label: 'Снежная дотация' },
  { day: 3, reward: 1000, label: 'На кофе и круассан' },
  { day: 4, reward: 1500, label: 'Доставка без очереди' },
  { day: 5, reward: 2500, label: 'Фонд тушканчика' },
  { day: 6, reward: 4000, label: 'Премия стиля' },
  { day: 7, reward: 10000, label: 'Гран-при Егора' },
];

export const EGOR_BOUTIQUE_ITEMS: EgorBoutiqueItem[] = [
  {
    id: 'egor-maid-classic',
    sku: 'EG-MAID-01',
    title: 'Костюм горничной «Версаль Монохром»',
    category: 'Классика бутика',
    price: 6900,
    image: egorMaidClassicImg,
    sizes: ['S', 'M', 'L', 'XL', 'На вырост'],
    description:
      'Строгий чёрно-белый силуэт с накрахмаленным фартуком и бантом на пояснице. Швейцарская точность складок для уборки в комнате и важных созвонов в Zoom.',
    specs: [
      { label: 'Уровень комфорта', value: '10/10' },
      { label: 'Степень милоты', value: 'Критическая' },
      { label: 'Аэродинамика юбки', value: '0.24 Cx' },
      { label: 'Совместимость с чаем', value: 'Полная' },
    ],
    roflNote: 'Егор сказал, что это строго для косплея, но не снимает третьи сутки.',
  },
  {
    id: 'egor-maid-tactical',
    sku: 'EG-SPEC-02',
    title: 'Тактический костюм горничной «SpecOps Maid»',
    category: 'Индустриальный спецотряд',
    price: 14200,
    image: egorMaidTacticalImg,
    sizes: ['M', 'L', 'XL', 'Броне-XL'],
    description:
      'Гибрид кружевного воротничка и нагрудной разгрузки с фастексами. В нагрудные карманы помещаются два энергетика, мультитул и пачка влажных салфеток.',
    specs: [
      { label: 'Вместимость', value: '4 энергетика + пылесос' },
      { label: 'Защита от кринжа', value: '+100%' },
      { label: 'Стропы', value: 'Cordura 1000D + кружево' },
      { label: 'Степень милоты', value: 'Боевая' },
    ],
    roflNote: 'Готов к зачистке пыли на высоте до 2.4 метров.',
  },
  {
    id: 'egor-maid-lace',
    sku: 'EG-LACE-03',
    title: 'Кружевной костюм горничной «Аристократ»',
    category: 'Вечерняя коллекция',
    price: 8900,
    image: coverLaceMaidImg,
    sizes: ['S', 'M', 'L', 'На вырост'],
    description:
      'Облегчённая модель с двойным французским кружевом по подолу и воротнику-стойкой. Поставляется в фирменной чёрной коробке без опознавательных знаков.',
    specs: [
      { label: 'Уровень комфорта', value: '11/10' },
      { label: 'Шуршание кружева', value: 'Бесшумное' },
      { label: 'Конспирация доставки', value: 'Уровень 5' },
      { label: 'Эстетика', value: 'Одобрено курьером WB' },
    ],
    roflNote: 'Курьер молча кивнул и с уважением передал пакет.',
  },
  {
    id: 'egor-pink-suit',
    sku: 'EG-PINK-04',
    title: 'Розовый бархатный костюм «Фуксия Люкс»',
    category: 'Главный акцент сезона',
    price: 19900,
    image: egorPinkSuitImg,
    sizes: ['S', 'M', 'L', 'XL'],
    description:
      'Единственное яркое пятно в радиусе пяти километров. Двубортный плюшевый пиджак и брюки цвета экстремальной фуксии для похода за хлебом или на совет директоров.',
    specs: [
      { label: 'Уровень комфорта', value: 'Плюшевый максимум' },
      { label: 'Заметность в метель', value: '100%' },
      { label: 'Материал', value: 'Итальянский бархат-стрейч' },
      { label: 'Уверенность Егора', value: 'Зашкаливает' },
    ],
    roflNote: 'Даже светофоры переключаются на зелёный, когда Егор в этом пиджаке.',
  },
  {
    id: 'egor-cat-ears',
    sku: 'EG-EARS-05',
    title: 'Кошачьи ушки «Мяу-Тактикал Ti»',
    category: 'Аксессуар',
    price: 2400,
    image: egorCatEarsImg,
    sizes: ['One Size', 'На любую голову'],
    description:
      'Ободок из матового чёрного велюра с застёжкой из шлифованного титана. Улучшают приём Wi-Fi на 0% и настроение всей компании на 200%.',
    specs: [
      { label: 'Застёжка', value: 'Титан Grade 5' },
      { label: 'Степень милоты', value: 'Необратимая' },
      { label: 'Посадка', value: 'Не слетают при беге' },
      { label: 'Мяу-фактор', value: '9.8 / 10' },
    ],
    roflNote: 'Обязательны к ношению при открытии пункта выдачи.',
  },
  {
    id: 'egor-thigh-highs',
    sku: 'EG-SOCK-06',
    title: 'Полосатые чулки с бантами «AW26»',
    category: 'Аксессуар',
    price: 1850,
    image: egorThighHighsImg,
    sizes: ['39–43', '43–46 (Егор Edition)'],
    description:
      'Хлопковые гольфы выше колена в контрастную зебру с атласными бантами. Обеспечивают +15 к скорости кодинга и +30 к теплоизоляции зимой.',
    specs: [
      { label: 'Уровень комфорта', value: '10/10' },
      { label: 'Бонус к FPS в коде', value: '+24 FPS' },
      { label: 'Эластичность', value: 'Силиконовая лента' },
      { label: 'Полоски', value: 'Швейцарская геометрия' },
    ],
    roflNote: 'Официальная экипировка старшего разработчика.',
  },
];

export const PROMO_CODES: Record<string, { bonus: number; discountPct: number; label: string }> = {
  EGOR: { bonus: 3000, discountPct: 15, label: 'Фонд гардероба Егора: +3 000 ₽ и скидка 15%' },
  TUSHKAN: { bonus: 1500, discountPct: 10, label: 'Спонсорство тушканчика: +1 500 ₽ и скидка 10%' },
  MAID: { bonus: 2000, discountPct: 20, label: 'Спецпропуск горничной: +2 000 ₽ и скидка 20%' },
  PINK: { bonus: 5000, discountPct: 25, label: 'Режим Фуксия: +5 000 ₽ и скидка 25%' },
};

export const ROFL_QUOTES: string[] = [
  'Если посылка с Wildberries идёт дольше недели — тушканчик уже примерил её на складе в Коледино.',
  'Егор Кишиченко доказал: тактический фартук горничной повышает производительность труда на 42%.',
  'Монохромный интерфейс — это когда снаружи строгий финтех, а внутри розовый бархатный пиджак.',
  'Совет дня: не выводите деньги с баланса в метель, сначала проверьте, накормлен ли 3D-тушканчик.',
  'По статистике бутика, 9 из 10 программистов в полосатых чулках находят баг на 18 минут быстрее.',
];
