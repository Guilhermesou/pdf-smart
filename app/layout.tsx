import type { Metadata } from 'next';
import './fonts';
import './globals.css';

export const metadata: Metadata = {
  title: 'PDF Smart — Organize seus documentos',
  description:
    'Organize, adicione e remova páginas de PDF. Detecte páginas vazias e carimbos EM BRANCO no seu navegador.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
