'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Loading';
import { formatCurrency, formatRelativeDate } from '@/lib/utils';

interface Product {
  id: string;
  name: string;
  slug: string;
  price: number;
  images: { url: string; altText?: string }[];
  createdAt: string;
  stock: number;
}

interface NewArrivalsProps {
  limit?: number;
}

export default function NewArrivals({ limit = 8 }: NewArrivalsProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchNewArrivals = async () => {
      try {
        setLoading(true);
        // TODO: Replace with actual API call
        const mockProducts: Product[] = [
          {
            id: '1',
            name: 'LCD AMOLED Latest Model',
            slug: 'lcd-amoled-latest-model',
            price: 4200000,
            images: [
              { url: '/images/products/new-1.jpg', altText: 'LCD AMOLED' },
            ],
            createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
            stock: 25,
          },
          {
            id: '2',
            name: 'Baterai Fast Charging 4000mAh',
            slug: 'baterai-fast-charging-4000mah',
            price: 1800000,
            images: [
              { url: '/images/products/new-2.jpg', altText: 'Baterai Fast Charging' },
            ],
            createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
            stock: 18,
          },
          {
            id: '3',
            name: 'Speaker Bluetooth Waterproof',
            slug: 'speaker-bluetooth-waterproof',
            price: 950000,
            images: [
              { url: '/images/products/new-3.jpg', altText: 'Speaker Bluetooth' },
            ],
            createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
            stock: 32,
          },
          {
            id: '4',
            name: 'Power Bank 20000mAh',
            slug: 'power-bank-20000mah',
            price: 1200000,
            images: [
              { url: '/images/products/new-4.jpg', altText: 'Power Bank' },
            ],
            createdAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString(),
            stock: 15,
          },
        ];

        setProducts(mockProducts.slice(0, limit));
        setError(null);
      } catch (err) {
        setError('Gagal memuat produk terbaru');
        console.error('Error fetching new arrivals:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchNewArrivals();
  }, [limit]);

  const renderProductCard = (product: Product) => (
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

        <div className="absolute top-3 left-3 z-10">
          <span className="px-2 py-1 bg-green-500 text-white text-xs font-semibold rounded-full">
            Baru
          </span>
        </div>
      </div>

      <div className="p-4">
        <Link href={`/products/${product.slug}`} className="block mb-2">
          <h3 className="text-lg font-semibold text-gray-900 line-clamp-2 group-hover:text-primary transition-colors">
            {product.name}
          </h3>
        </Link>

        <div className="flex items-center justify-between mb-3">
          <span className="text-lg font-bold text-primary">
            {formatCurrency(product.price)}
          </span>
          <span className="text-xs text-gray-500">
            {formatRelativeDate(product.createdAt)}
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className={`text-xs font-medium ${product.stock > 0 ? 'text-green-600' : 'text-red-600'}`}>
            {product.stock > 0 ? `${product.stock} tersedia` : 'Habis'}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="border-primary text-primary hover:bg-primary/10"
            onClick={() => console.log('Add to cart:', product.id)}
          >
            + Keranjang
          </Button>
        </div>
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
    <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24">
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl md:text-3xl font-bold text-gray-900">
              Produk Terbaru
            </h2>
            <p className="text-gray-600 mt-1">
              Produk terbaru yang baru saja tersedia
            </p>
          </div>
          <Link href="/products?sort=newest">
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