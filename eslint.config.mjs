import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  { ignores: ['node_modules/**', '.next/**', '.turbo/**', 'public/**', 'next-env.d.ts'] },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      // Supabase relational selects are typed loosely; explicit any is used deliberately at those edges.
      '@typescript-eslint/no-explicit-any': 'off',
      // Shop logos are user-supplied external URLs printed on cards; next/image optimisation isn't wanted there.
      '@next/next/no-img-element': 'off',
    },
  },
];

export default config;
