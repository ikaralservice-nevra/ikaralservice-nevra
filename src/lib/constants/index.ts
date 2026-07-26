// Application Constants
export const APP_NAME = 'iKaral Store';
export const APP_DESCRIPTION = 'Toko online terpercaya untuk aksesori dan sparepart ponsel';
export const APP_VERSION = '1.0.0';

// Pagination
export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_SIZE = 12;
export const MAX_PAGE_SIZE = 100;

// Product Constants
export const PRODUCT_STATUS = {
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
  ARCHIVED: 'ARCHIVED',
  OUT_OF_STOCK: 'OUT_OF_STOCK',
} as const;

export const PRODUCT_SORT_OPTIONS = [
  { value: 'newest', label: 'Terbaru' },
  { value: 'price-asc', label: 'Harga: Rendah ke Tinggi' },
  { value: 'price-desc', label: 'Harga: Tinggi ke Rendah' },
  { value: 'name-asc', label: 'Nama: A-Z' },
  { value: 'name-desc', label: 'Nama: Z-A' },
  { value: 'bestseller', label: 'Terlaris' },
  { value: 'rating', label: 'Rating Tertinggi' },
] as const;

// Order Constants
export const ORDER_STATUS = {
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  PROCESSING: 'PROCESSING',
  PACKING: 'PACKING',
  SHIPPED: 'SHIPPED',
  DELIVERED: 'DELIVERED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  REFUNDED: 'REFUNDED',
  RETURNED: 'RETURNED',
} as const;

export const ORDER_STATUS_COLORS = {
  PENDING: 'bg-yellow-100 text-yellow-700',
  CONFIRMED: 'bg-blue-100 text-blue-700',
  PROCESSING: 'bg-blue-100 text-blue-700',
  PACKING: 'bg-blue-100 text-blue-700',
  SHIPPED: 'bg-blue-100 text-blue-700',
  DELIVERED: 'bg-green-100 text-green-700',
  COMPLETED: 'bg-green-100 text-green-700',
  CANCELLED: 'bg-red-100 text-red-700',
  REFUNDED: 'bg-gray-100 text-gray-700',
  RETURNED: 'bg-orange-100 text-orange-700',
} as const;

export const ORDER_STATUS_LABELS = {
  PENDING: 'Menunggu Pembayaran',
  CONFIRMED: 'Pembayaran Diterima',
  PROCESSING: 'Sedang Diproses',
  PACKING: 'Sedang Dikemas',
  SHIPPED: 'Diserahkan ke Kurir',
  DELIVERED: 'Tiba',
  COMPLETED: 'Pesanan Selesai',
  CANCELLED: 'Dibatalkan',
  REFUNDED: 'Dana Dikembalikan',
  RETURNED: 'Retur',
} as const;

// Payment Constants
export const PAYMENT_METHODS = {
  MIDTRANS: 'MIDTRANS',
  QRIS: 'QRIS',
  VA: 'VIRTUAL_ACCOUNT',
  EWALLET: 'E_WALLET',
  TRANSFER: 'TRANSFER',
  COD: 'COD',
  IN_STORE: 'IN_STORE',
} as const;

export const PAYMENT_STATUS = {
  PENDING: 'PENDING',
  PAID: 'PAID',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
  EXPIRED: 'EXPIRED',
} as const;

// User Roles
export const USER_ROLES = {
  CUSTOMER: 'CUSTOMER',
  ADMIN: 'ADMIN',
  STAFF: 'STAFF',
  TECHNICIAN: 'TECHNICIAN',
} as const;

// Shipping Constants
export const SHIPPING_METHODS = {
  REGULAR: 'REGULAR',
  EXPRESS: 'EXPRESS',
  SAME_DAY: 'SAME_DAY',
  PICKUP: 'PICKUP',
} as const;

// Storage Constants
export const STORAGE_PATHS = {
  PRODUCTS: 'products',
  BANNERS: 'banners',
  USERS: 'users',
  ORDERS: 'orders',
  REVIEWS: 'reviews',
} as const;

// File Upload Constants
export const FILE_TYPES = {
  IMAGE: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  VIDEO: ['video/mp4', 'video/webm'],
  DOCUMENT: ['application/pdf', 'application/msword'],
} as const;

export const MAX_FILE_SIZES = {
  IMAGE: 5 * 1024 * 1024, // 5MB
  VIDEO: 50 * 1024 * 1024, // 50MB
  DOCUMENT: 10 * 1024 * 1024, // 10MB
} as const;

// Validation Constants
export const VALIDATION = {
  EMAIL: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
  PHONE: /^[0-9]{10,15}$/,
  PASSWORD: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/,
  POSTAL_CODE: /^[0-9]{5}$/,
} as const;

// Error Messages
export const ERROR_MESSAGES = {
  REQUIRED: 'Field ini wajib diisi',
  EMAIL_INVALID: 'Format email tidak valid',
  PHONE_INVALID: 'Format nomor telepon tidak valid',
  PASSWORD_WEAK: 'Password minimal 8 karakter dengan huruf besar, kecil, angka, dan simbol',
  PASSWORD_MISMATCH: 'Password tidak cocok',
  STOCK_INSUFFICIENT: 'Stok tidak mencukupi',
  PRODUCT_NOT_FOUND: 'Produk tidak ditemukan',
  ORDER_NOT_FOUND: 'Pesanan tidak ditemukan',
  USER_NOT_FOUND: 'Pengguna tidak ditemukan',
  UNAUTHORIZED: 'Anda tidak memiliki akses',
  FORBIDDEN: 'Akses ditolak',
  INTERNAL_ERROR: 'Terjadi kesalahan internal',
  NOT_FOUND: 'Data tidak ditemukan',
} as const;

// Success Messages
export const SUCCESS_MESSAGES = {
  ORDER_PLACED: 'Pesanan berhasil dibuat',
  PAYMENT_SUCCESS: 'Pembayaran berhasil',
  LOGIN_SUCCESS: 'Berhasil masuk',
  LOGOUT_SUCCESS: 'Berhasil keluar',
  PROFILE_UPDATED: 'Profil berhasil diperbarui',
  PASSWORD_CHANGED: 'Password berhasil diubah',
  ADDRESS_SAVED: 'Alamat berhasil disimpan',
  PRODUCT_ADDED: 'Produk berhasil ditambahkan',
  CART_UPDATED: 'Keranjang berhasil diperbarui',
  REVIEW_SUBMITTED: 'Ulasan berhasil dikirim',
} as const;

// API Constants
export const API_ENDPOINTS = {
  AUTH: '/api/auth',
  USERS: '/api/users',
  PRODUCTS: '/api/products',
  CATEGORIES: '/api/categories',
  BRANDS: '/api/brands',
  ORDERS: '/api/orders',
  CART: '/api/cart',
  WISHLIST: '/api/wishlist',
  ADDRESSES: '/api/addresses',
  PAYMENTS: '/api/payments',
  SHIPPING: '/api/shipping',
  REVIEWS: '/api/reviews',
  BANNERS: '/api/banners',
  VOUCHERS: '/api/vouchers',
  ANALYTICS: '/api/analytics',
  ADMIN: '/api/admin',
} as const;

// Cache Keys
export const CACHE_KEYS = {
  PRODUCTS: 'products',
  CATEGORIES: 'categories',
  BRANDS: 'brands',
  BANNERS: 'banners',
  USER_CART: (userId: string) => `cart:${userId}`,
  USER_WISHLIST: (userId: string) => `wishlist:${userId}`,
  USER_ORDERS: (userId: string) => `orders:${userId}`,
  PRODUCT_DETAIL: (productId: string) => `product:${productId}`,
} as const;

// Rate Limiting
export const RATE_LIMIT = {
  WINDOW_MS: 900000, // 15 minutes
  MAX_REQUESTS: 100,
  AUTH_WINDOW_MS: 300000, // 5 minutes
  AUTH_MAX_REQUESTS: 10,
} as const;

// Session
export const SESSION = {
  MAX_AGE: 86400, // 24 hours in seconds
  UPDATE_AGE: 3600, // 1 hour in seconds
  COOKIE_NAME: 'next-auth.session-token',
} as const;

// Currency
export const CURRENCY = {
  SYMBOL: 'Rp',
  CODE: 'IDR',
  FORMAT: (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  },
};

// Countries and Regions (Indonesia)
export const INDONESIA = {
  CODE: 'ID',
  NAME: 'Indonesia',
  PROVINCES: [
    'Aceh', 'Sumatera Utara', 'Sumatera Barat', 'Riau', 'Kepulauan Riau',
    'Jambi', 'Sumatera Selatan', 'Bengkulu', 'Lampung', 'Bangka Belitung',
    'DKI Jakarta', 'Banten', 'Jawa Barat', 'Jawa Tengah', 'DI Yogyakarta',
    'Jawa Timur', 'Bali', 'Nusa Tenggara Barat', 'Nusa Tenggara Timur',
    'Kalimantan Barat', 'Kalimantan Tengah', 'Kalimantan Selatan',
    'Kalimantan Timur', 'Kalimantan Utara', 'Sulawesi Utara', 'Gorontalo',
    'Sulawesi Tengah', 'Sulawesi Barat', 'Sulawesi Selatan', 'Sulawesi Tenggara',
    'Maluku', 'Maluku Utara', 'Papua Barat', 'Papua',
  ],
};

// Device Types
export const DEVICE_TYPES = [
  'Apple',
  'Samsung',
  'Xiaomi',
  'Oppo',
  'Vivo',
  'Realme',
  'Infinix',
  'Tecno',
  'Universal',
  'Tools Teknisi',
] as const;

// Component Types
export const COMPONENT_TYPES = [
  'LCD',
  'Baterai',
  'Flexible',
  'Charging Port',
  'Kamera',
  'Housing',
  'Speaker',
  'Microphone',
  'IC',
  'Mesin/Board',
  'Tempered Glass',
  'Casing',
  'Charger',
  'Kabel',
  'Earphone',
  'Powerbank',
  'Lainnya',
] as const;

// Quality Types
export const QUALITY_TYPES = [
  'Original Pull',
  'OEM',
  'Incell',
  'Hard OLED',
  'Aftermarket',
  'Premium',
  'Standard',
  'Ekonomi',
] as const;

// Warranty Types
export const WARRANTY_TYPES = [
  '7 Hari',
  '14 Hari',
  '1 Bulan',
  '3 Bulan',
  '6 Bulan',
  '1 Tahun',
  'Tidak Ada',
] as const;

// Condition Types
export const CONDITION_TYPES = [
  'Baru',
  'Second',
  'Refurbished',
  'Original',
  'Replica',
] as const;