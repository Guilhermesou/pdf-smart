'use client';
import { FileStack } from 'lucide-react';
import { labels } from './labels';
import type { EditorViewModel } from '../view-model/use-editor-view-model';
type Props = {
  model: Pick<
    EditorViewModel,
    'analysisProgress' | 'busy' | 'requestCancel' | 'setAnalysisProgress'
  >;
};
/** Live progress of the blank-page check. */
export function AnalysisProgressPanel({ model }: Props) {
  const { analysisProgress, busy, requestCancel, setAnalysisProgress } = model;
  if (!analysisProgress) return null;
  const share = (analysisProgress.completed / analysisProgress.total) * 100;
  return (
    <section className="banner banner-neutral analysis-live" aria-label="Progresso da análise">
      <div className="live-thumb">
        {analysisProgress.page.thumb ? (
          <img
            src={analysisProgress.page.thumb}
            alt={`Página ${analysisProgress.current} em análise`}
          />
        ) : (
          <FileStack size={24} aria-hidden="true" />
        )}
      </div>
      <div className="banner-text">
        <div className="live-heading">
          <strong>
            {busy
              ? `Procurando páginas em branco · página ${analysisProgress.current} de ${analysisProgress.total}`
              : analysisProgress.completed === analysisProgress.total
                ? 'Análise concluída'
                : 'Análise interrompida'}
          </strong>
          <span>
            {analysisProgress.completed}/{analysisProgress.total} concluídas
            {analysisProgress.elapsedSeconds !== undefined &&
              ` · ${Math.floor(analysisProgress.elapsedSeconds / 60)}min ${analysisProgress.elapsedSeconds % 60}s`}
            {!!analysisProgress.cachedPages &&
              ` · ${analysisProgress.cachedPages} com leitura reaproveitada`}
          </span>
        </div>
        <div
          className="progress"
          role="progressbar"
          aria-label="Páginas concluídas"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(share)}
        >
          <div style={{ width: `${share}%` }} />
        </div>
        <span className="live-stage">
          {analysisProgress.stage}
          {analysisProgress.pageProgress !== undefined &&
          analysisProgress.stage !== 'Concluída'
            ? ` · ${analysisProgress.pageProgress}% nesta etapa`
            : ''}
          {analysisProgress.page.verdict
            ? ` · ${labels[analysisProgress.page.verdict.kind]}`
            : ''}
        </span>
        {analysisProgress.timings && (
          <details className="live-details">
            <summary>
              Leituras OCR:{' '}
              {analysisProgress.ocrDiagnostics?.tesseractCalls
                ? `${analysisProgress.ocrDiagnostics.tesseractCalls}, incluindo tentativas de rotação`
                : 'nenhuma leitura nova'}
            </summary>
            <p>
              Renderização: {(analysisProgress.timings.renderMs / 1000).toFixed(1)}s ·
              Preparação do OCR: {(analysisProgress.timings.setupMs / 1000).toFixed(1)}s ·
              Inspeção visual: {(analysisProgress.timings.visualMs / 1000).toFixed(1)}s ·
              OCR e recortes: {(analysisProgress.timings.ocrMs / 1000).toFixed(1)}s.
            </p>
          </details>
        )}
      </div>
      {busy ? (
        <button className="btn-outline" onClick={requestCancel}>
          Parar após esta página
        </button>
      ) : (
        <button className="link-btn" onClick={() => setAnalysisProgress(null)}>
          Fechar
        </button>
      )}
    </section>
  );
}
