# UI components

Small pieces of interface that know nothing about the plot: buttons, inputs,
toggles, pills — the kinds of things a form is made of. A component here may
be used by any page or module.

Pavlus convention: a component is a view fragment with its own handlers (a
class extending `Component`, or a `.pavlus` template beside it). Nothing has
been split out yet — the plot page keeps its markup in one template
(`pages/plot.pavlus`); as pieces grow reusable enough, they land here.
