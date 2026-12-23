<script>
  import { untrack } from "svelte";
  let { initial, targeted } = $props();
  let snapshot = $state.raw(untrack(() => initial));
  let live = $state(untrack(() => initial));
  let data = $derived(targeted ? live : snapshot);
  export function update(input) {
    if (!targeted) {
      snapshot = input;
      return;
    }
    switch (input.type) {
      case "metric":
        live.online = input.online;
        break;
      case "tick":
        live.requests = input.requests;
        live.bars[input.index].height = input.height;
        break;
      case "alert":
        live.errors = input.errors;
        live.alert = input.alert;
        break;
      case "refresh":
        live = input.next;
        break;
    }
  }
</script>

<section class="traffic">
  <div class="metrics">
    <div>Requests<b>{data.requests}</b></div>
    <div>Online<b>{data.online}</b></div>
    <div>Latency<b>{data.latency} ms</b></div>
    <div>Errors<b>{data.errors}</b></div>
  </div>
  <div class="bars">
    {#each data.bars as bar (bar.id)}<i style:height={bar.height + "%"}></i>{/each}
  </div>
  {#if data.alert}<aside>High error rate</aside>{/if}
</section>
