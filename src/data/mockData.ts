export interface Batch {
  batchId: string;
  lotNumber: string;
  expiryDate: string; // YYYY-MM-DD
  quantity: number;
  shelfLocation: string;
  isQuarantine: boolean;
}

export interface Product {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  subtitle: string;
  form: 'Tablet' | 'Softjel' | 'Pastil' | 'Sıvı/Damla';
  unit: 'Kutu' | 'Şişe';
  unitsPerCarton: number;
  category: 'Vitamin & Mineral' | 'Omega & Yağ Asitleri' | 'Pastil & Bitkisel' | 'Bağışıklık';
  minCriticalStock: number;
  zone: 'A1' | 'B2' | 'C1' | 'KARANTINA';
  storageCondition: string;
  imageUrl?: string;
  batches: Batch[];
}

export type UserRole = 'Depo Çalışanı' | 'Depo Sorumlusu' | 'Admin';

export interface Transaction {
  id: string;
  timestamp: string;
  type: 'STOK_GİRİŞİ' | 'STOK_ÇIKIŞI' | 'TRANSFER' | 'SAYIM_DÜZELTME' | 'TERS_KAYIT';
  productSku: string;
  productName: string;
  lotNumber: string;
  amount: number;
  unit: string;
  sourceShelf: string;
  targetShelf: string;
  userRole: UserRole;
  note: string;
  isReversed?: boolean;
}

export interface ShelfLocation {
  id: string;
  code: string;
  zone: 'A1' | 'B2' | 'C1' | 'KARANTINA';
  label: string;
  temperatureRule: string;
  isActive: boolean;
}

export interface WarehouseUser {
  id: string;
  name: string;
  employeeCode: string;
  email?: string;
  authUserId?: string;
  role: UserRole;
  assignedZone: string;
  isActive: boolean;
}

export interface SystemRules {
  minExpiryDaysForExit: number;
  enforceFefoPriority: boolean;
  requireCountNote: boolean;
}

export const DEFAULT_SYSTEM_RULES: SystemRules = {
  minExpiryDaysForExit: 30,
  enforceFefoPriority: true,
  requireCountNote: true,
};

export const INITIAL_SYSTEM_RULES: SystemRules = DEFAULT_SYSTEM_RULES;

/**
 * CareUp Mobil Depo Yönetim Sistemi:
 * Kod içerisindeki tüm yapay/hazır veriler kaldırılmıştır.
 * Sistem %100 canlı Supabase PostgreSQL veritabanı ile çalışır.
 */
/**
 * Varsayılan Ambar & Raf Topolojisi:
 * Veritabanında hiç raf tanımı bulunmadığında (ilk kurulumda) A1, B2, C1 ve KARANTINA
 * bölgeleri için standart raf adreslerini otomatik oluşturmak üzere kullanılır.
 */
export const DEFAULT_SHELVES: ShelfLocation[] = [
  // A1 - Ana Raf (Oda Sıcaklığı)
  {
    id: 'sh-a1-01-01',
    code: 'RAF-A1-01-01',
    zone: 'A1',
    label: 'A1 Koridor • 1. Raf • 1. Göz (Ana Stok)',
    temperatureRule: 'Oda Sıcaklığı (<25°C)',
    isActive: true,
  },
  {
    id: 'sh-a1-01-02',
    code: 'RAF-A1-01-02',
    zone: 'A1',
    label: 'A1 Koridor • 1. Raf • 2. Göz (Ana Stok)',
    temperatureRule: 'Oda Sıcaklığı (<25°C)',
    isActive: true,
  },
  {
    id: 'sh-a1-02-01',
    code: 'RAF-A1-02-01',
    zone: 'A1',
    label: 'A1 Koridor • 2. Raf • 1. Göz (Katı Dozaj Alanı)',
    temperatureRule: 'Oda Sıcaklığı (<25°C)',
    isActive: true,
  },
  {
    id: 'sh-a1-02-02',
    code: 'RAF-A1-02-02',
    zone: 'A1',
    label: 'A1 Koridor • 2. Raf • 2. Göz (Yedek Stok)',
    temperatureRule: 'Oda Sıcaklığı (<25°C)',
    isActive: true,
  },
  // B2 - Serin Depo (İklimlendirmeli)
  {
    id: 'sh-b2-01-01',
    code: 'RAF-B2-01-01',
    zone: 'B2',
    label: 'B2 Serin Depo • 1. Raf • 1. Göz (Omega & Softjel)',
    temperatureRule: 'Serin Depo (15-22°C)',
    isActive: true,
  },
  {
    id: 'sh-b2-01-02',
    code: 'RAF-B2-01-02',
    zone: 'B2',
    label: 'B2 Serin Depo • 1. Raf • 2. Göz (Sıvı & Damla)',
    temperatureRule: 'Serin Depo (15-22°C)',
    isActive: true,
  },
  {
    id: 'sh-b2-02-01',
    code: 'RAF-B2-02-01',
    zone: 'B2',
    label: 'B2 Serin Depo • 2. Raf • 1. Göz (Isıya Duyarlı)',
    temperatureRule: 'Serin Depo (15-22°C)',
    isActive: true,
  },
  // C1 - Pastil & Bitkisel Alanı
  {
    id: 'sh-c1-01-01',
    code: 'RAF-C1-01-01',
    zone: 'C1',
    label: 'C1 Pastil Alanı • 1. Raf • 1. Göz (Pastil & Bitkisel)',
    temperatureRule: 'Kuru Depo (<25°C, <%60 Nem)',
    isActive: true,
  },
  {
    id: 'sh-c1-01-02',
    code: 'RAF-C1-01-02',
    zone: 'C1',
    label: 'C1 Pastil Alanı • 1. Raf • 2. Göz (Bağışıklık Serisi)',
    temperatureRule: 'Kuru Depo (<25°C, <%60 Nem)',
    isActive: true,
  },
  {
    id: 'sh-c1-02-01',
    code: 'RAF-C1-02-01',
    zone: 'C1',
    label: 'C1 Pastil Alanı • 2. Raf • 1. Göz (Hızlı Tüketim)',
    temperatureRule: 'Kuru Depo (<25°C, <%60 Nem)',
    isActive: true,
  },
  // KARANTINA - İzolasyon & Kontrol
  {
    id: 'sh-kar-01',
    code: 'KARANTINA-01',
    zone: 'KARANTINA',
    label: 'Karantina Alanı • 1. Bölüm (Miad & Kalite Kontrol)',
    temperatureRule: 'İzolasyon Alanı (<25°C)',
    isActive: true,
  },
  {
    id: 'sh-kar-02',
    code: 'KARANTINA-02',
    zone: 'KARANTINA',
    label: 'Karantina Alanı • 2. Bölüm (Hasarlı & İade İzolasyon)',
    temperatureRule: 'İzolasyon Alanı (<25°C)',
    isActive: true,
  },
];

export const INITIAL_SHELVES: ShelfLocation[] = DEFAULT_SHELVES;
export const INITIAL_USERS: WarehouseUser[] = [];
export const INITIAL_PRODUCTS: Product[] = [];
export const INITIAL_TRANSACTIONS: Transaction[] = [];
