'use client';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { ScanLine } from 'lucide-react';
import {
  COMPRESSION_LEVELS,
  COMPRESSION_ORDER,
} from '@/lib/pdf/compression-levels';
import { BusyButton } from './busy-button';
import type { EditorViewModel } from '../view-model/use-editor-view-model';
type Props = {
  model: Pick<
    EditorViewModel,
    | 'pages'
    | 'selected'
    | 'operation'
    | 'action'
    | 'busy'
    | 'toolDialog'
    | 'setToolDialog'
    | 'splitEvery'
    | 'setSplitEvery'
    | 'rasterAccepted'
    | 'setRasterAccepted'
    | 'requestCancel'
    | 'splitPdf'
    | 'splitPdfEvery'
    | 'splitByBlankSeparators'
    | 'compressPdf'
    | 'wholeDocument'
    | 'setWholeDocument'
    | 'onSelection'
    | 'targetCount'
    | 'compressionLevel'
    | 'setCompressionLevel'
  >;
};
export function ExportDialog({ model }: Props) {
  const {
    pages,
    selected,
    operation,
    action,
    busy,
    toolDialog,
    setToolDialog,
    splitEvery,
    setSplitEvery,
    rasterAccepted,
    setRasterAccepted,
    requestCancel,
    splitPdf,
    splitPdfEvery,
    splitByBlankSeparators,
    compressPdf,
    wholeDocument,
    setWholeDocument,
    onSelection,
    targetCount,
    compressionLevel,
    setCompressionLevel,
  } = model;

  const detectedBlanksCount = pages.filter(
    (p) =>
      (!onSelection || selected.has(p.id)) &&
      (p.verdict?.kind === 'blank' ||
        (p.ink === 0 && !p.text && p.source !== null)),
  ).length;
  const level = COMPRESSION_LEVELS[compressionLevel];
  /** Only offered when there is a selection; without one, tools use the whole document. */
  const scopePicker = selected.size > 0 && (
    <div className="scope-picker" role="radiogroup" aria-label="Aplicar a">
      <span>Aplicar a</span>
      <button
        type="button"
        role="radio"
        aria-checked={!wholeDocument}
        disabled={!!busy}
        onClick={() => setWholeDocument(false)}
      >
        Selecionadas ({selected.size})
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={wholeDocument}
        disabled={!!busy}
        onClick={() => setWholeDocument(true)}
      >
        Documento inteiro ({pages.length})
      </button>
    </div>
  );
  return (
    <>
      {' '}
      <Dialog
        open={toolDialog !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setToolDialog(null);
        }}
      >
        <DialogContent className="tool-dialog">
          <DialogTitle>
            {toolDialog === 'split'
              ? 'Dividir PDF'
              : 'Comprimir PDF digitalizado'}
          </DialogTitle>
          <DialogDescription>
            {toolDialog === 'split'
              ? 'Exporte a seleção e o restante em arquivos separados. O documento aberto permanece intacto.'
              : `Converte as páginas em imagens JPEG de ${level.width} px de largura. O tamanho final depende do documento.`}
          </DialogDescription>
          {toolDialog === 'split' ? (
            <>
              <p>
                {selected.size} páginas selecionadas ·{' '}
                {pages.length - selected.size} restantes
              </p>
              <BusyButton
                className="primary"
                disabled={!!busy || !selected.size}
                loading={action === 'split-selected'}
                loadingLabel="Gerando selecionadas…"
                onClick={() => void splitPdf(false)}
              >
                Baixar selecionadas
              </BusyButton>
              <BusyButton
                className="secondary"
                disabled={!!busy || pages.length === selected.size}
                loading={action === 'split-rest'}
                loadingLabel="Gerando restantes…"
                onClick={() => void splitPdf(true)}
              >
                Baixar restantes
              </BusyButton>
              {scopePicker}
              <div className="split-every">
                <label htmlFor="split-every-pages">
                  Dividir a cada
                  <Input
                    id="split-every-pages"
                    type="number"
                    min="1"
                    step="1"
                    inputMode="numeric"
                    value={splitEvery}
                    disabled={!!busy || !targetCount}
                    onChange={(event) => setSplitEvery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void splitPdfEvery();
                    }}
                    aria-label="Quantidade de páginas por arquivo"
                  />
                  páginas
                </label>
                <BusyButton
                  className="secondary"
                  disabled={!!busy || !targetCount || !splitEvery}
                  loading={action === 'split-every'}
                  loadingLabel="Gerando…"
                  onClick={() => void splitPdfEvery()}
                >
                  Baixar partes{onSelection ? ' da seleção' : ''}
                </BusyButton>
              </div>
              <div className="split-every">
                <BusyButton
                  className="secondary"
                  style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}
                  disabled={!!busy || !targetCount}
                  loading={action === 'split-blank'}
                  loadingLabel="Separando documentos…"
                  onClick={() => void splitByBlankSeparators()}
                  title="Detecta e separa blocos de documentos divididos por páginas em branco"
                >
                  <ScanLine size={16} /> Separar por folhas em branco ({detectedBlanksCount})
                </BusyButton>
              </div>
              <p className="tool-hint">
                {onSelection
                  ? `“Dividir a cada” e “Separar por folhas em branco” usam só as ${targetCount} páginas selecionadas, na ordem atual.`
                  : 'Use os botões de pares/ímpares, Shift+clique ou um intervalo no editor para escolher páginas antes de dividir. Para partes iguais, escolha quantas páginas cada arquivo deve ter.'}
              </p>
            </>
          ) : (
            <>
              <p>
                Esta opção transforma as páginas em imagens: textos deixam de
                ser pesquisáveis ou selecionáveis, e links e formulários são
                removidos. É indicada para digitalizações.
              </p>
              {scopePicker}
              <fieldset className="compression-levels" disabled={!!busy}>
                <legend>Nível de compressão</legend>
                {COMPRESSION_ORDER.map((key) => (
                  <label
                    key={key}
                    aria-label={`${COMPRESSION_LEVELS[key].label}: ${COMPRESSION_LEVELS[key].description}`}
                    className={compressionLevel === key ? 'active' : ''}
                  >
                    <input
                      type="radio"
                      name="compression-level"
                      value={key}
                      checked={compressionLevel === key}
                      onChange={() => setCompressionLevel(key)}
                    />
                    <span>
                      <strong>{COMPRESSION_LEVELS[key].label}</strong>
                      <small>{COMPRESSION_LEVELS[key].description}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
              <label className="check-label">
                <Checkbox
                  checked={rasterAccepted}
                  disabled={!!busy}
                  onCheckedChange={(v) => setRasterAccepted(!!v)}
                />{' '}
                Aceito gerar uma cópia em imagens com menor qualidade.
              </label>
              <BusyButton
                className="primary"
                disabled={!!busy || !rasterAccepted}
                loading={action === 'compress'}
                loadingLabel="Comprimindo…"
                onClick={() => void compressPdf()}
              >
                Comprimir e baixar{' '}
                {onSelection ? `${targetCount} selecionadas` : ''}
              </BusyButton>
            </>
          )}
          {busy && (
            <p role="status" aria-live="polite" className="busy-detail">
              {busy}
            </p>
          )}
          {operation === 'compress' && (
            <button className="secondary" onClick={requestCancel}>
              Cancelar após a página atual
            </button>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
