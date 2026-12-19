<script>
  let rows = $state.raw([]);
  export function replace(next) {
    rows = next;
  }
</script>

<ul>{#each rows as row (row.id)}<li>{row.name}</li>{/each}</ul>
