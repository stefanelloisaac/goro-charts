# AGENTS.md — goro-charts

Guia operacional para agentes trabalhando neste repositório.

Goro Charts é uma biblioteca TypeScript, framework-agnostic, sem dependências de
runtime, para gráficos XY em Canvas 2D. O pacote público sai de `src/index.ts`.

## Comandos

Requer **Node 26** (`>=26.13.0 <27`) e **npm 11** (`>=11.20.0 <12`).

Scripts principais:

| Script               | Uso                                                     |
| -------------------- | ------------------------------------------------------- |
| `npm run dev`        | Vite dev server para `index.html` + `demo/`.            |
| `npm run build`      | Build da lib (`vite build` + `.d.ts` + fix de imports). |
| `npm run build:demo` | Build do demo estático em `dist-demo/`.                 |
| `npm run preview`    | Serve o demo buildado (`dist-demo/`).                   |
| `npm run lint`       | Oxlint + checagem de formatação (Oxfmt).                |
| `npm run fix`        | Oxlint fix + Oxfmt.                                     |
| `npm run typecheck`  | `tsc -b` + typecheck dos blocos TS do README.           |
| `npm test`           | Vitest single run (`test:watch`, `test:coverage`).      |
| `npm run size`       | Size-limit, bloqueante na CI.                           |
| `npm run bench`      | Benchmark local; espera `dist/` pronto.                 |
| `npm run ci`         | Roda localmente a mesma sequência da CI.                |

CI roda, nesta ordem:

```txt
lint -> typecheck -> test -> build -> size
```

Antes de finalizar mudança de código, prefira `npm run ci`.

## Layout

```txt
src/
  index.ts          única entrada pública
  types.ts          tipos públicos + contrato de render (PlotRect, Domain, SeriesView)
  charts/           classes públicas: line, area, scatter (só escolhem o renderer)
  core/             motor: chart.ts (ChartBase, orquestrador), input, emitter, a11y
  config/           Options -> Config/Trace: defaults, presets, merge, validate,
                    resolve, system
  domain/           o que aparece na tela: grid (Grid), stack, viewport
  data/             SeriesStore, RingBuffer, MonotonicExtent, Slot (view reusável)
  render/           Canvas 2D puro: surface, shape +
                    frame/ (axes, legend), series/ (line, area, stacked, scatter),
                    overlay/ (crosshair)
  math/             escala, ticks, cache de ticks, formatação, janela visível
  test/             setup do Vitest, ctx-mock e fixtures compartilhados
demo/               demo estático
docs/
  vision.md         visão canônica de produto
  phases/           planos futuros de implementação
scripts/            build/readme/bench helpers
```

## Arquitetura atual

- **Camadas:** `config/` resolve opções; `charts/` orquestra; `data/` guarda
  dados; `render/` desenha; `math/` calcula escala, ticks e janelas.
- **Superfície pública:** consumidores importam apenas de `src/index.ts`. Se uma
  API nova deve ser pública, exporte por ali.
- **Opções:** fluxo único `merge -> validate -> resolve/trace -> system`. Nunca
  mute o objeto do usuário. Internamente só existem `Config` (chart, mesmo
  formato dos grupos públicos, tudo preenchido) e `Trace` (série resolvida).
  Precedência de estilo: série -> `defaults` -> `palette` (cor) -> built-in.
- **`update(patch)`:** efeito decidido pela tabela `EFFECTS` por grupo
  (layout / frame / series / overlay); não espalhe casos especiais.
- **Data modes:**
  - snapshot: `set(ref, xs, ys, { borrow? })`;
  - streaming: ativado por `window > 0`, usado por `push` e `frame`.
- **`window: 0` significa snapshot**, não “ilimitado”.
- **Renderers são puros:** funções em `render/` não possuem estado, não agendam
  frame e não acessam stores; recebem só o que usam (`Trace`, grupos de
  `Config`, view, plot, context).
- **Comentários:** header de arquivo curto, JSDoc só na API pública, comentário
  interno só para invariante não óbvia. Sem tags de versão/histórico.

## Pipeline de draw

O pipeline atual usa camadas separadas:

1. atualizar domínio quando `dirtyDomain` estiver ativo;
2. renderizar **frame layer** quando `dirtyFrame` estiver ativo;
3. renderizar **series layer** quando `dirtySeries` estiver ativo;
4. compor frame + series no canvas visível;
5. renderizar overlay/crosshair quando `dirtyOverlay` ou `showCrosshair` exigir.

Camadas:

- **Frame layer:** background, grid, axes, labels e legend.
- **Series layer:** caminhos clipados das séries. É condicional: só existe em
  streaming (`window > 0`).
- **Canvas visível:** composição das camadas + overlay.

Dirty flags atuais:

- `dirtyDomain` — domínio precisa ser recomputado;
- `dirtyFrame` — frame layer precisa redesenhar;
- `dirtySeries` — séries precisam redesenhar;
- `dirtyOverlay` — overlay/crosshair precisa recompor.

Não reintroduza os flags legados de layout/paint.

## Regras importantes de implementação

- Preserve a arquitetura existente. Prefira mudanças pequenas, locais e
  reversíveis.
- Não adicione dependência de runtime sem necessidade explícita.
- Não crie nova arquitetura se uma correção local resolve.
- Mantenha imports relativos com extensão `.ts`.
- Use `import type` para imports somente de tipo.
- Preserve loops quentes dos renderers; não troque aritmética inline por helpers
  frios (`xToPx`, `yToPx`) dentro de hot paths.
- Evite alocar objetos no hot path de render/crosshair. Reuse pools/views
  existentes.
- `Surface.clientRect()` é cacheado; use ele em eventos de ponteiro/roda em vez
  de chamar `canvas.getBoundingClientRect()` diretamente.
- `destroy()` deve continuar idempotente.

## Séries, domínio e viewport

- `Ref` aceita índice numérico ou `Series.id`.
- Stacking usa `Series.stack`; dual-Y usa `Series.axis: 'right'`.
- `zoom({ from, to, fit? })` tem prioridade sobre domínio automático,
  streaming e grid pinned.
- Não mova o short-circuit de zoom para dentro de branches menores em
  `Grid.update` (`domain/grid.ts`); a view precisa vencer sempre.
- `fit` default é `true` quando há zoom ativo.
- Streaming não limpa o zoom; ele reclampa (`viewport.follow`) para não deixar a
  janela fora dos dados.

## Interação

- Handlers de wheel/pointer mutam estado de forma síncrona.
- Repaint de interação é coalescido por rAF.
- Testes podem ler estado imediatamente após o evento, mas pixels só mudam após
  `draw()` ou rAF.
- `sync` compartilha crosshair, não domínio/zoom.

## Documentação

Política atual:

- `docs/vision.md` é a visão canônica de produto. Não deve virar plano técnico.
- `docs/phases/*` contém planos futuros de implementação. Devem ser
  autossuficientes.
- Não recrie docs apagados.
- Não trate docs antigos/deletados como fonte de verdade.
- Se documentação e código divergirem, inspecione o código antes de agir.
- Mudanças de direção de produto pertencem ao `vision.md`.
- Mudanças técnicas planejadas pertencem a `docs/phases/`.

Docs restantes esperados:

```txt
docs/vision.md
docs/phases/v1.9.0-performance-pendencias.md
docs/phases/v2.0.0-api-ergonomics.md
docs/phases/v2.1.0-expansao.md
```

## Testes

- Testes ficam em `src/**/__tests__/*.test.ts`.
- Vitest usa `happy-dom` e setup em `src/test/setup.ts`.
- Para renderers, prefira `src/test/ctx-mock.ts` e assert de
  comandos Canvas, não pixel output.
- README examples são validados por `npm run typecheck`.
- Ao alterar render/interação, cubra estados de viewport, dual-Y, stacked,
  gaps, clip, DPR e crosshair quando relevante.

## Gotchas atuais

- `set(..., { borrow: true })` compartilha arrays; o caller não pode mutá-los
  depois.
- `gaps`: `'break'`, `'connect'`, `'zero'`; per-series vence chart-wide.
- `x.type: 'time'` usa epoch-ms linear; a diferença está em ticks/labels.
- `formatTimeTick` usa `hourCycle: 'h23'` para estabilidade entre locales.
- `x.type: 'band'` é preparatório para expansão XY/bar chart; não force uso
  em renderers que ainda não suportam band.
- Series são clipadas ao plot; grid/axes ficam fora do clip.
- Legend está na frame layer; mudanças de série que afetam legenda podem exigir
  `dirtyFrame` além de `dirtySeries`.
- Bundle budget é CI-blocking (`npm run size`).

## Git e release

- Não faça commit, tag, push ou release sem pedido explícito.
- Não use comandos destrutivos de git.
- Antes de qualquer commit solicitado, revise `git status`, `git diff` e inclua
  somente arquivos intencionais.
