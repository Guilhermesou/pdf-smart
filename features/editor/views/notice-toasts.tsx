'use client';
import { useEffect } from 'react';
import { Toaster, toast } from '@/components/ui/toast';
import type { Notice } from '../view-model/notice';

/** Errors stay until dismissed; other notices close by themselves. */
export function NoticeToasts({ notice }: { notice: Notice | null }) {
  useEffect(() => {
    if (!notice) return;
    toast.add({
      title: notice.tone === 'error' ? 'Algo deu errado' : undefined,
      description: notice.text,
      type: notice.tone,
      timeout: notice.tone === 'error' ? 0 : notice.tone === 'success' ? 6000 : 4000,
      priority: notice.tone === 'error' ? 'high' : 'low',
    });
  }, [notice]);
  return <Toaster limit={4} />;
}
