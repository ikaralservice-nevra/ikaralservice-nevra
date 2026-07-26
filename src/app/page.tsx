import { Suspense } from 'react';
import {
  HeroSection,
  FeaturedProducts,
  NewArrivals,
  BestSellers,
  CategoriesSection,
  BrandsSection,
  BannersSection,
  FlashSales,
  Newsletter,
} from '@/components/home';
import { Spinner } from '@/components/ui';

export default function HomePage() {
  return (
    <main className="min-h-screen">
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Spinner size="lg" /></div>}>
        <HeroSection />
      </Suspense>

      <Suspense fallback={<div className="py-12"><Spinner size="lg" /></div>}>
        <BannersSection limit={3} />
      </Suspense>

      <Suspense fallback={<div className="py-12"><Spinner size="lg" /></div>}>
        <CategoriesSection limit={8} />
      </Suspense>

      <Suspense fallback={<div className="py-12"><Spinner size="lg" /></div>}>
        <FeaturedProducts limit={8} />
      </Suspense>

      <Suspense fallback={<div className="py-12"><Spinner size="lg" /></div>}>
        <NewArrivals limit={8} />
      </Suspense>

      <Suspense fallback={<div className="py-12"><Spinner size="lg" /></div>}>
        <BestSellers limit={8} />
      </Suspense>

      <Suspense fallback={<div className="py-12"><Spinner size="lg" /></div>}>
        <BrandsSection limit={12} />
      </Suspense>

      <Suspense fallback={<div className="py-12"><Spinner size="lg" /></div>}>
        <FlashSales limit={6} />
      </Suspense>

      <Suspense fallback={<div className="py-12"><Spinner size="lg" /></div>}>
        <Newsletter />
      </Suspense>
    </main>
  );
}
