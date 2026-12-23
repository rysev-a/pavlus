# Visual Programming

Pure functions on a fullscreen plot. Numbers and lists, sum and multiply,
map/filter/sort pipelines — and the Lisp program the graph is, always in
sight. An application of the pavlus framework (client only: no server, the
graph is saved in the browser).

```sh

npm install      # once, from the root of the workspace

npm run dev      # http://localhost:5191

```

## The layout

```sh
pages/         the page and its routing: the entry (main.ts), the page
               template (plot.pavlus), its styles, and the addresses of
               the exercises (routes.ts)
modules/       the logic per page; modules/plot/ is the plot page: the
               editor (state and handlers), the board it draws (canvas),
               the exercise catalogue and their step demos
components/
  ui/          buttons, inputs — pieces any page may use
  common/      pieces two pages or more share (one page so far)
core/          the pure heart, nothing of the page in it: the graph model,
               the Lisp reader, the evaluator, the codegen, slug helpers
tests/         one file per module, plus the whole-page test
```


## The idea

A graph of pure nodes: every node takes values, answers one, and never does
anything else. Because nothing hides, the plot can show every value live,
and the code panel shows the graph as the program it is:

```lisp
(define out1
  (sort (filter (lambda (x) (> x 25)) (map (lambda (x) (* x 10)) (list 6 2 8 4)))))

(define out2
  (* 7 5))
```

## The nodes

| node | takes | answers |
| --- | --- | --- |
| `Number` | — | one number (edit it in the inspector) |
| `List` | — | a list of numbers (edit the items) |
| `+ − × ÷ mod min max` | two numbers | one number |
| `map` | a list | the list, each item through a lisp call over `x` |
| `filter` | a list | the items whose test over `x` holds |
| `sort` | a list | the list, smallest first (or by a call over `a` and `b`) |
| `Out` | a number or a list | shows it — and names a `define` in the program |

The expressions are small Lisp: `(* x 10)`, `(> x 2)`, `(if (> x 0) x (- x))`,
with `+ - * / % min max abs floor ceil round sqrt pow` and the comparisons.

## The plot

- drag a node to move it; drag from an output to an input to link
- drop the link on a node to reach its first free input
- click a link to select it (the inspector tells where it goes)
- `Delete` removes the selection, `Escape` cancels, `Ctrl+Z` undoes
- drag the cloth to pan, `Shift` or `Cmd` + wheel (or a pinch) to zoom
- drags follow the pointer even over the panels and past the edges; a link lands on whatever node it is over
- everything is saved as it happens; a reload brings your graph back
