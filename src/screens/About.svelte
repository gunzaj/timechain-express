<script lang="ts">
  import { COPY } from '../lib/copy';
</script>

<div class="about-page">
  <div class="page-head">
    <h1>{COPY.about.title}</h1>
  </div>

  <section class="card stack">
    <p style="margin:0">{COPY.about.body1}</p>
    <p style="margin:0">{COPY.about.body2}</p>
  </section>

  <section class="card">
    <h2 style="font-size:21px">{COPY.about.privacyTitle}</h2>
    <ul>
      {#each COPY.about.privacyPoints as point (point)}
        <li>{point}</li>
      {/each}
    </ul>
  </section>

  <section class="card">
    <h2 style="font-size:21px">{COPY.about.dataTitle}</h2>
    <p style="margin:0">{COPY.about.dataBody}</p>
  </section>
</div>
