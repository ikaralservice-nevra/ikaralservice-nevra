'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Button } from '@/components/ui/Button';
import { Spinner, Skeleton } from '@/components/ui/Loading';
import { formatCurrency, calculateDiscount } from '@/lib/utils';

interface Product {
  id: string;
  name: string;
  slug: string;
  price: number;
  compareAtPrice?: number;
  images: { url: string; altText?: string }[];
  rating: number;
  reviewCount: number;
  isFeatured: boolean;
  isNew: boolean;
  stock: number;
}

interface FeaturedProductsProps {
  limit?: number;
}

export default function FeaturedProducts({ limit = 8 }: FeaturedProductsProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Simulate API call
    const fetchFeaturedProducts = async () => {
      try {
        setLoading(true);
        // TODO: Replace with actual API call
        const mockProducts: Product[] = [
          {
            id: '1',
            name: 'LCD OLED Samsung Galaxy S23 Ultra',
            slug: 'lcd-oled-samsung-galaxy-s23-ultra',
            price: 3500000,
            compareAtPrice: 4500000,
            images: [
              { url: '/images/products/lcd-1.jpg', altText: 'LCD OLED Samsung' },
            ],
            rating: 4.8,
            reviewCount: 125,
            isFeatured: true,
            isNew: true,
            stock: 15,
          },
          {
            id: '2',
            name: 'Baterai iPhone 14 Pro Max Original',
            slug: 'baterai-iphone-14-pro-max-original',
            price: 1200000,
            compareAtPrice: 1500000,
            images: [
              { url: '/images/products/battery-1.jpg', altText: 'Baterai iPhone' },
            ],
            rating: 4.9,
            reviewCount: 89,
            isFeatured: true,
            isNew: false,
            stock: 23,
          },
          {
            id: '3',
            name: 'Charging Port USB-C Type C',
            slug: 'charging-port-usb-c-type-c',
            price: 850000,
            images: [
              { url: '/images/products/charging-port-1.jpg', altText: 'Charging Port' },
            ],
            rating: 4.7,
            reviewCount: 67,
            isFeatured: true,
            isNew: true,
            stock: 8,
          },
          {
            id: '4',
            name: 'Kamera Belakang 50MP',
            slug: 'kamera-belakang-50mp',
            price: 2800000,
            compareAtPrice: 3500000,
            images: [
              { url: '/images/products/camera-1.jpg', altText: 'Kamera 50MP' },
            ],
            rating: 4.6,
            reviewCount: 45,
            isFeatured: true,
            isNew: false,
            stock: 12,
          },
        ];

        setProducts(mockProducts.slice(0, limit));
        setError(null);
      } catch (err) {
        setError('Gagal memuat produk unggulan');
        console.error('Error fetching featured products:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchFeaturedProducts();
  }, [limit]);

  const renderProductCard = (product: Product) => {
    const discount = product.compareAtPrice
      ? calculateDiscount(product.compareAtPrice, product.price)
      : 0;

    return (
      <div
        key={product.id}
        className="group relative bg-white rounded-xl shadow-sm hover:shadow-lg transition-all duration-300 overflow-hidden"
      >
        {/* Product Image */}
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

          {/* Badges */}
          <div className="absolute top-3 left-3 flex flex-col gap-2 z-10">
            {product.isNew && (
              <span className="px-2 py-1 bg-green-500 text-white text-xs font-semibold rounded-full">
                Baru
              </span>
            )}
            {discount > 0 && (
              <span className="px-2 py-1 bg-red-500 text-white text-xs font-semibold rounded-full">
                -{discount}%
              </span>
            )}
          </div>

          {/* Stock Status */}
          <div className="absolute top-3 right-3 z-10">
            {product.stock <= 0 ? (
              <span className="px-2 py-1 bg-red-100 text-red-600 text-xs font-medium rounded-full">
                Habis
              </span>
            ) : product.stock <= 5 ? (
              <span className="px-2 py-1 bg-amber-100 text-amber-600 text-xs font-medium rounded-full">
                Tersisa {product.stock}
              </span>
            ) : null}
          </div>
        </div>

        {/* Product Info */}
        <div className="p-4">
          <Link
            href={`/products/${product.slug}`}
            className="block mb-2"
          >
            <h3 className="text-lg font-semibold text-gray-900 line-clamp-2 group-hover:text-primary transition-colors">
              {product.name}
            </h3>
          </Link>

          <div className="flex items-center gap-2 mb-2">
            <div className="flex text-amber-400">
              {[...Array(5)].map((_, i) => (
                <svg
                  key={i}
                  className={`w-4 h-4 ${i < Math.floor(product.rating) ? 'text-amber-400' : 'text-gray-300'}`}
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                </svg>
              ))}
            </div>
            <span className="text-sm text-gray-500">({product.reviewCount})</span>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold text-primary">
                {formatCurrency(product.price)}
              </span>
              {product.compareAtPrice && (
                <span className="text-sm text-gray-500 line-through">
                  {formatCurrency(product.compareAtPrice)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Add to Cart Button */}
        <div className="px-4 pb-4">
          <Button
            variant="outline"
            size="sm"
            fullWidth
            className="border-primary text-primary hover:bg-primary/10"
            onClick={() => {
              // TODO: Add to cart functionality
              console.log('Add to cart:', product.id);
            }}
          >
            + Keranjang
          </Button>
        </div>
      </div>
    );
  };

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
              Produk Unggulan
            </h2>
            <p className="text-gray-600 mt-1">
              Produk terbaik kami dengan kualitas terjamin
            </p>
          </div>
          <Link href="/products?filter=featured">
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