'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { isValidEmail } from '@/lib/utils';

export default function Newsletter() {
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim()) {
      setError('Email harus diisi');
      return;
    }

    if (!isValidEmail(email)) {
      setError('Masukkan email yang valid');
      return;
    }

    try {
      setIsSubmitting(true);
      // TODO: Replace with actual API call
      await new Promise((resolve) => setTimeout(resolve, 1500));
      setIsSuccess(true);
      setEmail('');
    } catch (err) {
      setError('Gagal mendaftar newsletter. Silakan coba lagi.');
      console.error('Error subscribing to newsletter:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSuccess) {
    return (
      <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24 bg-primary/5">
        <div className="max-w-4xl mx-auto text-center">
          <div className="bg-green-50 border border-green-200 rounded-xl p-8">
            <svg
              className="w-12 h-12 text-green-500 mx-auto mb-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M5 13l4 4L19 7"
              />
            </svg>
            <h3 className="text-xl font-bold text-green-800 mb-2">
              Terima Kasih!
            </h3>
            <p className="text-green-700">
              Anda telah berlangganan newsletter kami. Kami akan mengirimkan informasi terbaru seputar
              produk dan promo menarik langsung ke email Anda.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="py-12 px-4 sm:px-8 md:px-16 lg:px-24 bg-primary/5">
      <div className="max-w-4xl mx-auto">
        <div className="bg-white rounded-xl shadow-lg p-8 md:p-12">
          <div className="grid md:grid-cols-2 gap-8 items-center">
            <div>
              <h2 className="text-2xl md:text-3xl font-bold text-gray-900 mb-4">
                Dapatkan Informasi Terbaru
              </h2>
              <p className="text-gray-600">
                Berlangganan newsletter kami untuk mendapatkan informasi terbaru seputar produk
                terbaru, promo menarik, dan tips & trik seputar komponen elektronik.
              </p>
            </div>

            <div>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">
                    Alamat Email
                  </label>
                  <input
                    type="email"
                    id="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError(null);
                    }}
                    placeholder="Masukkan alamat email Anda"
                    className={`w-full px-4 py-3 rounded-lg border ${error ? 'border-red-500' : 'border-gray-300'} focus:ring-2 focus:ring-primary/50 focus:border-primary outline-none transition-all`}
                  />
                  {error && <p className="text-red-500 text-sm mt-1">{error}</p>}
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  isLoading={isSubmitting}
                  className="bg-primary hover:bg-primary/90 text-white font-semibold"
                >
                  {isSubmitting ? 'Mendaftar...' : 'Daftar Sekarang'}
                </Button>

                <p className="text-xs text-gray-500 text-center">
                  Kami tidak akan membagikan email Anda kepada pihak manapun.
                </p>
              </form>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}