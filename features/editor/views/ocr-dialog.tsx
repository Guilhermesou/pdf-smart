'use client';
import { Check } from 'lucide-react';
import { Dialog } from '@base-ui/react/dialog';
import { formatPageSelection } from '@/lib/pdf/selection';
import type { EditorViewModel } from '../view-model/use-editor-view-model';
import type { OcrScope } from '../view-model/use-text-recognition';

const joinPages = (numbers: number[]) =>
  formatPageSelection(numbers).replace(/, ([^,]*)$/, ' e $1');

/** "Reconhecer texto": choose pages and language, then follow the reading. */
export function OcrDialog({ model }: { model: EditorViewModel }) {
  const { recognition, pageIndices, pages } = model;
  const {
    open,
    setOpen,
    scope,
    setScope,
    languages,
    toggleLanguage,
    straighten,
    setStraighten,
    job,
    missing,
    selectedPages,
    readable,
    targets,
    start,
    stop,
  } = recognition;
  const numbers = (list: typeof pages) => list.map((p) => (pageIndices.get(p.id) ?? 0) + 1);
  const options: { id: OcrScope; label: string; detail: string; count: number }[] = [
    {
      id: 'missing',
      label: 'Só as que não têm texto',
      detail: missing.length
        ? `${missing.length} ${missing.length === 1 ? 'página digitalizada' : 'páginas digitalizadas'}: ${joinPages(numbers(missing))}. Recomendado.`
        : 'Todas as páginas já têm texto.',
      count: missing.length,
    },
    {
      id: 'selected',
      label: 'Páginas selecionadas',
      detail: selectedPages.length
        ? `${selectedPages.length} ${selectedPages.length === 1 ? 'página' : 'páginas'}: ${joinPages(numbers(selectedPages))}`
        : 'Nenhuma página selecionada agora',
      count: selectedPages.length,
    },
    {
      id: 'all',
      label: `Todas as ${readable.length} páginas`,
      detail: 'Refaz o texto das que já têm. Mais lento.',
      count: readable.length,
    },
  ];
  const share = job ? ((job.index + job.percent / 100) / job.total) * 100 : 0;
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop className="modal-backdrop" />
        <Dialog.Popup className="modal ocr-modal">
          <div className="modal-head">
            <Dialog.Title className="modal-title">Reconhecer texto (OCR)</Dialog.Title>
            <Dialog.Description className="modal-description">
              Cria uma camada de texto invisível sobre páginas digitalizadas. Depois disso,
              dá para buscar, selecionar e copiar o texto. A aparência da página não muda.
            </Dialog.Description>
          </div>

          {!job ? (
            <div className="modal-body">
              <fieldset className="choice-group" role="radiogroup" aria-label="Quais páginas">
                <legend>Quais páginas</legend>
                {options.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    className="choice"
                    aria-checked={scope === option.id}
                    aria-label={`${option.label}: ${option.detail}`}
                    disabled={!option.count}
                    onClick={() => setScope(option.id)}
                  >
                    <span className="radio-dot" aria-hidden="true" />
                    <span className="choice-text">
                      <strong>{option.label}</strong>
                      <span>{option.detail}</span>
                    </span>
                  </button>
                ))}
              </fieldset>

              <div className="field-block">
                <span className="field-label" id="ocr-language">
                  Idioma do documento
                </span>
                <div className="chip-row" role="group" aria-labelledby="ocr-language">
                  {(
                    [
                      ['por', 'Português'],
                      ['eng', 'Inglês'],
                    ] as const
                  ).map(([code, label]) => {
                    const on = languages.includes(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        className="chip"
                        aria-pressed={on}
                        onClick={() => toggleLanguage(code)}
                      >
                        {on && <Check size={14} strokeWidth={3} aria-hidden="true" />}
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="check-row">
                <input
                  type="checkbox"
                  checked={straighten}
                  onChange={(e) => setStraighten(e.target.checked)}
                />
                Endireitar páginas tortas ou de cabeça para baixo
              </label>

              <div className="modal-actions">
                <Dialog.Close className="btn-outline btn-md">Cancelar</Dialog.Close>
                <button
                  className="btn-primary btn-md"
                  disabled={!targets.length}
                  onClick={() => void start()}
                >
                  Reconhecer {targets.length} {targets.length === 1 ? 'página' : 'páginas'}
                </button>
              </div>
            </div>
          ) : (
            <div className="modal-body">
              <div className="ocr-progress" role="status">
                <div className="ocr-progress-head">
                  <strong>Lendo a página {job.pageNumber}…</strong>
                  <span>
                    {job.index + 1} de {job.total}
                  </span>
                </div>
                <div
                  className="progress"
                  role="progressbar"
                  aria-label="Progresso do OCR"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(share)}
                >
                  <div style={{ width: `${share}%` }} />
                </div>
                <span className="field-help">
                  Pode fechar esta janela e continuar editando. Avisamos quando terminar.
                </span>
              </div>
              <div className="modal-actions">
                <button className="btn-outline btn-md" onClick={stop}>
                  Parar
                </button>
                <Dialog.Close className="btn-primary btn-md">
                  Continuar em segundo plano
                </Dialog.Close>
              </div>
            </div>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
