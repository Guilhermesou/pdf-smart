import { isTauri, invoke } from '@tauri-apps/api/core';
import type { SaveOutcome } from '@/features/editor/model/editor-services';

/** Browser and native desktop download adapter; callers provide bytes and a filename. */
export async function saveBytes(
  bytes: Uint8Array,
  filename: string,
): Promise<SaveOutcome> {
  if (isTauri()) {
    // WebView anchors don't download, so a native failure must surface instead of
    // silently "succeeding" through the browser fallback below.
    let path: string | null;
    try {
      path = await invoke<string | null>('save_pdf', bytes, {
        headers: {
          'x-filename': encodeURIComponent(filename),
        },
      });
    } catch (error) {
      throw new Error(
        `Não foi possível salvar o PDF: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    return path ? { status: 'saved', path } : { status: 'cancelled' };
  }
  const url = URL.createObjectURL(
    new Blob([bytes as BlobPart], { type: 'application/pdf' }),
  );
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    return { status: 'saved' };
  } finally {
    // Allow WebViews to consume the URL before releasing it, even if clicking fails.
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
