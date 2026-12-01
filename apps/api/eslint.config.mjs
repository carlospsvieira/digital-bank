import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist/**', 'drizzle/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // Money must never go through floating point.
      'no-restricted-globals': [
        'error',
        { name: 'parseFloat', message: 'Use bigint minor units for money.' },
      ],
    },
  },
)
