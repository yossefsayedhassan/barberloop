'use client';
import { useRouter } from 'next/navigation';
import type { Locale } from '@/lib/i18n';

export function LangSwitch({ locale, label, className = '' }: { locale: Locale; label: string; className?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className={`btn-ghost h-9 px-3 text-sm ${className}`}
      onClick={() => {
        document.cookie = `bl_locale=${locale === 'ar' ? 'en' : 'ar'}; path=/; max-age=31536000; samesite=lax`;
        router.refresh();
      }}
    >
      {label}
    </button>
  );
}
