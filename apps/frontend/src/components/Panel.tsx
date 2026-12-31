'use client';

import { useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import Header from '@/components/Header';
import Footer from '@/components/Footer';

export const cardStyle: CSSProperties = {
  padding: '18px 20px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 12,
  overflowWrap: 'anywhere',
};

export const fieldStyle: CSSProperties = {
  padding: '8px 12px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8,
  color: 'var(--text)', fontSize: 13,
};

export const buttonStyle: CSSProperties = {
  ...fieldStyle, background: 'transparent', fontWeight: 600, cursor: 'pointer', textDecoration: 'none',
};

export const dangerButtonStyle: CSSProperties = {
  ...buttonStyle, border: '1px solid rgba(239,68,68,0.3)', color: 'var(--danger)',
};

/** Службова сторінка: шапка сайту, шлях, заголовок із кількістю. */
export function PanelPage({ title, count, parent, action, children }: {
  title: string;
  count?: number;
  parent?: { label: string; href: string };
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <Header />
      <main style={{ maxWidth: 1100, minHeight: '100vh', margin: '0 auto', padding: '32px 24px 80px' }}>
        {parent && (
          <Link href={parent.href} style={{ fontSize: 13, color: 'var(--text-muted)', textDecoration: 'none' }}>
            ← {parent.label}
          </Link>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', margin: '4px 0 24px' }}>
          <h1 style={{ fontSize: 24, fontWeight: 800, margin: 0 }}>
            {title}
            {count !== undefined && (
              <span style={{ marginLeft: 10, fontSize: 14, fontWeight: 500, color: 'var(--text-muted)' }}>{count}</span>
            )}
          </h1>
          {action}
        </div>
        {children}
      </main>
      <Footer />
    </>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <div role="alert" style={{
      marginBottom: 16, padding: '10px 14px', background: 'rgba(239,68,68,0.08)',
      border: '1px solid rgba(239,68,68,0.25)', borderRadius: 8, fontSize: 13, color: 'var(--danger)',
    }}>
      {children}
    </div>
  );
}

/** Пошук за текстом і фільтр списком. */
export function ListFilters({ placeholder, search = '', onSearch, filterLabel, filter = '', options, onFilter }: {
  placeholder: string;
  search?: string;
  onSearch: (value: string) => void;
  filterLabel: string;
  filter?: string;
  options: Array<[value: string, label: string]>;
  onFilter: (value: string) => void;
}) {
  const [text, setText] = useState(search);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(text.trim());
      }}
      style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}
    >
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={text}
        maxLength={100}
        onChange={(e) => setText(e.target.value)}
        style={{ ...fieldStyle, flex: '1 1 220px', minWidth: 0 }}
      />
      <select aria-label={filterLabel} value={filter} onChange={(e) => onFilter(e.target.value)} style={fieldStyle}>
        <option value="">{filterLabel}: усі</option>
        {options.map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>
      <button type="submit" style={buttonStyle}>Знайти</button>
    </form>
  );
}

export function Pager({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (page: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Сторінки" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 24, fontSize: 13 }}>
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} style={buttonStyle}>← Назад</button>
      <span style={{ color: 'var(--text-muted)' }}>{page} з {totalPages}</span>
      <button type="button" disabled={page >= totalPages} onClick={() => onPage(page + 1)} style={buttonStyle}>Далі →</button>
    </nav>
  );
}

/** Стан списку до появи рядків: завантаження або «нічого немає». */
export function ListPlaceholder({ loading, empty }: { loading: boolean; empty: string }) {
  return <p style={{ padding: '40px 0', textAlign: 'center', color: 'var(--text-muted)' }}>{loading ? 'Завантаження…' : empty}</p>;
}
