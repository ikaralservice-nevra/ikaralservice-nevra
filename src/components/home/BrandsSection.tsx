'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Skeleton } from '@/components/ui/Loading';

interface Brand {
  id: string;
  name: string;
  slug: string;
  logo: string;
  productCount: number;
}

interface BrandsSectionProps {
  limit?: number;
}

export default function BrandsSection({ limit = 12 }: BrandsSectionProps) {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchBrands = async () => {
      try {
        setLoading(true);
        // TODO: Replace with actual API call
        const mockBrands: Brand[] = [
          { id: '1', name: 'Samsung', slug: 'samsung', logo: '/images/brands/samsung.png', productCount: 45 },
          { id: '2', name: 'Apple', slug: 'apple', logo: '/images/brands/apple.png', productCount: 38 },
          { id: '3', name: 'Xiaomi', slug: 'xiaomi', logo: '/images/brands/xiaomi.png', productCount: 27 },
          { id: '4', name: 'Oppo', slug: 'oppo', logo: '/images/brands/oppo.png', productCount: 22 },
          { id: '5', name: 'Vivo', slug: 'vivo', logo: '/images/brands/vivo.png', productCount: 19 },
          { id: '6', name: 'Realme', slug: 'realme', logo: '/images/brands/realme.png', productCount: 15 },
          { id: '7', name: 'Asus', slug: 'asus', logo: '/images/brands/asus.png', productCount: 12 },
          { id: '8', name: 'Huawei', slug: 'huawei', logo: '/images/brands/huawei.png', productCount: 9 },
          { id: '9', name: 'Google', slug: 'google', logo: '/images/brands/google.png', productCount: 7 },
          { id: '10', name: 'OnePlus', slug: 'oneplus', logo: '/images/brands/oneplus.png', productCount: 5 },
          { id: '11', name: 'Sony', slug: 'sony', logo: '/images/brands/sony.png', productCount: 8 },
          { id: '12', name: 'Nokia', slug: 'nokia', logo: '/images/brands/nokia.png', productCount: 6 },
        ];

        setBrands(mockBrands.slice(0, limit));
        setError(null);
      } catch (err) {
        setError('Gagal memuat merek');
        console.error('Error fetching brands:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchBrands();
  }, [limit]);

  if (loading) {
    return (
      <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24 bg-gray-50">
        <div className="max-w-7xl mx-auto">
          <div className="mb-8">
            <Skeleton className="w-48 h-8 mx-auto mb-2" variant="rectangular" />
            <Skeleton className="w-64 h-4 mx-auto" variant="rectangular" />
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12 gap-4">
            {[...Array(limit)].map((_, i) => (
              <div key={i} className="bg-white rounded-lg p-4 text-center">
                <Skeleton className="w-16 h-16 mx-auto mb-2 rounded-full" />
                <Skeleton className="w-3/4 h-3 mx-auto" />
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24 bg-gray-50">
        <div className="max-w-7xl mx-auto text-center">
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-600">{error}</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24 bg-gray-50">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8">
          <h2 className="text-2xl md:text-3xl font-bold text-gray-900 text-center">
            Merek Tersedia
          </h2>
          <p className="text-gray-600 mt-2 text-center">
            Kami menyediakan komponen untuk berbagai merek terkemuka
          </p>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12 gap-4">
          {brands.map((brand) => (
            <Link
              key={brand.id}
              href={`/products?brand=${brand.slug}`}
              className="group bg-white rounded-lg p-4 text-center hover:shadow-lg transition-all duration-300"
            >
              <div className="relative aspect-square w-full mb-3">
                <Image
                  src={brand.logo || '/images/placeholder.jpg'}
                  alt={brand.name}
                  fill
                  className="object-contain group-hover:scale-110 transition-transform duration-300"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/images/placeholder.jpg';
                  }}
                />
              </div>
              <h3 className="font-medium text-gray-900 group-hover:text-primary transition-colors truncate">
                {brand.name}
              </h3>
              <p className="text-xs text-gray-500 mt-1">
                {brand.productCount} produk
              </p>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}