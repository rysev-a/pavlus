import { observeLabels } from "./observe-labels.ts";

// Keep docs translations and iframe layout out of the reader's application.
document.body.classList.toggle("embedded", window.self !== window.top);
observeLabels();
