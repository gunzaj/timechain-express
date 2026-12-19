<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import { formatInt } from '../lib/format';
  import { classifyTx, type Classification } from '../lib/classify';
  import type { Units } from '../lib/config';
  import { live } from '../lib/live';
  import { exampleMode, getSource, settings } from '../lib/store';
  import type { Tx } from '../lib/types';
  import { isTokenKind } from '../lib/view';
  import { BADGES, TYPES, type TypeDefinition } from '../lib/typesTable';
  import BadgePills from '../components/BadgePills.svelte';
  import Icon from '../components/Icon.svelte';
  import Sentence from '../components/Sentence.svelte';
  import Sticker from '../components/Sticker.svelte';

  const liveState = live.state;

  interface ExampleState {
    status: 'loading' | 'done' | 'missing';
    tx?: Tx;
    cls?: Classification;
  }

  let rawExamples: Record<string, ExampleState> = {};
  let expanded = new Set<string>();
  let override: 'show' | null = null;
  let seq = 0;

  $: units = $settings.units as Units;
  $: price = $liveState.price;
  $: examples = (() => {
    const out: Record<string, ExampleState> = {};
    for (const [id, entry] of Object.entries(rawExamples)) {
      out[id] = entry.status === 'done' && entry.tx
        ? { status: 'done', tx: entry.tx, cls: classifyTx(entry.tx, { units, price }) }
        : entry;
    }
    return out;
  })();

  // The gallery respects the saved token setting (Show / Collapse / Hide).
  // "Show all" reveals the token types locally without changing the setting.
  $: tokenMode = override ?? ($settings.tokens === 'show' ? 'show' : $settings.tokens);
  $: tokenKinds = TYPES.filter((t) => isTokenKind(t.id));
  $: hiddenCount = tokenMode === 'hide' ? tokenKinds.length : 0;
  // Derived lists keep the template dependencies explicit (legacy Svelte does
  // not track helper calls such as isHidden() inside template expressions).
  $: visibleTypes = TYPES.filter((t) => !(tokenMode === 'hide' && isTokenKind(t.id)));
  $: collapsedIds = new Set(
    tokenMode === 'collapse' ? tokenKinds.filter((t) => !expanded.has(t.id)).map((t) => t.id) : [],
  );
  $: if ($settings.tokens === 'show') expanded = new Set<string>();

  let exampleLoadedFor = '';
  $: if ($exampleMode !== undefined && `${$exampleMode}` !== exampleLoadedFor) {
    // Load once, and reload when the data source switches to or from example mode.
    exampleLoadedFor = `${$exampleMode}`;
    void loadExamples();
  }

  async function loadExamples() {
    const mySeq = ++seq;
    const next: Record<string, ExampleState> = {};
    for (const t of TYPES) {
      if (t.example) next[t.id] = { status: 'loading' };
    }
    rawExamples = next;
    let source;
    try {
      source = await getSource();
    } catch {
      const missing: Record<string, ExampleState> = {};
      for (const t of TYPES) if (t.example) missing[t.id] = { status: 'missing' };
      if (mySeq === seq) rawExamples = missing;
      return;
    }
    await Promise.all(
      TYPES.map(async (t) => {
        if (!t.example) return;
        try {
          const tx = await source.getTx(t.example.txid);
          if (mySeq !== seq) return;
          rawExamples = { ...rawExamples, [t.id]: { status: 'done', tx } };
        } catch {
          if (mySeq !== seq) return;
          rawExamples = { ...rawExamples, [t.id]: { status: 'missing' } };
        }
      }),
    );
  }

  function toggleToken(id: string) {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    expanded = next;
  }

  function revealAll() {
    override = 'show';
  }

  function collapseAgain() {
    override = null;
    expanded = new Set<string>();
  }

</script>

<div>
  <div class="page-head">
    <h1>{COPY.typesPage.title}</h1>
    <p>{COPY.typesPage.subtitle}</p>
  </div>

  <div class="types-controls">
    <span class="types-controls-label">{COPY.typesPage.tokensControlLabel}</span>
    {#if override === 'show'}
      <button class="btn secondary small" type="button" on:click={collapseAgain}>
        {COPY.typesPage.tokensCollapseAll}
      </button>
    {:else if tokenMode !== 'show'}
      <button class="btn secondary small" type="button" on:click={revealAll}>
        {COPY.typesPage.tokensShowAll}
      </button>
    {/if}
    {#if hiddenCount > 0}
      <span class="hidden-line">{fillCopy(COPY.typesPage.hiddenLine, { count: formatInt(hiddenCount) })}</span>
    {:else}
      <span class="hint">{COPY.typesPage.collapseHint}</span>
    {/if}
  </div>

  <div class="type-grid">
    {#each visibleTypes as t (t.id)}
      {#if collapsedIds.has(t.id)}
        <div class="type-collapsed">
          <Sticker kind={t.id} size={30} />
          <span class="type-collapsed-text">{t.name}</span>
          <button
            class="btn secondary small"
            type="button"
            aria-label={`${COPY.typesPage.showType} ${t.name}`}
            on:click={() => toggleToken(t.id)}
          >
            {COPY.typesPage.showType}
          </button>
        </div>
      {:else}
        {@const ex = examples[t.id] ?? null}
        <article class="type-card" aria-labelledby={`type-${t.id}`}>
          <div class="type-card-head">
            <Sticker kind={t.id} size={30} />
            <span class="type-card-name" id={`type-${t.id}`}>{t.name}</span>
            <span class="confidence-pill {t.confidence}">{COPY.parcel.confidence[t.confidence]}</span>
            <span class="type-order">{fillCopy(COPY.typesPage.orderLabel, { n: t.order })}</span>
          </div>

          <div>
            <p class="type-label">{COPY.typesPage.patternLabel}</p>
            <p class="type-pattern">{t.pattern}</p>
          </div>
          <div>
            <p class="type-label">{COPY.typesPage.ruleLabel}</p>
            <p class="type-rule">{t.rule}</p>
          </div>

          <div class="type-example">
            {#if t.example}
              <div class="type-example-head">
                <p class="type-label" style="margin:0">{COPY.typesPage.exampleLabel}</p>
                <span class="type-example-meta">{fillCopy(COPY.truck.title, { height: t.example.height.toLocaleString('en-GB') })}</span>
              </div>
              {#if ex?.status === 'done' && ex.cls}
                <Sentence segments={ex.cls.segments} compact />
                {#if ex.cls.badges.length > 0}
                  <div style="margin-bottom:8px"><BadgePills badges={ex.cls.badges} /></div>
                {/if}
                <div class="btn-row">
                  <a class="btn secondary small" href={`#/tx/${t.example.txid}`}>
                    {COPY.typesPage.openExample} <Icon name="chevronRight" size={15} />
                  </a>
                  <a class="btn ghost small" href={`#/truck/${t.example.height}`}>
                    {fillCopy(COPY.typesPage.openTruck, { height: t.example.height.toLocaleString('en-GB') })}
                  </a>
                </div>
              {:else if ex?.status === 'loading'}
                <p class="hint">{COPY.typesPage.exampleLoading}</p>
              {:else}
                <p class="hint">{COPY.typesPage.exampleMissing}</p>
              {/if}
            {:else}
              <p class="type-label">{COPY.typesPage.exampleLabel}</p>
              <p class="hint">{COPY.typesPage.noExample}</p>
            {/if}
          </div>
        </article>
      {/if}
    {/each}
  </div>

  <section class="stack" style="margin-top:30px" aria-labelledby="badges-title">
    <div>
      <h2 id="badges-title" style="margin-bottom:4px">{COPY.typesPage.badgesTitle}</h2>
      <p class="hint" style="margin:0">{COPY.typesPage.badgesSubtitle}</p>
    </div>
    <div class="badges-grid">
      {#each BADGES as b (b.id)}
        <div class="badge-card" title={b.rule}>
          <div class="badge-card-name"><Icon name={b.icon} size={18} /> {b.name}</div>
          <p class="badge-card-rule">{b.rule}</p>
        </div>
      {/each}
    </div>
    <p class="hint">{COPY.typesPage.rulesNote}</p>
  </section>
</div>
