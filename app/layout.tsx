import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'MeusMacros', description: 'Seu diário alimentar e de macronutrientes' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
