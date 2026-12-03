'use client';
import { X } from 'lucide-react';
import { formatPageSelection } from '@/lib/pdf/selection';
import type { EditorViewModel } from '../view-model/use-editor-view-model';
import { AnalysisProgressPanel } from './analysis-progress-panel';

/** "1, 3–4 e 6" */
const joinPages = (numbers: number[]) =>
  formatPageSelection(numbers).replace(/, ([^,]*)$/, ' e $1');

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="icon-btn banner-close" aria-label="Fechar verificação" onClick={onClick}>
      <X size={16} aria-hidden="true" />
    </button>
  );
}

/** Result of the last check, or its progress while it runs. */
export function CheckBanner({ model }: { model: EditorViewModel }) {
  const {
    check,
    operation,
    candidates,
    pendingPages,
    signedPages,
    emptyFields,
    checkProgress,
    pageIndices,
    requestCancel,
    closeCheck,
  } = model;

  if (operation === 'analysis') return <AnalysisProgressPanel model={model} />;

  if (operation === 'check' && checkProgress)
    return (
      <div className="banner banner-neutral" role="status">
        <div className="banner-text">
          <strong>
            Verificando assinaturas · página {checkProgress.pageNumber} de {checkProgress.total}
          </strong>
          <div
            className="progress"
            role="progressbar"
            aria-label="Progresso da verificação"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((checkProgress.index / checkProgress.total) * 100)}
          >
            <div style={{ width: `${(checkProgress.index / checkProgress.total) * 100}%` }} />
          </div>
        </div>
        <button className="btn-outline" onClick={requestCancel}>
          Parar
        </button>
      </div>
    );

  if (check === 'blank') {
    const count = candidates.length;
    if (!count)
      return (
        <div className="banner banner-success" role="status">
          <div className="banner-text">
            <strong>Nenhuma página parece vazia</strong>
            <span>Se esperava encontrar alguma, inclua pequenos detalhes nas configurações.</span>
          </div>
          <button className="link-btn banner-link" onClick={() => model.setSettingsOpen(true)}>
            Ajustar sensibilidade
          </button>
          <CloseButton onClick={closeCheck} />
        </div>
      );
    return (
      <div className="banner banner-warning" role="status">
        <div className="banner-text">
          <strong>
            {count} {count === 1 ? 'página parece vazia ou só tem carimbo' : 'páginas parecem vazias ou só têm carimbo'}
          </strong>
          <span>Nada é excluído sozinho. Confira as miniaturas marcadas e decida.</span>
        </div>
        <button className="banner-btn" onClick={model.selectSuggestions}>
          {count === 1 ? 'Selecionar a página' : `Selecionar as ${count}`}
        </button>
        <button className="link-btn banner-link" onClick={() => model.setSettingsOpen(true)}>
          Ajustar sensibilidade
        </button>
        <CloseButton onClick={closeCheck} />
      </div>
    );
  }

  if (check === 'sig') {
    const numbers = pendingPages.map((p) => (pageIndices.get(p.id) ?? 0) + 1);
    if (!pendingPages.length && !signedPages.length)
      return (
        <div className="banner banner-neutral" role="status">
          <div className="banner-text">
            <strong>Nenhum campo de assinatura encontrado</strong>
            <span>
              A verificação procura linhas com um nome ou cargo embaixo. É visual e não
              valida certificados digitais.
            </span>
          </div>
          <CloseButton onClick={closeCheck} />
        </div>
      );
    if (!pendingPages.length)
      return (
        <div className="banner banner-success" role="status">
          <div className="banner-text">
            <strong>
              {signedPages.length === 1
                ? 'A página com campo de assinatura já está assinada'
                : `As ${signedPages.length} páginas com campo de assinatura já estão assinadas`}
            </strong>
            <span>A verificação é visual e não valida certificados digitais.</span>
          </div>
          <CloseButton onClick={closeCheck} />
        </div>
      );
    return (
      <div className="banner banner-danger" role="status">
        <div className="banner-text">
          <strong>
            {emptyFields} {emptyFields === 1 ? 'campo de assinatura está vazio' : 'campos de assinatura estão vazios'}:{' '}
            {numbers.length === 1 ? 'página' : 'páginas'} {joinPages(numbers)}
          </strong>
          <span>
            {signedPages.length
              ? `${signedPages.length} ${signedPages.length === 1 ? 'página já está assinada' : 'páginas já estão assinadas'}. `
              : ''}
            A verificação é visual e não valida certificados digitais.
          </span>
        </div>
        <button className="banner-btn" onClick={() => model.setView('pending')}>
          Ver só pendentes
        </button>
        <button
          className="btn-primary banner-cta"
          onClick={() => model.editor.openEditor('sign', pendingPages[0].id)}
        >
          Assinar agora
        </button>
        <CloseButton onClick={closeCheck} />
      </div>
    );
  }
  return null;
}
