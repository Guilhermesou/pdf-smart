'use client';
import { useState } from 'react';
import { FilePlus, Plus, ScanLine, Scissors, ShieldCheck, Upload } from 'lucide-react';
import { BusyButton } from './busy-button';

/** First screen: one clear way in, and what the app can do. */
export function EmptyScreen({
  busy,
  importing,
  onChoose,
  onFiles,
  onBlank,
}: {
  busy: string;
  importing: boolean;
  onChoose: () => void;
  onFiles: (files: FileList) => void;
  onBlank: () => void;
}) {
  const [hot, setHot] = useState(false);
  return (
    <div className="empty-screen">
      <div className="empty-column">
        <div
          className="dropzone"
          data-hot={hot || undefined}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            if (!hot) setHot(true);
          }}
          onDragLeave={() => setHot(false)}
          onDrop={(e) => {
            if (!e.dataTransfer.files.length) return;
            e.preventDefault();
            setHot(false);
            onFiles(e.dataTransfer.files);
          }}
        >
          <span className="dropzone-icon">
            <Upload size={30} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div className="dropzone-text">
            <h1>Arraste seus PDFs ou imagens para cá</h1>
            <p>
              PDF, PNG, JPG ou WEBP. Pode soltar vários de uma vez: eles entram
              na ordem em que você escolher.
            </p>
          </div>
          <BusyButton
            className="btn-primary btn-lg"
            disabled={!!busy}
            loading={importing}
            loadingLabel="Abrindo arquivos…"
            onClick={onChoose}
          >
            <Plus size={18} aria-hidden="true" />
            Escolher arquivos
          </BusyButton>
          <button className="link-btn" disabled={!!busy} onClick={onBlank}>
            ou comece com uma página em branco
          </button>
          {busy && (
            <p className="dropzone-status" role="status" aria-live="polite">
              {busy}
            </p>
          )}
        </div>

        <div className="feature-cards">
          <div className="feature-card">
            <FilePlus size={18} aria-hidden="true" />
            <div>
              <strong>Juntar e reorganizar</strong>
              <span>Arraste páginas, gire, duplique e exclua.</span>
            </div>
          </div>
          <div className="feature-card">
            <ScanLine size={18} aria-hidden="true" />
            <div>
              <strong>Achar páginas em branco</strong>
              <span>Inclusive as com carimbo, para você revisar.</span>
            </div>
          </div>
          <div className="feature-card">
            <Scissors size={18} aria-hidden="true" />
            <div>
              <strong>Dividir e comprimir</strong>
              <span>Separe trechos ou reduza o tamanho.</span>
            </div>
          </div>
        </div>

        <p className="privacy-note center">
          <ShieldCheck size={15} aria-hidden="true" />
          Seus arquivos não saem deste dispositivo. Sem cadastro.
        </p>
      </div>
    </div>
  );
}
