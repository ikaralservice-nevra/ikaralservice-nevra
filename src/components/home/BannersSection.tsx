'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Loading';
import { formatCurrency } from '@/lib/utils';

interface Banner {
  id: string;
  title: string;
  subtitle?: string;
  image: string;
  link: string;
  type: 'PROMO' | 'NEW_PRODUCT' | 'FLASH_SALE' | 'GENERAL';
  discount?: number;
  productId?: string;
}

interface BannersSectionProps {
  limit?: number;
}

export default function BannersSection({ limit = 3 }: BannersSectionProps) {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchBanners = async () => {
      try {
        setLoading(true);
        // TODO: Replace with actual API call
        const mockBanners: Banner[] = [
          {
            id: '1',
            title: 'Diskon Spesial',
            subtitle: 'Hingga 70%',
            image: '/images/banners/promo-1.jpg',
            link: '/promo',
            type: 'PROMO',
            discount: 70,
          },
          {
            id: '2',
            title: 'Produk Baru',
            subtitle: 'Tersedia Sekarang',
            image: '/images/banners/new-product.jpg',
            link: '/products?sort=newest',
            type: 'NEW_PRODUCT',
          },
          {
            id: '3',
            title: 'Flash Sale',
            subtitle: 'Berakhir Dalam 24 Jam',
            image: '/images/banners/flash-sale.jpg',
            link: '/flash-sale',
            type: 'FLASH_SALE',
          },
        ];

        setBanners(mockBanners.slice(0, limit));
        setError(null);
      } catch (err) {
        setError('Gagal memuat banner');
        console.error('Error fetching banners:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchBanners();
  }, [limit]);

  if (loading) {
    return (
      <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[...Array(limit)].map((_, i) => (
              <div key={i} className="bg-white rounded-xl overflow-hidden">
                <Skeleton className="aspect-[16/9]" variant="rectangular" />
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
    <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24">
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {banners.map((banner) => (
            <div
              key={banner.id}
              className="relative bg-white rounded-xl overflow-hidden shadow-sm hover:shadow-lg transition-all duration-300 group cursor-pointer"
              onClick={() => window.location.href = banner.link}
            >
              <div className="relative aspect-[16/9] bg-gray-100">
                <Image
                  src={banner.image || '/images/placeholder.jpg'}
                  alt={banner.title}
                  fill
                  className="object-cover group-hover:scale-105 transition-transform duration-300"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/images/placeholder.jpg';
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/30 to-transparent" />
              </div>

              <div className="absolute inset-0 flex items-center justify-center p-6">
                <div className="text-center text-white">
                  <h3 className="text-xl md:text-2xl font-bold mb-2">
                    {banner.title}
                  </h3>
                  {banner.subtitle && (
                    <p className="text-lg mb-4">{banner.subtitle}</p>
                  )}
                  {banner.discount && (
                    <div className="mb-4">
                      <span className="text-3xl font-bold text-amber-400">
                        {banner.discount}% OFF
                      </span>
                    </div>
                  )}
                  <Button
                    variant="primary"
                    size="sm"
                    className="bg-primary hover:bg-primary/90 text-white"
                  >
                    Lihat Detail
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}