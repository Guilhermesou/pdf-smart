'use client';
import { useRef } from 'react';
import { Circle, Minus, MoveUpRight, Square } from 'lucide-react';
import type { ShapeKind, TextFont } from '@/lib/pdf/markup';
import { SIGNATURE_FONTS, SIGNATURE_INK, imageFileToDataUrl, today } from '@/lib/signature';
import type { EditorViewModel } from '../../view-model/use-editor-view-model';
import { STROKE_COLORS, TEXT_COLORS, type EditorTool } from '../../view-model/use-page-editor';
import { SignaturePad } from './signature-pad';

export const TOOL_INFO: Record<EditorTool, { label: string; hint: string }> = {
  select: {
    label: 'Selecionar',
    hint: 'Clique num item que você adicionou para mover, redimensionar ou apagar.',
  },
  text: { label: 'Texto', hint: 'Clique na página para criar uma caixa. Arraste para mover.' },
  highlight: { label: 'Destacar', hint: 'Arraste sobre uma linha de texto para marcá-la.' },
  draw: { label: 'Desenhar', hint: 'Desenhe à mão livre sobre a página.' },
  shape: { label: 'Formas', hint: 'Retângulos, círculos, linhas e setas.' },
  image: { label: 'Imagem', hint: 'Insira um logotipo, carimbo ou foto.' },
  redact: {
    label: 'Tarja',
    hint: 'Cobre uma área com tarja preta. Ao exportar, o texto por baixo é apagado de verdade, não só escondido.',
  },
  sign: { label: 'Assinar', hint: '' },
};

const COLOR_NAMES: Record<string, string> = {
  '#20242b': 'Preto',
  '#b02a2a': 'Vermelho',
  '#1f3a8a': 'Azul',
  '#306647': 'Verde',
  '#facc15': 'Amarelo',
};

function Swatches({
  colors,
  value,
  onPick,
}: {
  colors: string[];
  value: string;
  onPick: (color: string) => void;
}) {
  return (
    <div className="field-block">
      <span className="field-label">Cor</span>
      <div className="swatch-row">
        {colors.map((color) => {
          const on = color === value;
          return (
            <button
              key={color}
              className="color-swatch"
              aria-label={`${COLOR_NAMES[color] ?? color}${on ? ', selecionado' : ''}`}
              aria-pressed={on}
              style={{ background: color }}
              onClick={() => onPick(color)}
            />
          );
        })}
      </div>
    </div>
  );
}

function PanelHead({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="panel-intro">
      <h2>{title}</h2>
      {hint && <p>{hint}</p>}
    </div>
  );
}

const SHAPES: { id: ShapeKind; label: string; icon: React.ReactNode }[] = [
  { id: 'rect', label: 'Retângulo', icon: <Square size={17} aria-hidden="true" /> },
  { id: 'ellipse', label: 'Círculo', icon: <Circle size={17} aria-hidden="true" /> },
  { id: 'line', label: 'Linha', icon: <Minus size={17} aria-hidden="true" /> },
  { id: 'arrow', label: 'Seta', icon: <MoveUpRight size={17} aria-hidden="true" /> },
];

export function EditorPanel({
  model,
  onChooseImage,
}: {
  model: EditorViewModel;
  onChooseImage: () => void;
}) {
  const { editor, pages, emptyFields, check, busy } = model;
  const {
    tool,
    current,
    page,
    textStyle,
    updateTextStyle,
    strokeColor,
    highlightColor,
    thickness,
    updateStroke,
    shape,
    setShape,
    pendingImage,
    signature,
    setSignature,
    signatureSrc,
    includeDate,
    setIncludeDate,
    rubric,
    setRubric,
  } = editor;
  const signatureImage = useRef<HTMLInputElement>(null);
  const info = TOOL_INFO[tool];
  const frame = page ? editor.knownFrame(page) : undefined;

  if (tool === 'text' || (tool !== 'sign' && current?.kind === 'text')) {
    const style = current?.kind === 'text' ? current : textStyle;
    return (
      <div className="panel-stack">
        <PanelHead title="Texto" hint={TOOL_INFO.text.hint} />
        <label className="field-block">
          <span className="field-label">Fonte</span>
          <select
            className="text-input"
            value={style.font}
            onChange={(e) => updateTextStyle({ font: e.target.value as TextFont })}
          >
            <option value="sans">Geist</option>
            <option value="serif">Times New Roman</option>
            <option value="mono">Courier</option>
          </select>
        </label>
        <div className="field-grid">
          <label className="field-block">
            <span className="field-label">Tamanho</span>
            <input
              className="text-input"
              type="number"
              min={6}
              max={96}
              value={style.size}
              onChange={(e) => {
                const size = Number(e.target.value);
                if (size >= 6 && size <= 96) updateTextStyle({ size });
              }}
            />
          </label>
          <div className="field-block">
            <span className="field-label">Estilo</span>
            <div className="style-row">
              <button
                className="style-btn"
                aria-label="Negrito"
                aria-pressed={style.bold}
                style={{ fontWeight: 700 }}
                onClick={() => updateTextStyle({ bold: !style.bold })}
              >
                B
              </button>
              <button
                className="style-btn"
                aria-label="Itálico"
                aria-pressed={style.italic}
                style={{ fontStyle: 'italic' }}
                onClick={() => updateTextStyle({ italic: !style.italic })}
              >
                I
              </button>
            </div>
          </div>
        </div>
        <Swatches colors={TEXT_COLORS} value={style.color} onPick={(color) => updateTextStyle({ color })} />
        {current?.kind === 'text' && page && frame && (
          <button className="btn-outline danger-text" onClick={() => editor.removeMark(page, frame, current.id)}>
            Apagar caixa de texto
          </button>
        )}
      </div>
    );
  }

  if (tool === 'sign') {
    const tabs = [
      ['draw', 'Desenhar'],
      ['type', 'Digitar'],
      ['image', 'Imagem'],
    ] as const;
    const previewName = signature.name.trim() || 'Seu nome';
    return (
      <div className="panel-stack">
        <PanelHead title="Sua assinatura" hint="Crie uma vez e reutilize. Fica guardada só neste dispositivo." />
        <div className="segmented full" role="tablist" aria-label="Como criar a assinatura">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={signature.tab === id}
              onClick={() => setSignature({ tab: id })}
            >
              {label}
            </button>
          ))}
        </div>
        {signature.tab === 'draw' && (
          <SignaturePad value={signature.drawn} onChange={(drawn) => setSignature({ drawn })} />
        )}
        {signature.tab === 'type' && (
          <div className="panel-stack tight">
            <label className="field-block">
              <span className="field-label">Nome</span>
              <input
                className="text-input"
                value={signature.name}
                placeholder="Seu nome"
                maxLength={80}
                onChange={(e) => setSignature({ name: e.target.value })}
              />
            </label>
            {SIGNATURE_FONTS.map((font, i) => (
              <button
                key={font.family}
                className="sig-style"
                aria-pressed={signature.style === i}
                aria-label={`Estilo ${i + 1}: ${font.family}`}
                style={{
                  fontFamily: `'${font.family}', cursive`,
                  fontWeight: font.weight,
                  fontSize: font.preview,
                  color: signature.name.trim() ? SIGNATURE_INK : undefined,
                }}
                onClick={() => setSignature({ style: i })}
              >
                {previewName}
              </button>
            ))}
          </div>
        )}
        {signature.tab === 'image' && (
          <>
            <input
              ref={signatureImage}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  setSignature({ image: await imageFileToDataUrl(file, 1200) });
                } catch {
                  model.notify('Não foi possível abrir a imagem.', 'error');
                }
              }}
            />
            <button className="dashed-box" onClick={() => signatureImage.current?.click()}>
              {signature.image ? (
                <img src={signature.image} alt="Imagem da assinatura" />
              ) : (
                <>
                  <strong>Escolher imagem</strong>
                  <span>PNG com fundo transparente funciona melhor</span>
                </>
              )}
            </button>
          </>
        )}
        <div className="panel-stack tight">
          <label className="check-row">
            <input type="checkbox" checked={includeDate} onChange={(e) => setIncludeDate(e.target.checked)} />
            Incluir data ao lado ({today()})
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              checked={rubric}
              disabled={pages.length < 2}
              onChange={(e) => setRubric(e.target.checked)}
            />
            Rubricar as outras {Math.max(0, pages.length - 1)} {pages.length - 1 === 1 ? 'página' : 'páginas'}
          </label>
        </div>
        {check === 'sig' || emptyFields > 0 ? (
          <button
            className="btn-primary btn-md"
            disabled={!signatureSrc || !emptyFields || !!busy}
            onClick={() => void editor.fillFields()}
          >
            Encaixar nos campos vazios ({emptyFields})
          </button>
        ) : (
          <button
            className="btn-outline btn-md"
            disabled={!!busy}
            onClick={() => void model.runSignatureCheck()}
          >
            Procurar campos de assinatura
          </button>
        )}
        <p className="field-help">
          {signatureSrc
            ? 'Ou clique na página para posicionar a assinatura.'
            : 'Crie a assinatura acima para posicioná-la na página.'}
        </p>
        <div className="note-box">
          <span>
            Esta é uma assinatura visual. Para validade com certificado digital (ICP-Brasil), use um
            certificado A1.
          </span>
          <button className="btn-outline btn-sm" disabled title="Ainda não disponível nesta versão">
            Assinar com certificado
          </button>
          <small>Ainda não disponível nesta versão.</small>
        </div>
      </div>
    );
  }

  if (tool === 'image') {
    return (
      <div className="panel-stack">
        <PanelHead title={info.label} hint={info.hint} />
        <button className="dashed-box" onClick={onChooseImage}>
          {pendingImage ? (
            <img src={pendingImage} alt="Imagem escolhida" />
          ) : (
            <>
              <strong>Escolher imagem</strong>
              <span>PNG, JPG ou WEBP</span>
            </>
          )}
        </button>
        <p className="field-help">
          {pendingImage
            ? 'Clique na página onde a imagem deve ficar.'
            : 'Depois de escolher, a imagem entra no centro da página. Arraste para posicionar.'}
        </p>
      </div>
    );
  }

  const colorTarget = current?.kind === 'highlight' || (tool === 'highlight' && !current);
  const strokeTarget =
    current?.kind === 'ink' || current?.kind === 'shape' || (!current && (tool === 'draw' || tool === 'shape'));
  const title =
    current && tool === 'select'
      ? current.kind === 'signature'
        ? 'Assinatura'
        : current.kind === 'image'
          ? 'Imagem'
          : current.kind === 'redact'
            ? 'Tarja'
            : current.kind === 'highlight'
              ? 'Destaque'
              : current.kind === 'ink'
                ? 'Desenho'
                : 'Forma'
      : info.label;
  return (
    <div className="panel-stack">
      <PanelHead title={title} hint={info.hint} />
      {tool === 'shape' && (
        <div className="field-block">
          <span className="field-label">Forma</span>
          <div className="style-row">
            {SHAPES.map((item) => (
              <button
                key={item.id}
                className="style-btn"
                aria-label={item.label}
                title={item.label}
                aria-pressed={shape === item.id}
                onClick={() => setShape(item.id)}
              >
                {item.icon}
              </button>
            ))}
          </div>
        </div>
      )}
      {colorTarget && (
        <Swatches
          colors={STROKE_COLORS}
          value={current?.kind === 'highlight' ? current.color : highlightColor}
          onPick={(color) => updateStroke({ color })}
        />
      )}
      {strokeTarget && (
        <>
          <Swatches
            colors={STROKE_COLORS}
            value={current && 'color' in current ? current.color : strokeColor}
            onPick={(color) => updateStroke({ color })}
          />
          <label className="field-block">
            <span className="field-label">Espessura</span>
            <input
              type="range"
              min={1}
              max={12}
              value={
                current?.kind === 'ink' || current?.kind === 'shape'
                  ? Math.round(current.width * 2)
                  : thickness
              }
              onChange={(e) => updateStroke({ width: Number(e.target.value) })}
            />
          </label>
        </>
      )}
      {tool === 'redact' && (
        <p className="note-box">Páginas com tarja são exportadas como imagem, para que nada fique por baixo.</p>
      )}
      {current && page && frame && (
        <button className="btn-outline danger-text" onClick={() => editor.removeMark(page, frame, current.id)}>
          Apagar item
        </button>
      )}
    </div>
  );
}
