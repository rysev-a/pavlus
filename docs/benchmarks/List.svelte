<script>
  let snapshot = $state.raw([]);
  let live = $state([]);
  let { targeted } = $props();
  let rows = $derived(targeted ? live : snapshot);
  export function apply(action) {
    switch (action.type) {
      case "insert": live = action.rows; break;
      case "edit": live[action.index].name = action.name; break;
      case "move": live.splice(action.to,0,...live.splice(action.from,1)); break;
      case "clear": live = []; break;
    }
  }
  export function replace(next) {
    snapshot = next;
  }
</script>

<ul>{#each rows as row (row.id)}<li>{row.name}</li>{/each}</ul>
