import { Role, OrderStatus, PaymentStatus, ProductStatus } from '@prisma/client';

// User Types
export interface User {
  id: string;
  googleId?: string;
  email: string;
  name?: string;
  image?: string;
  phone?: string;
  role: Role;
  isActive: boolean;
  emailVerified?: Date;
  createdAt: Date;
  updatedAt: Date;
  preferredLanguage?: string;
  notificationPreferences?: Record<string, any>;
}

export interface UserWithAddresses extends User {
  addresses: Address[];
}

export interface UserProfile extends User {
  addresses: Address[];
  ordersCount: number;
  wishlistCount: number;
  totalSpent: number;
}

// Address Types
export interface Address {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  subdistrict: string;
  postalCode: string;
  fullAddress: string;
  latitude?: number;
  longitude?: number;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AddressInput {
  label: string;
  recipientName: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  subdistrict: string;
  postalCode: string;
  fullAddress: string;
  latitude?: number;
  longitude?: number;
  isDefault?: boolean;
}

// Product Types
export interface Product {
  id: string;
  sku: string;
  barcode?: string;
  name: string;
  slug: string;
  description: string;
  shortDescription?: string;
  status: ProductStatus;
  isFeatured: boolean;
  isNew: boolean;
  isBestseller: boolean;
  weight?: number;
  length?: number;
  width?: number;
  height?: number;
  isFragile: boolean;
  createdAt: Date;
  updatedAt: Date;
  brandId?: string;
  brand?: Brand;
  categories?: Category[];
  models?: DeviceModel[];
  compatibilities?: ProductCompatibility[];
  variants?: ProductVariant[];
  images?: ProductImage[];
  reviews?: Review[];
  stock?: Stock[];
  supplier?: Supplier;
}

export interface ProductInput {
  sku: string;
  barcode?: string;
  name: string;
  slug: string;
  description: string;
  shortDescription?: string;
  status?: ProductStatus;
  isFeatured?: boolean;
  isNew?: boolean;
  isBestseller?: boolean;
  weight?: number;
  length?: number;
  width?: number;
  height?: number;
  isFragile?: boolean;
  brandId?: string;
  categoryIds?: string[];
  modelIds?: string[];
  variants?: ProductVariantInput[];
  images?: ProductImageInput[];
  compatibilities?: ProductCompatibilityInput[];
}

export interface ProductWithDetails extends Product {
  brand?: Brand;
  categories: Category[];
  models: DeviceModel[];
  variants: ProductVariant[];
  images: ProductImage[];
  stock: Stock[];
  reviews: Review[];
  averageRating: number;
  reviewCount: number;
  soldCount: number;
}

// Category Types
export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  image?: string;
  parentId?: string;
  order: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  parent?: Category;
  children?: Category[];
}

export interface CategoryInput {
  name: string;
  slug: string;
  description?: string;
  image?: string;
  parentId?: string;
  order?: number;
  isActive?: boolean;
}

// Brand Types
export interface Brand {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
  description: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface BrandInput {
  name: string;
  slug: string;
  logo?: string;
  description?: string;
  isActive?: boolean;
}

// Device Model Types
export interface DeviceModel {
  id: string;
  brandId: string;
  name: string;
  slug: string;
  modelNumber?: string;
  year?: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  brand?: Brand;
}

export interface DeviceModelInput {
  brandId: string;
  name: string;
  slug: string;
  modelNumber?: string;
  year?: number;
  isActive?: boolean;
}

// Product Variant Types
export interface ProductVariant {
  id: string;
  productId: string;
  name: string;
  value: string;
  sku?: string;
  price: number;
  compareAtPrice?: number;
  costPrice?: number;
  stock: number;
  minStock: number;
  weight?: number;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
  images?: ProductImage[];
}

export interface ProductVariantInput {
  name: string;
  value: string;
  sku?: string;
  price: number;
  compareAtPrice?: number;
  costPrice?: number;
  stock?: number;
  minStock?: number;
  weight?: number;
  isDefault?: boolean;
  images?: ProductImageInput[];
}

// Product Image Types
export interface ProductImage {
  id: string;
  productId?: string;
  variantId?: string;
  url: string;
  altText?: string;
  isPrimary: boolean;
  order: number;
  createdAt: Date;
}

export interface ProductImageInput {
  url: string;
  altText?: string;
  isPrimary?: boolean;
  order?: number;
}

// Product Compatibility Types
export interface ProductCompatibility {
  id: string;
  productId: string;
  brandId?: string;
  modelId?: string;
  componentType: string;
  notes?: string;
  createdAt: Date;
}

export interface ProductCompatibilityInput {
  brandId?: string;
  modelId?: string;
  componentType: string;
  notes?: string;
}

// Stock Types
export interface Stock {
  id: string;
  productId: string;
  variantId?: string;
  location?: string;
  quantity: number;
  reserved: number;
  supplierId?: string;
  batchNumber?: string;
  expiryDate?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface StockInput {
  productId: string;
  variantId?: string;
  location?: string;
  quantity: number;
  reserved?: number;
  supplierId?: string;
  batchNumber?: string;
  expiryDate?: Date;
}

// Supplier Types
export interface Supplier {
  id: string;
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface SupplierInput {
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
  isActive?: boolean;
}

// Cart Types
export interface Cart {
  id: string;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
  items: CartItem[];
  vouchers: CartVoucher[];
  subtotal: number;
  total: number;
}

export interface CartItem {
  id: string;
  cartId: string;
  productId: string;
  variantId?: string;
  quantity: number;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
  product?: Product;
  variant?: ProductVariant;
}

export interface CartItemInput {
  productId: string;
  variantId?: string;
  quantity: number;
  notes?: string;
}

export interface CartVoucher {
  id: string;
  cartId: string;
  voucherId: string;
  code: string;
  discount: number;
  createdAt: Date;
}

// Voucher Types
export interface Voucher {
  id: string;
  code: string;
  name: string;
  description?: string;
  type: VoucherType;
  value: number;
  minPurchase?: number;
  maxDiscount?: number;
  startDate: Date;
  endDate: Date;
  maxUsage?: number;
  usageCount: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type VoucherType = 'PERCENTAGE' | 'FIXED_AMOUNT' | 'FREE_SHIPPING';

export interface VoucherInput {
  code: string;
  name: string;
  description?: string;
  type: VoucherType;
  value: number;
  minPurchase?: number;
  maxDiscount?: number;
  startDate: Date;
  endDate: Date;
  maxUsage?: number;
  isActive?: boolean;
}

// Order Types
export interface Order {
  id: string;
  orderNumber: string;
  userId?: string;
  status: OrderStatus;
  subtotal: number;
  discount: number;
  shippingFee: number;
  total: number;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
  shippingAddressId?: string;
  shippingMethod?: string;
  trackingNumber?: string;
  courier?: string;
  estimatedDelivery?: Date;
  deliveredAt?: Date;
  paymentMethod?: string;
  paymentStatus: PaymentStatus;
  paymentReference?: string;
  paidAt?: Date;
  user?: User;
  address?: Address;
  items: OrderItem[];
  vouchers: OrderVoucher[];
  statusHistory: OrderStatusHistory[];
  payments: Payment[];
}

export interface OrderInput {
  items: OrderItemInput[];
  shippingAddressId: string;
  shippingMethod: string;
  paymentMethod: string;
  notes?: string;
  voucherIds?: string[];
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  variantId?: string;
  quantity: number;
  price: number;
  total: number;
  notes?: string;
  createdAt: Date;
  product?: Product;
  variant?: ProductVariant;
}

export interface OrderItemInput {
  productId: string;
  variantId?: string;
  quantity: number;
  price: number;
  notes?: string;
}

export interface OrderVoucher {
  id: string;
  orderId: string;
  voucherId: string;
  code: string;
  discount: number;
  createdAt: Date;
}

export interface OrderStatusHistory {
  id: string;
  orderId: string;
  status: OrderStatus;
  notes?: string;
  createdAt: Date;
}

// Payment Types
export interface Payment {
  id: string;
  orderId: string;
  amount: number;
  method: string;
  status: PaymentStatus;
  reference?: string;
  rawResponse?: Record<string, any>;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaymentInput {
  orderId: string;
  amount: number;
  method: string;
  reference?: string;
}

// Review Types
export interface Review {
  id: string;
  productId: string;
  userId: string;
  orderId?: string;
  rating: number;
  comment: string;
  images: string[];
  video?: string;
  isApproved: boolean;
  isVisible: boolean;
  createdAt: Date;
  updatedAt: Date;
  product?: Product;
  user?: User;
  order?: Order;
  replies: ReviewReply[];
}

export interface ReviewInput {
  productId: string;
  orderId?: string;
  rating: number;
  comment: string;
  images?: string[];
  video?: string;
}

export interface ReviewReply {
  id: string;
  reviewId: string;
  userId: string;
  content: string;
  createdAt: Date;
  review?: Review;
  user?: User;
}

export interface ReviewReplyInput {
  reviewId: string;
  content: string;
}

// Wishlist Types
export interface Wishlist {
  id: string;
  userId: string;
  productId: string;
  createdAt: Date;
  user?: User;
  product?: Product;
}

export interface WishlistInput {
  productId: string;
}

// Activity Log Types
export interface ActivityLog {
  id: string;
  userId?: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValue?: Record<string, any>;
  newValue?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
  createdAt: Date;
  user?: User;
}

export interface ActivityLogInput {
  action: string;
  entityType: string;
  entityId: string;
  oldValue?: Record<string, any>;
  newValue?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
}

// Banner Types
export interface Banner {
  id: string;
  title: string;
  subtitle?: string;
  image: string;
  link?: string;
  type: BannerType;
  startDate: Date;
  endDate: Date;
  order: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type BannerType = 'PROMO' | 'NEW_PRODUCT' | 'FLASH_SALE' | 'GENERAL';

export interface BannerInput {
  title: string;
  subtitle?: string;
  image: string;
  link?: string;
  type: BannerType;
  startDate: Date;
  endDate: Date;
  order?: number;
  isActive?: boolean;
}

// Flash Sale Types
export interface FlashSale {
  id: string;
  productId: string;
  startDate: Date;
  endDate: Date;
  salePrice: number;
  quantity?: number;
  soldCount: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  product?: Product;
}

export interface FlashSaleInput {
  productId: string;
  startDate: Date;
  endDate: Date;
  salePrice: number;
  quantity?: number;
  isActive?: boolean;
}

// Return Types
export interface ReturnRequest {
  id: string;
  orderId: string;
  orderItemId?: string;
  userId: string;
  reason: string;
  status: ReturnStatus;
  quantity: number;
  refundAmount?: number;
  notes?: string;
  images: string[];
  createdAt: Date;
  updatedAt: Date;
  order?: Order;
  orderItem?: OrderItem;
  user?: User;
  responses: ReturnResponse[];
}

export type ReturnStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'CANCELLED';

export interface ReturnRequestInput {
  orderId: string;
  orderItemId?: string;
  reason: string;
  quantity: number;
  refundAmount?: number;
  notes?: string;
  images?: string[];
}

export interface ReturnResponse {
  id: string;
  returnId: string;
  userId: string;
  response: string;
  status: ReturnStatus;
  notes?: string;
  createdAt: Date;
  returnRequest?: ReturnRequest;
  user?: User;
}

export interface ReturnResponseInput {
  returnId: string;
  response: string;
  status: ReturnStatus;
  notes?: string;
}

// Warranty Types
export interface WarrantyClaim {
  id: string;
  orderId: string;
  orderItemId?: string;
  userId: string;
  productId: string;
  issue: string;
  status: WarrantyStatus;
  notes?: string;
  images: string[];
  createdAt: Date;
  updatedAt: Date;
  order?: Order;
  orderItem?: OrderItem;
  user?: User;
  product?: Product;
  responses: WarrantyResponse[];
}

export type WarrantyStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'CANCELLED';

export interface WarrantyClaimInput {
  orderId: string;
  orderItemId?: string;
  productId: string;
  issue: string;
  notes?: string;
  images?: string[];
}

export interface WarrantyResponse {
  id: string;
  claimId: string;
  userId: string;
  response: string;
  status: WarrantyStatus;
  notes?: string;
  createdAt: Date;
  claim?: WarrantyClaim;
  user?: User;
}

export interface WarrantyResponseInput {
  claimId: string;
  response: string;
  status: WarrantyStatus;
  notes?: string;
}

// API Response Types
export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
  meta?: {
    total?: number;
    page?: number;
    pageSize?: number;
    totalPages?: number;
    hasNextPage?: boolean;
    hasPrevPage?: boolean;
  };
}

export interface PaginatedResponse<T> {
  success: boolean;
  data: T[];
  pagination: {
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

// Filter and Sort Types
export interface FilterParams {
  search?: string;
  category?: string;
  brand?: string;
  model?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  isFeatured?: boolean;
  isNew?: boolean;
  isBestseller?: boolean;
  rating?: number;
}

export interface SortParams {
  field: string;
  order: 'asc' | 'desc';
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
}

// Auth Types
export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  image?: string;
  role: Role;
  phone?: string;
}

export interface SessionUser extends AuthUser {
  expires: string;
}

// Search Types
export interface SearchResult {
  id: string;
  name: string;
  slug: string;
  type: 'product' | 'category' | 'brand';
  image?: string;
  price?: number;
  rating?: number;
}

// Dashboard Types
export interface DashboardStats {
  totalSales: number;
  totalOrders: number;
  pendingOrders: number;
  totalProducts: number;
  totalCustomers: number;
  lowStockProducts: number;
  abandonedCarts: number;
  conversionRate: number;
  averageOrderValue: number;
}

// Analytics Types
export interface SalesAnalytics {
  date: string;
  sales: number;
  orders: number;
  customers: number;
}

export interface ProductAnalytics {
  productId: string;
  productName: string;
  sales: number;
  revenue: number;
  views: number;
  rating: number;
}

// Notification Types
export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  data?: Record<string, any>;
  isRead: boolean;
  createdAt: Date;
}

export type NotificationType =
  | 'ORDER_STATUS'
  | 'PAYMENT_CONFIRMED'
  | 'NEW_PRODUCT'
  | 'PROMOTION'
  | 'STOCK_ALERT'
  | 'RETURN_REQUEST'
  | 'WARRANTY_CLAIM';

export interface NotificationInput {
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  data?: Record<string, any>;
}