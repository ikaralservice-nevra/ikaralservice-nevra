'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Skeleton } from '@/components/ui/Loading';

interface Category {
  id: string;
  name: string;
  slug: string;
  image: string;
  productCount: number;
  icon?: string;
}

interface CategoriesSectionProps {
  limit?: number;
}

export default function CategoriesSection({ limit = 8 }: CategoriesSectionProps) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        setLoading(true);
        // TODO: Replace with actual API call
        const mockCategories: Category[] = [
          {
            id: '1',
            name: 'LCD & Layar',
            slug: 'lcd-layar',
            image: '/images/categories/lcd.jpg',
            productCount: 125,
            icon: '📺',
          },
          {
            id: '2',
            name: 'Baterai',
            slug: 'baterai',
            image: '/images/categories/battery.jpg',
            productCount: 89,
            icon: '🔋',
          },
          {
            id: '3',
            name: 'Charging Port',
            slug: 'charging-port',
            image: '/images/categories/charging.jpg',
            productCount: 67,
            icon: '⚡',
          },
          {
            id: '4',
            name: 'Kamera',
            slug: 'kamera',
            image: '/images/categories/camera.jpg',
            productCount: 45,
            icon: '📷',
          },
          {
            id: '5',
            name: 'Speaker',
            slug: 'speaker',
            image: '/images/categories/speaker.jpg',
            productCount: 32,
            icon: '🔊',
          },
          {
            id: '6',
            name: 'Power Bank',
            slug: 'power-bank',
            image: '/images/categories/powerbank.jpg',
            productCount: 28,
            icon: '🔋',
          },
          {
            id: '7',
            name: 'Aksesoris',
            slug: 'aksesoris',
            image: '/images/categories/accessories.jpg',
            productCount: 156,
            icon: '🎧',
          },
          {
            id: '8',
            name: 'Lainnya',
            slug: 'lainnya',
            image: '/images/categories/others.jpg',
            productCount: 78,
            icon: '📦',
          },
        ];

        setCategories(mockCategories.slice(0, limit));
        setError(null);
      } catch (err) {
        setError('Gagal memuat kategori');
        console.error('Error fetching categories:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchCategories();
  }, [limit]);

  const renderCategoryCard = (category: Category) => (
    <Link
      key={category.id}
      href={`/products?category=${category.slug}`}
      className="group relative bg-white rounded-xl shadow-sm hover:shadow-lg transition-all duration-300 overflow-hidden"
    >
      <div className="relative aspect-[4/3] bg-gradient-to-br from-gray-100 to-gray-200">
        <Image
          src={category.image || '/images/placeholder.jpg'}
          alt={category.name}
          fill
          className="object-cover group-hover:scale-105 transition-transform duration-300"
          onError={(e) => {
            (e.target as HTMLImageElement).src = '/images/placeholder.jpg';
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
      </div>

      <div className="relative p-4 text-center">
        <div className="flex items-center justify-center gap-2 mb-2">
          <span className="text-2xl">{category.icon}</span>
          <h3 className="text-lg font-semibold text-gray-900 group-hover:text-primary transition-colors">
            {category.name}
          </h3>
        </div>
        <p className="text-sm text-gray-500">
          {category.productCount} produk
        </p>
      </div>
    </Link>
  );

  if (loading) {
    return (
      <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-between mb-8">
            <Skeleton className="w-48 h-8" variant="rectangular" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-8 gap-4">
            {[...Array(limit)].map((_, i) => (
              <div key={i} className="bg-white rounded-xl overflow-hidden">
                <Skeleton className="aspect-[4/3]" variant="rectangular" />
                <div className="p-4">
                  <Skeleton className="w-3/4 h-4 mx-auto mb-2" />
                  <Skeleton className="w-1/2 h-3 mx-auto" />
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
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24 bg-white">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8">
          <h2 className="text-2xl md:text-3xl font-bold text-gray-900 text-center">
            Telusuri Berdasarkan Kategori
          </h2>
          <p className="text-gray-600 mt-2 text-center">
            Temukan komponen yang Anda butuhkan dengan mudah
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-8 gap-4">
          {categories.map(renderCategoryCard)}
        </div>
      </div>
    </section>
  );
}