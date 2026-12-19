'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function NavLinks({ items, mobile = false }: { items: { href: string; label: string; icon: string }[]; mobile?: boolean }) {
  const path = usePathname();
  const isOn = (href: string) => (href === '/dashboard' ? path === href : path.startsWith(href));
  if (mobile)
    return (
      <ul className="grid grid-cols-5">
        {items.map((i) => (
          <li key={i.href}>
            <Link href={i.href} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${isOn(i.href) ? 'text-copper' : 'text-ink-500'}`}>
              <span className="text-lg leading-none">{i.icon}</span>{i.label}
            </Link>
          </li>
        ))}
      </ul>
    );
  return (
    <ul className="space-y-1">
      {items.map((i) => (
        <li key={i.href}>
          <Link href={i.href} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 transition ${isOn(i.href) ? 'bg-bone text-ink' : 'text-bone/70 hover:bg-ink-800'}`}>
            <span className="w-5 text-center">{i.icon}</span>{i.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
