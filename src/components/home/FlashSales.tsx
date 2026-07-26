'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Loading';
import { formatCurrency, calculateDiscount, formatDate } from '@/lib/utils';

interface FlashSaleProduct {
  id: string;
  productId: string;
  productName: string;
  slug: string;
  salePrice: number;
  originalPrice: number;
  images: { url: string; altText?: string }[];
  stock: number;
  soldCount: number;
  endDate: string;
}

interface FlashSalesProps {
  limit?: number;
}

export default function FlashSales({ limit = 6 }: FlashSalesProps) {
  const [products, setProducts] = useState<FlashSaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState<Record<string, string>>({});

  useEffect(() => {
    const fetchFlashSales = async () => {
      try {
        setLoading(true);
        // TODO: Replace with actual API call
        const mockProducts: FlashSaleProduct[] = [
          {
            id: '1',
            productId: '1',
            productName: 'LCD AMOLED Samsung S24 Ultra',
            slug: 'lcd-amoled-samsung-s24-ultra',
            salePrice: 3800000,
            originalPrice: 5200000,
            images: [{ url: '/images/products/flash-1.jpg', altText: 'LCD AMOLED' }],
            stock: 5,
            soldCount: 12,
            endDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          },
          {
            id: '2',
            productId: '2',
            productName: 'Baterai iPhone 15 Pro Max',
            slug: 'baterai-iphone-15-pro-max',
            salePrice: 1500000,
            originalPrice: 2200000,
            images: [{ url: '/images/products/flash-2.jpg', altText: 'Baterai iPhone' }],
            stock: 8,
            soldCount: 8,
            endDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          },
          {
            id: '3',
            productId: '3',
            productName: 'Charging Port USB-C 2.0',
            slug: 'charging-port-usb-c-2-0',
            salePrice: 450000,
            originalPrice: 850000,
            images: [{ url: '/images/products/flash-3.jpg', altText: 'Charging Port' }],
            stock: 15,
            soldCount: 23,
            endDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          },
          {
            id: '4',
            productId: '4',
            productName: 'Kamera 108MP Professional',
            slug: 'kamera-108mp-professional',
            salePrice: 2500000,
            originalPrice: 3800000,
            images: [{ url: '/images/products/flash-4.jpg', altText: 'Kamera 108MP' }],
            stock: 3,
            soldCount: 17,
            endDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          },
          {
            id: '5',
            productId: '5',
            productName: 'Speaker Bluetooth 5.3',
            slug: 'speaker-bluetooth-5-3',
            salePrice: 750000,
            originalPrice: 1200000,
            images: [{ url: '/images/products/flash-5.jpg', altText: 'Speaker Bluetooth' }],
            stock: 12,
            soldCount: 19,
            endDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          },
          {
            id: '6',
            productId: '6',
            productName: 'Power Bank 30000mAh',
            slug: 'power-bank-30000mah',
            salePrice: 1200000,
            originalPrice: 1800000,
            images: [{ url: '/images/products/flash-6.jpg', altText: 'Power Bank' }],
            stock: 7,
            soldCount: 14,
            endDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          },
        ];

        setProducts(mockProducts.slice(0, limit));
        setError(null);
      } catch (err) {
        setError('Gagal memuat flash sale');
        console.error('Error fetching flash sales:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchFlashSales();
  }, [limit]);

  useEffect(() => {
    if (products.length === 0) return;

    const timers: NodeJS.Timeout[] = [];

    products.forEach((product) => {
      const endDate = new Date(product.endDate).getTime();

      const timer = setInterval(() => {
        const now = new Date().getTime();
        const diff = endDate - now;

        if (diff <= 0) {
          setTimeLeft((prev) => ({ ...prev, [product.id]: 'Berakhir' }));
          return;
        }

        const days = Math.floor(diff / (1000 * 60 * 60 * 24));
        const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((diff % (1000 * 60)) / 1000);

        setTimeLeft((prev) => ({
          ...prev,
          [product.id]: days > 0
            ? `${days}h ${hours}m`
            : hours > 0
              ? `${hours}h ${minutes}m`
              : `${minutes}m ${seconds}s`,
        }));
      }, 1000);

      timers.push(timer);
    });

    return () => timers.forEach(clearInterval);
  }, [products]);

  const renderProductCard = (product: FlashSaleProduct) => {
    const discount = calculateDiscount(product.originalPrice, product.salePrice);
    const progress = (product.soldCount / (product.soldCount + product.stock)) * 100;

    return (
      <div
        key={product.id}
        className="group relative bg-white rounded-xl shadow-sm hover:shadow-lg transition-all duration-300 overflow-hidden"
      >
        <div className="relative aspect-square bg-gray-100">
          <Link href={`/products/${product.slug}`} className="block">
            <Image
              src={product.images[0]?.url || '/images/placeholder.jpg'}
              alt={product.images[0]?.altText || product.productName}
              fill
              className="object-cover group-hover:scale-105 transition-transform duration-300"
              onError={(e) => {
                (e.target as HTMLImageElement).src = '/images/placeholder.jpg';
              }}
            />
          </Link>

          <div className="absolute top-3 left-3 z-10">
            <span className="px-2 py-1 bg-red-500 text-white text-xs font-semibold rounded-full">
              FLASH SALE
            </span>
          </div>

          <div className="absolute top-3 right-3 z-10">
            <span className="px-2 py-1 bg-amber-500 text-white text-xs font-semibold rounded-full">
              -{discount}%
            </span>
          </div>

          <div className="absolute bottom-3 left-3 right-3 z-10">
            <div className="bg-white/90 backdrop-blur-sm rounded-lg p-2">
              <p className="text-xs text-gray-600 mb-1">Berakhir dalam:</p>
              <p className="font-bold text-primary">{timeLeft[product.id] || 'Loading...'}</p>
            </div>
          </div>
        </div>

        <div className="p-4">
          <Link href={`/products/${product.slug}`} className="block mb-2">
            <h3 className="text-lg font-semibold text-gray-900 line-clamp-2 group-hover:text-primary transition-colors">
              {product.productName}
            </h3>
          </Link>

          <div className="flex items-center gap-2 mb-3">
            <span className="text-lg font-bold text-primary">
              {formatCurrency(product.salePrice)}
            </span>
            <span className="text-sm text-gray-500 line-through">
              {formatCurrency(product.originalPrice)}
            </span>
          </div>

          <div className="mb-3">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-gray-600">Stok: {product.stock}</span>
              <span className="text-gray-600">Terjual: {product.soldCount}</span>
            </div>
            <div className="mt-2">
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-red-500 h-2 rounded-full"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {Math.round(progress)}% terjual
              </p>
            </div>
          </div>

          <Button
            variant="primary"
            size="sm"
            fullWidth
            className="bg-primary hover:bg-primary/90 text-white"
            onClick={() => console.log('Buy now:', product.id)}
          >
            Beli Sekarang
          </Button>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24 bg-white">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-between mb-8">
            <Skeleton className="w-48 h-8" variant="rectangular" />
            <Skeleton className="w-24 h-10" variant="rectangular" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 md:gap-6">
            {[...Array(limit)].map((_, i) => (
              <div key={i} className="bg-white rounded-xl overflow-hidden">
                <Skeleton className="aspect-square" variant="rectangular" />
                <div className="p-4">
                  <Skeleton className="w-3/4 h-4 mb-2" />
                  <Skeleton className="w-1/2 h-4" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24 bg-white">
        <div className="max-w-7xl mx-auto text-center">
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-600">{error}</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24 bg-white">
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl md:text-3xl font-bold text-gray-900">
              Flash Sale
            </h2>
            <p className="text-gray-600 mt-1">
              Penawaran terbatas, buruan sebelum kehabisan!
            </p>
          </div>
          <Link href="/flash-sale">
            <Button variant="outline" className="border-primary text-primary">
              Lihat Semua
            </Button>
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 md:gap-6">
          {products.map(renderProductCard)}
        </div>
      </div>
    </section>
  );
}