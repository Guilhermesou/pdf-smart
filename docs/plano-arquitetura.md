# Plano de melhorias de arquitetura — PDF Smart 0.1.9

Data: 03/12/2026. Base: working tree após o novo design (editor de página, assinatura, OCR, painel de arquivos).
Estado verificado: `typecheck`, `lint` e 80 testes passando; build Tauri macOS gerado e assinado.

Objetivo: manter o MVVM descrito em `architecture.md`, mas com fronteiras reais. Hoje a separação existe nos nomes das pastas, só que o ViewModel volta a juntar tudo num objeto único, e as regras de dependência não são verificadas por nenhuma ferramenta.

---

## 1. Diagnóstico

| # | Problema | Evidência | Impacto |
|---|---|---|---|
| D1 | **ViewModel "objeto-deus"** | `use-editor-view-model.ts` (638 linhas) compõe 11 hooks e devolve ~140 campos achatados (`setWatermarkOpacity`, `searchMatches`, `editor`…). | Toda view recebe `model: EditorViewModel` inteiro. Qualquer mudança de estado re-renderiza a árvore inteira; não há contrato mínimo por componente. |
| D2 | **Dependências transversais passadas uma a uma** | `useDocumentExport` recebe 14 props, entre elas `locked`, `cancel`, `beginOperation`, `finishOperation`, `setBusy`, `notify` e `setAnalysisProgress`. O mesmo conjunto se repete em análise, check e OCR. | Assinaturas longas, acoplamento entre fluxos (exportação limpa progresso da análise). |
| D3 | **Reset manual e frágil** | `clearDocument` zera 20 estados à mão (`setRange`, `setToolDialog`, `check.reset()`…). | Todo estado novo precisa lembrar de entrar ali; esquecer causa vazamento entre documentos. |
| D4 | **Casos de uso dentro do hook** | `importFiles` faz conversão de imagem, validação de extensão, importação incremental e commit no histórico; importa `convertImageToPdf` direto de `lib/pdf`. | Viola a regra documentada ("ViewModel não importa implementações de PDF"). Não é testável sem React. |
| D5 | **Formulário e execução misturados na exportação** | `use-document-export.ts` tem 14 `useState` de opções (numeração, marca d'água, A4, compressão) e também executa split/compress/export. | Difícil adicionar opções; o tipo das opções não existe como conceito. |
| D6 | **Contrato `EditorServices` inconsistente** | Parâmetros posicionais (`exportPdf` tem 6), `import()` inline nos tipos, cancelamento ora por `{ current: boolean }`, ora por `AbortSignal`, ora por `() => boolean`. | Chamadas frágeis; três mecanismos de cancelamento. |
| D7 | **Editor de página monolítico** | `use-page-editor.ts` (485) mistura ferramenta ativa, estilos, configurações de assinatura persistidas em `localStorage`, cache de dimensões e geometria (rubrica, campos, posicionamento). `page-editor-screen.tsx` ainda calcula posicionamento de imagem e escuta teclado. | Geometria pura sem testes; lógica espalhada entre hook e view. |
| D8 | **Dois sistemas visuais** | 89 `<button>` crus com classes `btn-primary`/`icon-btn`/`tool-btn` em `globals.css` (2.503 linhas), enquanto `components/ui` tem 55 componentes shadcn — só 6 são usados pelas features. | Inconsistência visual, CSS global grande, código morto. |
| D9 | **Duplicação na View** | Botões de desfazer/refazer ligados 3× com `!!history.length && !busy`; `useTheme` e drag-and-drop de arquivos dentro de `editor-view.tsx`; cabeçalhos montados de formas diferentes. | Mudanças precisam ser repetidas. |
| D10 | **Fronteiras não verificadas** | Regras só no documento; views importam `lib/pdf/markup` e `lib/signature` diretamente. | A arquitetura deriva a cada feature (D4 é exemplo). |
| D11 | **`engine.ts` e bundle** | `createPdfSession` é um closure de 552 linhas com importação, miniaturas, render, análise e exportação. O build avisa de chunks > 500 kB. | Difícil navegar; abertura do app carrega editor, OCR e pdf-lib de uma vez. |

O que está bom e deve ser preservado: `document.ts` puro e testado, `SessionResources`/sessão por editor, protocolo de workers validado, `markup.ts` compartilhado entre tela, miniatura e exportação.

---

## 2. Arquitetura alvo

```
app/page.tsx                       composição (sessão + providers)
features/editor/
  model/                           puro: document, placement, export-options, import-plan
  application/                     casos de uso sem React (import, export, clear) + portas
    ports.ts                       EditorServices com objetos de opções e AbortSignal
  view-model/
    slices/                        um hook por fatia, cada um com tipo próprio
    editor-context.tsx             providers por fatia
  views/
    shell/                         EditorView, headers, DropZone, ThemeButton
    pages/                         grid, card, selection-bar, quick-selection
    page-editor/                   screen, stage, panel, toolbar, strip
    dialogs/                       export, merge, preview, ocr, settings, clear
components/ui/                     só primitivas usadas (button, dialog, sheet…)
lib/pdf/                           infraestrutura (engine dividido por capacidade)
```

Regras (verificadas por lint na Fase 0):

- `model/` não importa React, DOM nem `lib/pdf/*` exceto `types` e `markup` (núcleo de domínio compartilhado).
- `view-model/` importa `model/` e `application/`; nunca `lib/pdf/*` com efeito (engine, image-import, workers).
- `views/` importa `view-model/` e `components/ui`; não importa `lib/pdf/*`.

---

## 3. Fases

Cada fase é uma série de PRs pequenos que **não mudam comportamento**. Critério de saída comum: `npm run typecheck && npm run lint && npm test` verdes e roteiro manual curto no app (abrir PDF, editar página, assinar, exportar, limpar).

### Fase 0 — Guarda-corpos (≈½ dia)

1. Adicionar `no-restricted-imports` no `oxlint` com as regras da seção 2. Começar como *warn*, listar violações atuais.
2. Remover os componentes de `components/ui` sem uso (49 de 55; o shadcn reinstala sob demanda).
3. Registrar linha de base: tamanho dos chunks do `desktop:prepare` e tempo de abertura.

### Fase 1 — Fatiar o ViewModel (maior ganho) (≈2–3 dias)

1. **`OperationRunner`**: um objeto `{ run(kind, message, fn), setBusy, isLocked, cancelSignal }` substitui `locked`/`cancel`/`beginOperation`/`finishOperation`/`setBusy`. `run` faz `paintBeforeWork`, `try/finally` e cancelamento. Elimina a repetição em importação, análise, check, OCR e exportação. (D2)
2. **`Notifier`** via contexto, em vez de `notify` em toda assinatura. (D2)
3. **Retorno por fatias**: `useEditorViewModel` passa a devolver `{ document, selection, analysis, check, recognition, exporting, merge, files, preview, editor, ui }`, sem achatar. Migrar uma view por PR. (D1)
4. **Providers por fatia** (`useSelection()`, `useExporting()`…) para que cada view leia só o que usa; os componentes deixam de receber `model`. (D1)
5. **Limpar = nova sessão**: adicionar `restart()` ao `createEditorSessionStore`; como `EditorSession` já usa `key={session.id}`, todo o estado volta ao inicial ao remontar. `clearDocument` vira uma linha e D3 desaparece.
6. **Desacoplar progresso da análise**: o progresso é limpo quando o documento muda (efeito na fatia de análise), em vez de exportação/undo chamarem `setAnalysisProgress(null)`.

### Fase 2 — Casos de uso e contrato de serviços (≈2 dias)

1. **`application/import-files.ts`**: pipeline puro-assíncrono (validar → converter imagem → importar → reportar parciais → resultado com erros). A conversão de imagem vira responsabilidade do serviço (`importFile` aceita PDF ou imagem). Testável em Node. (D4)
2. **`model/export-options.ts`**: tipo `ExportOptions` (numeração, marca d'água, A4, compressão, split) com valores padrão e validação; a fatia de exportação guarda um único objeto via reducer. Formulário e execução em hooks separados. (D5)
3. **`EditorServices` com objetos de opções**: `exportPdf(pages, { numbering, watermark, normalizeA4, onProgress, signal })`. Cancelamento unificado em `AbortSignal` (o runner cria um `AbortController` por operação). Tipos importados no topo, sem `import()` inline. (D6)

### Fase 3 — Editor de página (≈2 dias)

1. **`model/placement.ts`** (puro, com testes): `placeInCorner`, `signatureBox`, `rubricMarks`, `fieldSignatureMarks`, `imageBox`. Sai de `use-page-editor.ts` e de `page-editor-screen.tsx`.
2. Dividir o hook: `useEditorTools` (ferramenta, estilos, cores), `useSignatureSettings` (persistência em `localStorage` e geração da imagem), `usePageFrames` (cache de dimensões), `usePageEditor` só orquestra.
3. Views: extrair `EditorToolbar`, `PageStrip`, `ZoomBar` e `EditorHeader` de `page-editor-screen.tsx`; atalhos PageUp/PageDown entram em `use-editor-keyboard.ts` (hoje o listener é recriado a cada render, sem lista de dependências). (D7)

### Fase 4 — Componentização visual e CSS (≈2–3 dias)

1. **Um sistema de botões**: `components/ui/button.tsx` com variantes `cva` que reproduzem as classes atuais (`primary`, `outline`, `ghost`, `icon`, `tool`) e tamanhos. Trocar os 89 `<button>` gradualmente. (D8)
2. **Componentes compartilhados**: `<HistoryControls />` conectado à fatia de documento (remove as 3 cópias), `<DropZone onFiles>`, `<AppHeader>` com slots, `<Swatches>` e `<ConfirmDialog>` (o diálogo "Limpar documento?" sai do `EditorView`). `useTheme` vai para `hooks/use-theme.ts`. (D9)
3. **CSS por área**: quebrar `globals.css` nas seções que ele já tem (base/tokens, shell, grid, editor, diálogos), um arquivo por pasta de view. Remover regras órfãs após a troca de botões.
4. Reorganizar `views/` nas subpastas `shell/`, `pages/`, `page-editor/`, `dialogs/`.

### Fase 5 — Infraestrutura e desempenho (≈1–2 dias)

1. Dividir `engine.ts` por capacidade (`thumbnails.ts`, `import.ts`, `render.ts`, `export.ts`, `analysis.ts`), cada um recebendo `SessionResources`; `createPdfSession` só compõe. (D11)
2. Code splitting: `React.lazy` para `PageEditorScreen` e diálogos; import dinâmico de Tesseract e pdf-lib. Comparar com a linha de base da Fase 0.
3. Mudar as regras de import da Fase 0 de *warn* para *error*.

---

## 4. Testes que acompanham o plano

- Fase 1: runner (sucesso, erro, cancelamento, operação concorrente recusada) e `restart()` do store.
- Fase 2: pipeline de importação (PDF + imagem + arquivo inválido, erros agregados), `ExportOptions` (padrões e validação).
- Fase 3: geometria de posicionamento com página girada 0/90/180/270°, rubrica não duplicada, campos já assinados ignorados.
- Continua pendente (já citado em `architecture.md`): cenários no WebView real — fica como roteiro manual por fase.

## 5. Ordem e riscos

Ordem recomendada: 0 → 1 → 2 → 3 → 4 → 5. A Fase 1 destrava as demais, porque views com contratos pequenos tornam a componentização da Fase 4 mecânica.

Riscos:
- **Regressões silenciosas na migração de views**: mitigar migrando uma view por PR e mantendo o objeto achatado como *adapter* temporário até a última.
- **`restart()` e desfazer**: limpar já descarta o histórico hoje, então remontar não muda o comportamento. Confirmar que miniaturas e workers da sessão antiga são liberados (`disposeResources`).
- **Troca de botões altera visual**: comparar screenshots antes/depois por tela.

Estimativa total: ≈10–12 dias de trabalho, entregável em incrementos independentes.
