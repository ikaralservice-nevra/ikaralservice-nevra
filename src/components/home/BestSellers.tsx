'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Loading';
import { formatCurrency } from '@/lib/utils';

interface Product {
  id: string;
  name: string;
  slug: string;
  price: number;
  images: { url: string; altText?: string }[];
  soldCount: number;
  rating: number;
  stock: number;
}

interface BestSellersProps {
  limit?: number;
}

export default function BestSellers({ limit = 8 }: BestSellersProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchBestSellers = async () => {
      try {
        setLoading(true);
        // TODO: Replace with actual API call
        const mockProducts: Product[] = [
          {
            id: '1',
            name: 'LCD Samsung A54 Original',
            slug: 'lcd-samsung-a54-original',
            price: 2800000,
            images: [
              { url: '/images/products/bestseller-1.jpg', altText: 'LCD Samsung A54' },
            ],
            soldCount: 456,
            rating: 4.9,
            stock: 42,
          },
          {
            id: '2',
            name: 'Baterai iPhone 13 Pro Max',
            slug: 'baterai-iphone-13-pro-max',
            price: 950000,
            images: [
              { url: '/images/products/bestseller-2.jpg', altText: 'Baterai iPhone 13' },
            ],
            soldCount: 389,
            rating: 4.8,
            stock: 12,
          },
          {
            id: '3',
            name: 'Charging Port Type C Universal',
            slug: 'charging-port-type-c-universal',
            price: 650000,
            images: [
              { url: '/images/products/bestseller-3.jpg', altText: 'Charging Port Type C' },
            ],
            soldCount: 278,
            rating: 4.7,
            stock: 8,
          },
          {
            id: '4',
            name: 'Kamera Depan 32MP',
            slug: 'kamera-depan-32mp',
            price: 1800000,
            images: [
              { url: '/images/products/bestseller-4.jpg', altText: 'Kamera Depan 32MP' },
            ],
            soldCount: 215,
            rating: 4.6,
            stock: 18,
          },
        ];

        // Sort by sold count (descending)
        const sortedProducts = [...mockProducts].sort((a, b) => b.soldCount - a.soldCount);
        setProducts(sortedProducts.slice(0, limit));
        setError(null);
      } catch (err) {
        setError('Gagal memuat produk terlaris');
        console.error('Error fetching best sellers:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchBestSellers();
  }, [limit]);

  const renderProductCard = (product: Product, index: number) => (
    <div
      key={product.id}
      className="group relative bg-white rounded-xl shadow-sm hover:shadow-lg transition-all duration-300 overflow-hidden"
    >
      <div className="relative aspect-square bg-gray-100">
        <Link href={`/products/${product.slug}`} className="block">
          <Image
            src={product.images[0]?.url || '/images/placeholder.jpg'}
            alt={product.images[0]?.altText || product.name}
            fill
            className="object-cover group-hover:scale-105 transition-transform duration-300"
            onError={(e) => {
              (e.target as HTMLImageElement).src = '/images/placeholder.jpg';
            }}
          />
        </Link>

        <div className="absolute top-3 right-3 z-10">
          <span className="px-2 py-1 bg-amber-500 text-white text-xs font-semibold rounded-full">
            #{index + 1} Terlaris
          </span>
        </div>
      </div>

      <div className="p-4">
        <Link href={`/products/${product.slug}`} className="block mb-2">
          <h3 className="text-lg font-semibold text-gray-900 line-clamp-2 group-hover:text-primary transition-colors">
            {product.name}
          </h3>
        </Link>

        <div className="flex items-center gap-2 mb-3">
          <span className="text-lg font-bold text-primary">
            {formatCurrency(product.price)}
          </span>
        </div>

        <div className="flex items-center justify-between text-sm text-gray-500 mb-3">
          <span>Terjual {product.soldCount}+</span>
          <div className="flex items-center gap-1">
            <svg className="w-4 h-4 text-amber-400" fill="currentColor" viewBox="0 0 20 20">
              <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
            </svg>
            <span>{product.rating}</span>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          fullWidth
          className="border-primary text-primary hover:bg-primary/10"
          onClick={() => console.log('Add to cart:', product.id)}
        >
          + Keranjang
        </Button>
      </div>
    </div>
  );

  if (loading) {
    return (
      <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-between mb-8">
            <Skeleton className="w-48 h-8" variant="rectangular" />
            <Skeleton className="w-24 h-10" variant="rectangular" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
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
      <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24">
        <div className="max-w-7xl mx-auto text-center">
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-600">{error}</p>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => window.location.reload()}
            >
              Coba Lagi
            </Button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24 bg-gray-50">
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl md:text-3xl font-bold text-gray-900">
              Produk Terlaris
            </h2>
            <p className="text-gray-600 mt-1">
              Produk yang paling banyak dibeli oleh pelanggan
            </p>
          </div>
          <Link href="/products?sort=bestseller">
            <Button variant="outline" className="border-primary text-primary">
              Lihat Semua
            </Button>
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
          {products.map(renderProductCard)}
        </div>
      </div>
    </section>
  );
}