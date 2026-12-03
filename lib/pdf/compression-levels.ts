/** Rasterizing presets for compression: rendered width in px and JPEG quality. */
export type CompressionLevel = 'light' | 'balanced' | 'strong';

export type CompressionSettings = {
  width: number;
  quality: number;
  label: string;
  description: string;
};

export const COMPRESSION_LEVELS: Record<CompressionLevel, CompressionSettings> = {
  light: {
    width: 1700,
    quality: 0.82,
    label: 'Leve',
    description: 'Melhor qualidade, redução menor. Bom para textos pequenos.',
  },
  balanced: {
    width: 1200,
    quality: 0.65,
    label: 'Equilibrada',
    description: 'Boa leitura com redução considerável. Indicada na maioria dos casos.',
  },
  strong: {
    width: 850,
    quality: 0.45,
    label: 'Máxima',
    description: 'Arquivo bem menor, com perda visível. Para envio por e-mail ou sistemas com limite.',
  },
};

export const COMPRESSION_ORDER: CompressionLevel[] = ['light', 'balanced', 'strong'];
