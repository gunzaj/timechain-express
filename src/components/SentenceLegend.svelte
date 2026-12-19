<script lang="ts">
  import { COPY } from '../lib/copy';

  const items = [
    { kind: 'amount', label: COPY.depot.sentenceColourAmount },
    { kind: 'fee', label: COPY.depot.sentenceColourFee },
    { kind: 'recipients', label: COPY.depot.sentenceColourRecipients },
    { kind: 'change', label: COPY.depot.sentenceColourChange },
    { kind: 'stamps', label: COPY.depot.sentenceColourStamps },
  ];
</script>

<div class="sentence-legend">
  {#each items as it (it.kind)}
    <span class="chip chip-{it.kind}">{it.label}</span>
  {/each}
</div>
