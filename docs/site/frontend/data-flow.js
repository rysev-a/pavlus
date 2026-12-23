import { createApp } from "@pavlus/core";
import { createRouterPlugin } from "@pavlus/client/plugins/router";
import { flowApp } from "./flow-app.ts";

// The canvas owns the clock, DOM, geometry, and the optional live capture.
function mountCanvas(dispatch) {
  const selectCall = (payload) => dispatch({ id: "seek", payload });

  // Use the playback clock for fading as well as travel. This keeps both in
  // sync through pause, seeking and speed changes.
  function smooth(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
  }
  function createPacket(overlay, id) {
    const marker = document.createElementNS(overlay.namespaceURI, "g");
    marker.id = id;
    marker.setAttribute("class", "packet");
    marker.setAttribute("aria-hidden", "true");
    marker.style.visibility = "hidden";
    marker.innerHTML =
      '<circle r="20" opacity=".18"/><circle class="moving" r="11"/>';
    overlay.append(marker);
    let tracks = [];
    function layout(routes) {
      const local = overlay.getScreenCTM().inverse();
      tracks = routes.map((route) =>
        route.map(({ path, reverse }) => ({
          path,
          reverse,
          length: path.getTotalLength(),
          transform: local.multiply(path.getScreenCTM()),
        })),
      );
    }
    function draw(index, progress) {
      const route = tracks[index];
      // Only travel on real connectors. Consecutive calls in one block have
      // no wire, and a relay through the core fades at both of its ports.
      const phase = progress * (route?.length ?? 0);
      const leg = route?.[Math.floor(phase)];
      const t = phase % 1;
      if (progress == null || !leg || !t) {
        marker.style.visibility = "hidden";
        marker.style.opacity = 0;
        return;
      }
      const { path, reverse, length, transform } = leg;
      const distance = length * (t * 0.6 + smooth(t) * 0.4);
      const point = path
        .getPointAtLength(reverse ? length - distance : distance)
        .matrixTransform(transform);
      const opacity = smooth(Math.min(t, 1 - t) / 0.24);
      const scale = Math.min(1, length / 48) * (0.35 + 0.65 * opacity);
      marker.setAttribute(
        "transform",
        `translate(${point.x} ${point.y}) scale(${scale})`,
      );
      marker.style.opacity = opacity;
      marker.style.visibility = "visible";
    }
    return { layout, draw };
  }

  // Pan the diagram without a boundary. A drag over a clickable node must
  // not also activate it when the pointer is released.
  function bindCanvas(surface, pan, zoom) {
    const pointers = new Map();
    let dragged = false;
    surface.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const r = surface.getBoundingClientRect();
        zoom(
          Math.exp(-e.deltaY * 0.002),
          e.clientX - r.left,
          e.clientY - r.top,
        );
      },
      { passive: false },
    );
    surface.addEventListener(
      "click",
      (e) => {
        if (dragged && e.detail) e.stopPropagation();
      },
      true,
    );
    surface.onpointerdown = (e) => {
      if (e.target.matches('input[type="range"]')) return;
      dragged = pointers.size > 0;
      const target = e.target.closest('button,[role="button"]') || surface;
      target.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, e);
    };
    surface.onlostpointercapture = (e) => pointers.delete(e.pointerId);
    surface.onpointermove = (e) => {
      const old = pointers.get(e.pointerId);
      if (!old) return;
      const dx = e.clientX - old.clientX,
        dy = e.clientY - old.clientY;
      if (!dragged && Math.hypot(dx, dy) < 5) return;
      dragged = true;
      pointers.set(e.pointerId, e);
      if (pointers.size === 2) {
        const other = [...pointers.values()].find((p) => p !== e);
        const dist = (p) =>
          Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
        const r = surface.getBoundingClientRect();
        zoom(
          dist(e) / (dist(old) || 1),
          other.clientX - r.left,
          other.clientY - r.top,
        );
      } else pan(dx, dy);
    };
  }

  function createFrameworkView(stageForCall, showCall, focus) {
    const panel = document.getElementById("framework");
    const sides = ["client", "server"];
    const wires = {};
    for (const side of sides) {
      const pane = document.getElementById(side + "Framework");
      const heading = pane.querySelector("h2");
      const zoom = document.createElement("button");
      zoom.dataset.label =
        "Zoom to " +
        (side === "client" ? "frontend" : "backend") +
        " framework";
      zoom.title = zoom.dataset.label;
      zoom.setAttribute("aria-pressed", "false");
      zoom.append(...heading.childNodes);
      const current = document.createElement("span");
      current.className = "currentCall";
      zoom.append(current);
      zoom.insertAdjacentHTML(
        "beforeend",
        '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M12 12L19 19M5 8h6"/><path class="vertical" d="M8 5v6"/></svg>',
      );
      zoom.onclick = () => focus(pane);
      heading.append(zoom);
      const paths = document
        .getElementById("frameworkWires")
        .content.firstElementChild.cloneNode(true);
      if (side === "server") {
        for (const path of paths.querySelectorAll("path"))
          path.setAttribute("transform", "translate(622 0) scale(-1 1)");
        for (const label of paths.querySelectorAll("text"))
          label.setAttribute("x", 622 - Number(label.getAttribute("x")));
      }
      pane.append(paths);
      for (const path of paths.querySelectorAll("path"))
        wires[side + "." + path.dataset.wire] = path;
    }
    // A single action can run repeatedly (dispatch, perform) or build an
    // effect through a helper. Keep those calls on the action that owns them.
    const actions = [];
    const blocks = panel.querySelectorAll("button[data-call]");
    for (const btn of blocks) {
      btn.onclick = () => showCall(Number(btn.dataset.call) - 1);
      const pane = btn.closest(".frameworkPane");
      const node = btn.closest(".plugin,.application,.core");
      const side = pane.id === "clientFramework" ? "client" : "server";
      const port = node.matches(".dom,.postgres")
        ? "top"
        : node.matches(".http")
          ? "http"
          : "state";
      const calls = [
        btn.dataset.call,
        ...(btn.dataset.related?.split(" ") ?? []),
      ];
      for (const n of calls)
        actions[Number(n) - 1] = { btn, pane, node, side, port };
    }
    // From one action to the next, traverse the actual plugin and message
    // wires. Only the HTTP exchange crosses the client/server boundary.
    function between(from, to) {
      if (!to || from.node === to.node) return [];
      if (from.side !== to.side)
        return [{ path: wires[from.side === "client" ? "get" : "json"] }];
      const route = [];
      if (from.node.matches(".application"))
        route.push({ path: wires[from.side + ".effects"] });
      if (from.node.matches(".plugin"))
        route.push({ path: wires[from.side + "." + from.port], reverse: true });
      if (to.node.matches(".application"))
        route.push({ path: wires[to.side + ".message"] });
      if (to.node.matches(".plugin"))
        route.push({ path: wires[to.side + "." + to.port] });
      return route;
    }
    panel.insertAdjacentHTML(
      "beforeend",
      '<svg class="traveller" aria-hidden="true"></svg>',
    );
    const packet = createPacket(
      panel.querySelector(".traveller"),
      "frameworkPacket",
    );
    let tracks;
    function layout() {
      const bridge = panel.closest(".folded") ? ".down" : ".across";
      for (const path of panel.querySelectorAll(bridge + " [data-wire]"))
        wires[path.dataset.wire] = path;
      tracks = actions.map((action, i) => between(action, actions[i + 1]));
      packet.layout(tracks);
    }
    layout();
    function select(stage, call) {
      const active = actions[call];
      for (const btn of blocks) {
        btn.classList.toggle(
          "inStage",
          stageForCall(Number(btn.dataset.call) - 1) === stage,
        );
        if (btn === active.btn) btn.setAttribute("aria-current", "step");
        else btn.removeAttribute("aria-current");
      }
      for (const label of panel.querySelectorAll(".currentCall")) {
        label.textContent = active.pane.contains(label)
          ? String(call + 1).padStart(2, "0") + " " + locations[call].name
          : "";
      }
      for (const path of panel.querySelectorAll("path.inStage"))
        path.classList.remove("inStage", "reverse");
      for (const { path, reverse } of tracks[call]) {
        path.classList.add("inStage");
        path.classList.toggle("reverse", !!reverse);
      }
      return active.pane;
    }
    return { select, layout, draw: packet.draw };
  }

  const imports = (() => {
    const root = document.getElementById("imports");
    const cards = new Map(),
      edges = [];
    const svg = (tag, attrs = {}) => {
      const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [key, value] of Object.entries(attrs))
        node.setAttribute(key, value);
      return node;
    };
    const browse = (file, line) => {
      pauseScenario();
      editor.open(file, line);
    };
    const previews = {};
    let clickBinding;
    for (const { directory, columns } of JSON.parse(
      document.getElementById("importData").textContent,
    )) {
      const pane = document.createElement("div");
      pane.className = "folderPane";
      pane.innerHTML =
        '<h2><button aria-pressed="false"><svg viewBox="0 0 24 22" fill="#eaf0ff" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M2 5Q2 3 4 3H10L13 6H20Q22 6 22 8V17Q22 19 20 19H4Q2 19 2 17ZM2 9H22"/></svg><span translate="no">applications/flow-example/</span><b translate="no">' +
        directory +
        '</b><span class="relation"><svg viewBox="0 0 32 12" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M1 6H30M24 1L30 6L24 11"/></svg>imports</span></button></h2><div class="columns"></div>';
      const zoom = pane.querySelector("h2 button");
      zoom.title = zoom.dataset.label = "Zoom to " + directory + " imports";
      zoom.onclick = () => player.focus(pane);
      const preview = document.createElement("button");
      preview.className = "sourcePreview";
      preview.translate = false;
      preview.innerHTML = "<strong></strong><code></code>";
      previews[directory] = preview;
      pane.append(preview);
      root.append(pane);
      const overlay = svg("svg", { class: "importWires" });
      const defs = svg("defs");
      for (const kind of ["plain", "active"]) {
        const marker = svg("marker", {
          id: directory + kind,
          class: kind + "Head",
          markerWidth: 9,
          markerHeight: 10,
          refX: 9,
          refY: 5,
          orient: "auto",
          markerUnits: "userSpaceOnUse",
        });
        marker.append(svg("path", { d: "M0 0L9 5L0 10Z" }));
        defs.append(marker);
      }
      overlay.append(defs);
      pane.append(overlay);
      for (const files of columns) {
        const column = document.createElement("div");
        column.className = "fileColumn";
        pane.querySelector(".columns").append(column);
        for (const { file, symbols } of files) {
          const card = document.createElement("div");
          card.className = "fileCard";
          card.dataset.file = file;
          const title = document.createElement("button");
          title.className = "fileTitle";
          title.translate = false;
          title.title = file;
          const template = file.endsWith(".pavlus");
          if (template) clickBinding = [file, symbols[0].first];
          title.innerHTML = template
            ? '<span class="template">PV</span>'
            : "<span>TS</span>";
          title.append(file.split("/").pop());
          title.onclick = () => browse(file, 1);
          card.append(title);
          for (const { name, first, last, excerpt } of symbols) {
            const btn = document.createElement("button");
            const range = document.createElement("small");
            range.textContent = first === last ? first : first + "–" + last;
            btn.dataset.first = first;
            btn.dataset.last = last;
            btn.title = file + " · " + name + " · " + range.textContent;
            const snippet = document.createElement("code");
            snippet.innerHTML = excerpt;
            btn.append(name, range, snippet);
            btn.onclick = () => browse(file, first);
            card.append(btn);
          }
          cards.set(file, card);
          column.append(card);
        }
      }
      for (const { file, imports } of columns.flat()) {
        for (const { target, line } of imports) {
          const label =
            file.split("/").pop() +
            " imports " +
            target.split("/").pop() +
            " · line " +
            line;
          const edge = svg("g", {
            class: "edge",
            role: "button",
            tabindex: 0,
            "aria-label": label,
            "data-from": file,
            "data-to": target,
          });
          const title = svg("title");
          title.textContent = label;
          const curve = svg("path", { class: "curve" });
          const hit = svg("path", { class: "hit" });
          edge.append(title, curve, hit);
          edge.onclick = () => browse(file, line);
          edge.onkeydown = (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              edge.onclick();
            }
          };
          overlay.append(edge);
          edges.push({ edge, curve, hit, directory, file, target });
        }
      }
    }
    // HTTP crosses the directory boundary. Resolve both ends from the same
    // trace as the editor, independently of the local import declarations.
    const bridge = document.getElementById("apiBridge");
    const request = document.getElementById("apiRequest");
    root.append(bridge);
    const packet = createPacket(bridge, "filePacket");
    // Prefer a traced statement inside a function over the enclosing range.
    const symbol = (card, line) =>
      Array.from(card.querySelectorAll("[data-first]")).findLast(
        (btn) => btn.dataset.first <= line && line <= btn.dataset.last,
      );
    let stops, frames;
    function connect(locations, { method, path }) {
      const named = (name) => locations.find((item) => item.name === name);
      const route = named("Route table");
      // Record the initiating application symbol for framework calls and keep
      // the opposite pane at its last handoff, even when seeking backwards.
      const binding = { file: clickBinding[0], line: clickBinding[1] };
      let client = binding,
        server = route,
        owner = binding,
        backend = false;
      frames = locations.map((location) => {
        if (location.name === "onRequest") {
          backend = true;
          owner = route;
        }
        if (location.name === "Decode response") {
          backend = false;
          owner = named("loaded");
        }
        if (cards.has(location.file)) owner = location;
        if (backend) server = location;
        else client = location;
        return { client, server, owner, backend, name: location.name };
      });
      stops = Object.fromEntries(
        locations
          .filter((item) => cards.has(item.file))
          .map(({ name, file, line }) => [name, symbol(cards.get(file), line)]),
      );
      const label = "Projects.load() → " + method + " " + path + " → routes.ts";
      request.setAttribute("aria-label", label);
      request.querySelector("title").textContent = label;
      request.querySelector(".method").textContent = method;
      request.querySelector(".endpoint").textContent = path;
      request.onclick = () => selectCall(locations.indexOf(route));
      request.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          request.onclick();
        }
      };
      layout();
    }
    // Anchor the track to a symbol row on the left or right edge of its file.
    function port(name, side) {
      const row = stops[name],
        card = row.closest(".fileCard"),
        pane = card.closest(".folderPane");
      const x =
        pane.offsetLeft +
        card.offsetLeft +
        (side === "right" ? card.offsetWidth : 0);
      const y =
        pane.offsetTop +
        card.offsetTop +
        card.clientTop +
        row.offsetTop +
        row.offsetHeight / 2;
      return { x, y };
    }
    function layoutRequest() {
      if (!stops) return;
      const left = stops.load.closest(".folderPane"),
        right = stops["Route table"].closest(".folderPane");
      const { x, y } = port("load", "right");
      const { x: u, y: v } = port("Route table", "left");
      const folded = left.offsetTop !== right.offsetTop;
      const midX = root.offsetWidth / 2;
      const midY = (left.offsetHeight + right.offsetTop) / 2;
      const d = folded
        ? `M${x} ${y} h6 q12 0 12 12 V${midY - 14} q0 14 -14 14 H16 q-22 0 -22 20 V${v - 12} Q-6 ${v} ${u} ${v}`
        : `M${x} ${y} C${midX} ${y} ${midX} ${v} ${u} ${v}`;
      for (const path of request.querySelectorAll("path"))
        path.setAttribute("d", d);
      for (const text of request.querySelectorAll("text")) {
        text.setAttribute("x", midX);
        const method = text.classList.contains("method");
        text.setAttribute(
          "y",
          method
            ? (folded ? midY : Math.min(y, v)) - 14
            : (folded ? midY : Math.max(y, v)) + 24,
        );
      }

      // The request and reply share the same import and HTTP wires. Local
      // work, such as reading rows in projects.ts, stays inside its card.
      const wireTo = (file) => edges.find((edge) => edge.target === file).curve;
      const inbound = (name) =>
        wireTo(stops[name].closest(".fileCard").dataset.file);
      const template = wireTo(clickBinding[0]);
      const component = inbound("load");
      const route = inbound("Route table");
      const app = inbound("Application");
      const handler = inbound("projects.list");
      const api = request.querySelector(".curve");
      const transfers = {
        "Click listener": { path: template, reverse: true },
        toHandler: { path: component },
        "HTTP plugin": { path: api },
        "Route table": { path: route, reverse: true },
        "Invoke handler": { path: app },
        Application: { path: handler },
        "projects.listed": { path: handler, reverse: true },
        "httpEffector.json": { path: app, reverse: true },
        "Perform response": { path: route },
        respond: { path: api, reverse: true },
        "DomPlugin.update": { path: component, reverse: true },
        "Perform DOM update": { path: template },
      };
      packet.layout(
        frames.map(({ name }) => (transfers[name] ? [transfers[name]] : [])),
      );
    }
    // Work in unscaled coordinates so the paths stay attached at any zoom.
    function layout() {
      for (const { file, target, curve, hit } of edges) {
        const from = cards.get(file),
          to = cards.get(target);
        let path;
        if (from.parentElement === to.parentElement) {
          const x = from.offsetLeft + from.offsetWidth / 2;
          path =
            "M" +
            x +
            " " +
            from.offsetTop +
            " V" +
            (to.offsetTop + to.offsetHeight + 2);
        } else {
          const x = from.offsetLeft + from.offsetWidth,
            y = from.offsetTop + from.offsetHeight / 2;
          const u = to.offsetLeft - 2,
            v = to.offsetTop + to.offsetHeight / 2;
          const bend = (u - x) * 0.55;
          path =
            "M" +
            x +
            " " +
            y +
            "C" +
            (x + bend) +
            " " +
            y +
            " " +
            (u - bend) +
            " " +
            v +
            " " +
            u +
            " " +
            v;
        }
        curve.setAttribute("d", path);
        hit.setAttribute("d", path);
      }
      layoutRequest();
    }
    function preview(directory, file, line, current) {
      const box = previews[directory];
      box.classList.toggle("current", current);
      const label =
        file.replace("applications/flow-example/", "") + " · " + line;
      if (box.title === label) return;
      box.title = label;
      box.querySelector("strong").textContent = label;
      box.querySelector("code").innerHTML = editor.excerpt(file, line);
      const active = box.querySelector(".active");
      if (active.scrollWidth > active.clientWidth)
        active.classList.add("compact");
      box.onclick = () => browse(file, line);
    }
    function follow(call, template) {
      const { client, server, owner, backend } = frames[call];
      if (template) preview("frontend", ...clickBinding, true);
      else preview("frontend", client.file, client.line, !backend);
      preview("backend", server.file, server.line, backend);
      select(owner.file, owner.line);
    }
    function select(file, line) {
      for (const [path, card] of cards) {
        card.classList.toggle("selected", path === file);
        card.querySelector("[aria-current]")?.removeAttribute("aria-current");
        if (path === file)
          symbol(card, line)?.setAttribute("aria-current", "location");
      }
      for (const item of edges) {
        const active = file === item.file || file === item.target;
        item.edge.classList.toggle("connected", active);
        item.curve.setAttribute(
          "marker-end",
          "url(#" + item.directory + (active ? "active" : "plain") + ")",
        );
      }
    }
    function markRequest(stage) {
      bridge.classList.toggle("active", stage === 1 || stage === 2);
    }
    return {
      layout,
      select,
      follow,
      clickBinding,
      connect,
      markRequest,
      draw: packet.draw,
    };
  })();

  const player = (() => {
    const get = (id) => document.getElementById(id);
    const root = get("player");
    const speed = get("speed");
    function showSpeed() {
      const label = speed.valueAsNumber + "×";
      get("speedValue").value = label;
      speed.setAttribute("aria-valuetext", label);
    }
    speed.oninput = showSpeed;
    showSpeed();
    const packet = createPacket(get("machines"), "packet");
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    // Follow the system preference until the viewer chooses a mode here.
    const motion = get("motion");
    const motionKey = "pavlus.flow.motion";
    let preference = null;
    try {
      preference = localStorage.getItem(motionKey);
    } catch {}
    function syncMotion() {
      const enabled =
        preference === null ? !reduce.matches : preference === "on";
      root.classList.toggle("animate", enabled);
      motion.setAttribute("aria-pressed", enabled);
      motion.title = enabled
        ? "Turn off moving circles and icon highlights"
        : "Animate the request on all three layers";
    }
    syncMotion();
    motion.onclick = () => {
      preference = root.classList.contains("animate") ? "off" : "on";
      try {
        localStorage.setItem(motionKey, preference);
      } catch {}
      syncMotion();
      draw();
    };
    const machines = ["web", "engine", "node", "db"].map(get);
    // Each runtime arrow is a shortcut to a call within a longer phase.
    // [Phase name, call on the arrow, final call in the phase]
    const stages = [
      ["Click button", 1, 1],
      ["Fetch projects", 5, 8],
      ["Route request", 23, 23],
      ["Query PostgreSQL", 25, 25],
      ["Reply with JSON", 29, 32],
      ["Update state", 45, 47],
      ["Paint list", 48, 48],
    ];
    // Calls are zero-based in the player. The diagram and trace use one-based labels.
    const startOf = (i) => (i === 0 ? 0 : stages[i - 1][2]);
    const stageForCall = (call) => stages.findIndex((stage) => stage[2] > call);
    const isReply = (call) => call + 1 >= stages[3][1];
    const jump = (i) => selectCall(stages[i][1] - 1);
    const framework = createFrameworkView(stageForCall, selectCall, focus);
    const track = get("timeline");
    const run = get("run");
    let call = 0,
      index = 0,
      progress = 0,
      running = false,
      lastTime,
      animation;
    let rowCount = 2,
      patchCount = 1,
      live = false;
    const links = [];
    const scene = get("scene");
    const world = get("sceneWorld");
    let dx = 0,
      dy = 0,
      magnification = 1,
      base = 1,
      focused = null;
    function moveScene(x, y) {
      dx = x;
      dy = y;
      world.style.transform =
        "translate(" +
        x +
        "px," +
        y +
        "px) scale(" +
        base * magnification +
        ")";
      root.style.backgroundPosition = x + "px " + y + "px";
      get("sceneScale").textContent = Math.round(magnification * 100) + "%";
    }
    const hud = get("hud");
    const graph = get("imports");
    const graphZoom = get("focusImports");
    let top = 0,
      homeHeight = 0,
      framing = "home";
    const centerY = () => top + (scene.clientHeight - top) / 2;
    function setFocus(pane) {
      if (focused === pane) return;
      for (const element of [focused, pane]) {
        if (!element) continue;
        const zoom =
          element === graph ? graphZoom : element.querySelector("h2 button");
        zoom.setAttribute("aria-pressed", element === pane);
        zoom.title =
          element === pane ? "Return to the request" : zoom.dataset.label;
      }
      focused = pane;
    }
    function fitScene(mode = "fit") {
      setFocus(null);
      framing = mode;
      const height = mode === "home" ? homeHeight : world.offsetHeight;
      const scale = Math.min(
        (scene.clientWidth - 18) / world.offsetWidth,
        Math.max(1, scene.clientHeight - top - 18) / height,
      );
      magnification = scale / base;
      moveScene(
        (scene.clientWidth - world.offsetWidth * scale) / 2,
        centerY() - (height * scale) / 2,
      );
    }
    function focus(pane) {
      if (focused === pane) return fitScene("home");
      zoomTo(pane);
    }
    function zoomTo(pane) {
      setFocus(pane);
      const scale = Math.min(
        (scene.clientWidth - 24) / pane.offsetWidth,
        Math.max(1, scene.clientHeight - top - 24) / pane.offsetHeight,
      );
      magnification = scale / base;
      let x = pane.offsetWidth / 2,
        y = pane.offsetHeight / 2;
      for (let node = pane; node !== world; node = node.offsetParent) {
        x += node.offsetLeft;
        y += node.offsetTop;
      }
      moveScene(scene.clientWidth / 2 - x * scale, centerY() - y * scale);
    }
    graphZoom.dataset.label = graphZoom.title;
    graphZoom.onclick = () => focus(graph);
    function scaleScene(factor, x = scene.clientWidth / 2, y = centerY()) {
      setFocus(null);
      framing = "free";
      const ratio =
        Math.max(0.15, Math.min(18, magnification * factor)) / magnification;
      magnification *= ratio;
      moveScene(x - (x - dx) * ratio, y - (y - dy) * ratio);
    }
    get("sceneOut").onclick = () => scaleScene(0.8);
    get("sceneIn").onclick = () => scaleScene(1.25);
    get("sceneFit").onclick = () => fitScene();
    get("sceneScale").onclick = () => fitScene("home");
    bindCanvas(
      scene,
      (x, y) => {
        setFocus(null);
        framing = "free";
        moveScene(dx + x, dy + y);
      },
      scaleScene,
    );

    const svg = (tag, attrs = {}) => {
      const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      return el;
    };
    // Opposite lanes carry requests and replies. Mobile folds the server and
    // database below the browser and connects the two rows vertically.
    const layout = () => {
      const small = world.classList.contains("folded");
      get("machines").setAttribute(
        "viewBox",
        small ? "0 0 634 678" : "0 0 1360 302",
      );
      // Match the column edges of the framework and file panels. The server
      // and database occupy the same width as the browser and client together.
      const positions = small
        ? [
            [145, 151],
            [477, 151],
            [490, 527],
            [152, 527],
          ]
        : [
            [145, 151],
            [477, 151],
            [870, 151],
            [1208, 151],
          ];
      machines.forEach((g, i) =>
        g.setAttribute("transform", "translate(" + positions[i] + ")"),
      );
      const lanes = small
        ? [
            [259, 127, 390, 127],
            [485, 292, 485, 385],
            [392, 503, 261, 503],
            [261, 556, 392, 556],
            [450, 385, 450, 292],
            [390, 180, 259, 180],
          ]
        : [
            [259, 127, 390, 127],
            [564, 127, 772, 127],
            [968, 127, 1108, 127],
            [1108, 180, 968, 180],
            [772, 180, 564, 180],
            [390, 180, 259, 180],
          ];
      const labels = [
        "load",
        "GET /projects",
        "SELECT",
        rowCount + (rowCount === 1 ? " row" : " rows"),
        "200 JSON",
        patchCount + (patchCount === 1 ? " patch" : " patches"),
      ];
      get("links").replaceChildren();
      links.length = 0;
      stages.forEach((_, i) => {
        const color = i < 3 ? "#2958cf" : "#007765";
        const link = svg("g", {
          class: "link",
          color,
          role: "button",
          tabindex: 0,
          "data-stage": i,
          "aria-label": stages[i][0],
        });
        const [x, y, u, v] = lanes[i] || [0, 0, 0, 0];
        if (i < 6)
          link.append(
            svg("path", {
              class: "wire",
              d: "M" + x + " " + y + "L" + u + " " + v,
              stroke: color,
              "marker-end": i < 3 ? "url(#sendHead)" : "url(#receiveHead)",
            }),
          );
        const label = svg("text", { y: 5 });
        label.textContent = labels[i] || "";
        const caption = svg("g");
        caption.append(label);
        link.append(caption);
        get("links").append(link);
        const maxWidth = i === 6 ? 0 : x === u ? 128 : Math.abs(u - x) - 38;
        if (label.getComputedTextLength() > maxWidth) {
          label.setAttribute("textLength", maxWidth);
          label.setAttribute("lengthAdjust", "spacingAndGlyphs");
        }
        const width = label.getComputedTextLength() + 32;
        let cx = (x + u) / 2 - width / 2,
          cy = (y + v) / 2 + (i < 3 ? -23 : 25);
        if (x === u) {
          cx = i === 1 ? x + 6 : x - 9 - width;
          cy = (y + v) / 2;
        }
        if (i === 6) {
          cx = positions[0][0] - 98;
          cy = 40;
        }
        caption.setAttribute("transform", "translate(" + cx + " " + cy + ")");
        label.setAttribute("x", width / 2 + 16);
        const badge = svg("text", { x: 12, y: 5, class: "badge" });
        badge.textContent = String(stages[i][1]).padStart(2, "0");
        caption.append(
          svg("rect", {
            x: 0,
            y: -11,
            width: 25,
            height: 22,
            rx: 6,
            class: "stepBadge",
            fill: i < 3 ? "#dfebff" : "#cff2ea",
          }),
          badge,
        );
        caption.append(
          svg("rect", {
            x: -3,
            y: -14,
            width: width + 6,
            height: 28,
            fill: "transparent",
          }),
        );
        link.onclick = () => jump(i);
        link.onkeydown = (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            jump(i);
          }
        };
        links.push(link);
      });
      packet.layout(
        links.map((link) => {
          const path = link.querySelector(".wire");
          return path ? [{ path }] : [];
        }),
      );
      highlight();
    };
    function highlight() {
      machines.forEach((m, i) =>
        m.classList.toggle("active", i === Math.min(index, 6 - index)),
      );
      links.forEach((link, i) => link.classList.toggle("active", i === index));
    }
    function showStage(template = false) {
      index = stageForCall(call);
      root.classList.toggle("returning", isReply(call));
      highlight();
      const pane = framework.select(index, call);
      imports.markRequest(index);
      // A heading zoom follows the selected framework. Free panning and wheel
      // zoom release that focus so the user's own framing survives each step.
      if (focused?.classList.contains("frameworkPane") && focused !== pane)
        zoomTo(pane);
      followRuntime(stages[index][0], call, template);
      const painted = call === locations.length - 1;
      get("chipLabel").textContent = painted
        ? "ready"
        : [
            "JavaScript",
            "load()",
            "waiting",
            "waiting",
            "waiting",
            "loaded()",
            "paint()",
          ][index];
      get("nodeLabel").textContent = [
        "Ready",
        "Ready",
        "Route → SQL",
        "Waiting",
        "Send JSON",
        "Ready",
        "Ready",
      ][index];
      get("loadState").style.display = painted ? "none" : "";
      get("resultState").style.display = painted && !live ? "" : "none";
      get("liveResult").style.display = painted && live ? "" : "none";
      get("cursor").style.display = call === 0 ? "" : "none";
      get("uiAction").textContent = call === 0 ? "Load projects" : "Loading…";
      draw();
    }
    function draw() {
      const moving =
        root.classList.contains("animate") &&
        (running || progress > 0) &&
        progress < 1;
      // Each machine processes its calls internally, then hands off on the
      // last call in its phase. Let the glow subside as the circle emerges.
      const sending = call + 1 === stages[index][2];
      const elapsed = call - startOf(index) + progress;
      const light =
        smooth(elapsed / 0.4) * (sending ? 1 - smooth(progress / 0.4) : 1);
      const pulse =
        light * (0.72 + 0.28 * Math.cos((elapsed - 0.4) * Math.PI * 0.8));
      get("machines").style.setProperty("--pulse", moving ? pulse : 0);
      packet.draw(index, moving && sending ? progress : null);
      framework.draw(call, moving ? progress : null);
      imports.draw(call, moving ? progress : null);
      if (call === 0)
        get("cursor").setAttribute(
          "transform",
          moving && progress > 0.04 && progress < 0.45
            ? "translate(-6 -8)"
            : "translate(0 0)",
        );
      const position = call + (moving ? progress : 0);
      track.style.setProperty(
        "--position",
        Math.min(100, (position * 100) / (locations.length - 1)) + "%",
      );
    }
    function setPlaying(value) {
      running = value;
      run.classList.toggle("playing", value);
      run.querySelector("span").textContent = value ? "Pause" : "Play";
      run.title = value ? "Pause playback (Space)" : "Play (Space)";
    }
    function pause() {
      if (!running) return;
      setPlaying(false);
      cancelAnimationFrame(animation);
    }
    function tick(time) {
      progress += (Math.max(0, time - lastTime) * speed.valueAsNumber) / 1200;
      lastTime = time;
      if (progress >= 1) {
        const advance = Math.min(
          Math.floor(progress),
          locations.length - 1 - call,
        );
        call += advance;
        progress = Math.min(1, progress - advance);
        showStage();
        if (progress === 1) {
          pause();
          return;
        }
      } else draw();
      animation = requestAnimationFrame(tick);
    }
    function seek(i, template = false) {
      pause();
      call = Math.max(0, Math.min(i, locations.length - 1));
      progress = 0;
      showStage(template);
    }
    function play(start) {
      if (start !== undefined) seek(start);
      else if (call === 0 && progress === 0) showStage();
      setPlaying(true);
      lastTime = performance.now();
      animation = requestAnimationFrame(tick);
    }
    machines.forEach((machine, i) => {
      machine.onclick = (e) => {
        if (get("liveProjects").contains(e.target)) return;
        if (i === 0) dispatch({ id: "restart" });
        else jump(index >= 3 ? 6 - i : i);
      };
      machine.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          machine.onclick(e);
        }
      };
    });
    function load(payloads, isLive) {
      const text = payloads.ui[1].visibleProjects;
      live = isLive;
      get("contextId").textContent = payloads.query[1].ctx.rid;
      rowCount = text.length;
      patchCount = payloads.patches[1].length;
      root
        .querySelectorAll("#resultState text")
        .forEach((el, i) => (el.textContent = text[i] ?? ""));
      layout();
    }
    // Keep the machines, both frameworks and their connectors in one coordinate
    // system. Recompute the fit only when the viewport changes, never on a step.
    let previousWidth = 0,
      previousHeight = 0;
    function resize() {
      const w = scene.clientWidth,
        h = scene.clientHeight;
      const inset = Math.min(h * 0.6, hud.offsetTop + hud.offsetHeight + 6);
      if (
        !w ||
        !h ||
        (w === previousWidth && h === previousHeight && inset === top)
      )
        return;
      const oldCenter = (previousHeight + top) / 2;
      top = inset;
      root.style.setProperty("--panel-top", top + 6 + "px");
      const folded = w < 570 && w < h;
      const reflow = folded !== world.classList.contains("folded");
      const oldBase = base;
      if (reflow) {
        world.classList.toggle("folded", folded);
        layout();
        framework.layout();
        framework.select(index, call);
      }
      imports.layout();
      draw();
      // Give the runtime a legible opening scale. On shorter screens the
      // import graph continues below the fold. Fit always frames every layer.
      const available = Math.max(1, h - top - 18);
      // On phones start with the controls and the first row of machines.
      const rail = get("rail");
      homeHeight = folded
        ? rail.offsetTop + rail.offsetHeight + 306
        : available / world.offsetHeight < 0.42
          ? graph.offsetTop + 60
          : world.offsetHeight;
      base = Math.min((w - 18) / world.offsetWidth, available / homeHeight);
      if (focused) zoomTo(focused);
      else if (!previousWidth || reflow || framing !== "free")
        fitScene(framing === "fit" ? "fit" : "home");
      else
        moveScene(
          w / 2 + ((dx - previousWidth / 2) * base) / oldBase,
          centerY() + ((dy - oldCenter) * base) / oldBase,
        );
      previousWidth = w;
      previousHeight = h;
    }
    function init(payloads) {
      load(payloads, false);
      seek(0, true);
      resize();
      // Resizing redraws the timeline and needs the trace and import graph.
      const observer = new ResizeObserver(resize);
      observer.observe(scene);
      observer.observe(hud);
      reduce.addEventListener("change", () => {
        syncMotion();
        draw();
      });
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) pause();
      });
    }
    return {
      init,
      pause,
      play,
      load,
      seek,
      resize,
      focus,
      step: (delta) => seek(call + delta),
      get playing() {
        return running;
      },
      get finished() {
        return call === locations.length - 1;
      },
    };
  })();

  const editor = (() => {
    // The bundler syntax-highlights and escapes a fixed list of source files.
    // Request data never enters the HTML renderer.
    const files = JSON.parse(
      document.getElementById("sourceBundle").textContent,
    );
    const tree = document.getElementById("fileTree");
    const code = document.getElementById("sourceCode");
    const labels = new Map();
    const directories = new Map();
    const scrollToRow = (pane, child, center) => {
      const y =
        child.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      if (center || y < 0 || y + child.offsetHeight > pane.clientHeight)
        pane.scrollTop += y - (pane.clientHeight - child.offsetHeight) / 2;
    };
    for (const file of Object.keys(files)) {
      const parts = file.split("/");
      const name = parts.pop();
      let parent = tree,
        key = "";
      for (const part of parts) {
        key += "/" + part;
        if (!directories.has(key)) {
          const folder = document.createElement("details");
          folder.translate = false;
          const summary = document.createElement("summary");
          summary.innerHTML =
            '<svg viewBox="0 0 18 15" aria-hidden="true"><path d="M1 1h6l2 2h8v11H1z"/></svg>';
          summary.append(part);
          folder.append(summary);
          parent.append(folder);
          directories.set(key, folder);
        }
        parent = directories.get(key);
      }
      const label = document.createElement("button");
      const kind = document.createElement("span");
      kind.className = "kind";
      kind.textContent = name.endsWith(".pavlus")
        ? "PV"
        : name.split(".").pop().toUpperCase();
      label.title = file;
      label.append(kind, name);
      parent.append(label);
      labels.set(file, label);
      label.onclick = () => {
        pauseScenario();
        open(file);
      };
    }
    // The call can span several syntax tokens. Highlight a range so the
    // editor keeps its original token colors and selectable source text.
    function highlightCall(row, text) {
      if (!CSS.highlights || !text) return;
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      walker.currentNode = row.querySelector("i");
      let start = row.textContent.indexOf(
        text,
        walker.currentNode.textContent.length,
      );
      if (start < 0) return;
      const range = document.createRange();
      let end = start + text.length;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (start >= 0 && start < node.length) range.setStart(node, start);
        if (end <= node.length) {
          range.setEnd(node, end);
          CSS.highlights.set("callsite", new Highlight(range));
          const bounds = range.getBoundingClientRect();
          const viewport = code.getBoundingClientRect();
          if (bounds.right > viewport.right)
            code.scrollLeft = Math.max(
              0,
              bounds.left - viewport.left - row.firstChild.offsetWidth - 18,
            );
          return;
        }
        start -= node.length;
        end -= node.length;
      }
    }
    let opened, active, location, selectedLine, statement, frame, template;
    function open(file, line) {
      const label = labels.get(file);
      for (
        let folder = label.parentElement;
        folder !== tree;
        folder = folder.parentElement
      )
        folder.open = true;
      if (opened !== file) {
        labels.get(opened)?.classList.remove("selected");
        label.classList.add("selected");
        document.getElementById("openedFile").textContent = file;
        document.getElementById("openedFile").title = file;
        const lines = document.createElement("div");
        lines.innerHTML = files[file]
          .split("\n")
          .map(
            (source, i) =>
              '<span class="line"><i>' + (i + 1) + "</i>" + source + "</span>",
          )
          .join("");
        code.replaceChildren(lines);
        code.scrollTop = code.scrollLeft = 0;
        opened = file;
      }
      CSS.highlights?.delete("callsite");
      code.querySelector(".active")?.classList.remove("active");
      const number = line || (active === file && location);
      document.getElementById("lineNumber").textContent = number
        ? "Ln " + number
        : "";
      selectedLine = number;
      if (active === file && location === number)
        imports.follow(frame, template);
      else imports.select(file, number);
      if (number) {
        const row = code.firstChild.children[number - 1];
        row.classList.add("active");
        code.scrollLeft = 0;
        scrollToRow(code, row, true);
        if (active === file && location === number)
          highlightCall(row, statement);
      }
      scrollToRow(tree, label, false);
      tree.scrollLeft = Math.max(
        0,
        label.offsetLeft + label.offsetWidth - tree.clientWidth,
      );
    }
    function follow(file, line, fragment, call, binding = false) {
      frame = call;
      template = binding;
      labels.get(active)?.classList.remove("active");
      active = file;
      location = line;
      statement = fragment;
      labels.get(active).classList.add("active");
      open(file, line);
    }
    function excerpt(file, line) {
      const lines = files[file].trimEnd().split("\n");
      const first = Math.max(0, Math.min(line - 2, lines.length - 3));
      const part = lines.slice(first, first + 3);
      const indent = Math.min(
        ...part.filter((s) => s.trim()).map((s) => s.search(/\S/)),
      );
      return part
        .map((source, i) => {
          const n = first + i + 1;
          return (
            '<span class="line' +
            (n === line ? " active" : "") +
            '"><i>' +
            n +
            "</i>" +
            source.slice(indent) +
            "</span>"
          );
        })
        .join("");
    }
    return {
      open,
      follow,
      excerpt,
      refresh: () => opened && open(opened, selectedLine),
    };
  })();

  const button = (id) => document.getElementById(id);
  const { locations, ...sample } = JSON.parse(button("callData").textContent);
  let { calls, payloads } = sample;
  const picker = button("traceCall");
  locations.forEach(({ name, file }, i) => {
    picker.add(
      new Option(
        String(i + 1).padStart(2, "0") +
          "  " +
          name +
          " · " +
          file.split("/").pop(),
        i,
      ),
    );
  });
  const timeline = button("runtimeSteps");
  timeline.max = locations.length;
  timeline.onpointerdown = pauseScenario;
  timeline.oninput = () => selectCall(timeline.valueAsNumber - 1);
  picker.onpointerdown = pauseScenario;
  picker.onchange = () => selectCall(Number(picker.value));
  const panels = Array.from(document.querySelectorAll(".jsonPanels section"));
  const tabs = button("dataTabs");
  for (const [i, panel] of panels.entries()) {
    const tab = document.createElement("button");
    tab.textContent = panel.querySelector("h3").textContent;
    tab.onclick = () =>
      panels.forEach((section, j) => {
        section.classList.toggle("visible", j === i);
        tabs.children[j].setAttribute("aria-pressed", j === i);
      });
    tabs.append(tab);
  }
  tabs.firstElementChild.click();

  // Keep the JSON copyable and render live strings, including project names,
  // strictly as text. Only tokens get a span, punctuation stays untouched.
  function showJson(box, value) {
    const source = JSON.stringify(value, null, 2);
    const content = document.createDocumentFragment();
    let end = 0;
    for (const match of source.matchAll(
      /"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/g,
    )) {
      const token = match[0];
      content.append(source.slice(end, match.index));
      end = match.index + token.length;
      const span = document.createElement("span");
      const kind =
        token[0] === '"'
          ? source[end] === ":"
            ? "key"
            : "str"
          : /^[-\d]/.test(token)
            ? "num"
            : "kw";
      span.className = "tk-" + kind;
      span.textContent = token;
      content.append(span);
    }
    content.append(source.slice(end));
    box.replaceChildren(content);
    box.scrollTop = box.scrollLeft = 0;
  }
  function followRuntime(stage, index, template) {
    const { name, file, line } = locations[index];
    timeline.valueAsNumber = index + 1;
    timeline.setAttribute(
      "aria-valuetext",
      index + 1 + " of " + locations.length + " · " + name,
    );
    button("stepName").textContent = name;
    button("counter").textContent = index + 1 + " / " + locations.length;
    const [statement, description, context, out] = calls[index];
    const input = payloads[index ? calls[index - 1][3] : "click"];
    const output = payloads[out];
    picker.selectedIndex = index;
    button("inspectedName").textContent = stage;
    picker.title = picker.selectedOptions[0].text + " — " + description;
    button("action").textContent = description;
    const values = [input[1], context, output[1]];
    panels.forEach((panel, i) =>
      showJson(panel.querySelector("code"), values[i]),
    );
    if (template)
      editor.follow(...imports.clickBinding, "@click=load", index, true);
    else editor.follow(file, line, statement, index);
  }
  function pauseScenario() {
    dispatch({ id: "pause" });
  }
  const statusText = button("requestMode");
  const live = !!document.querySelector('script[src="/frontend/scenario.ts"]');
  let captured = false;
  if (live) {
    statusText.textContent = "Connecting…";
    button("run").disabled = true;
    document.addEventListener("flow:ready", () => {
      statusText.textContent = "Ready · GET /projects";
      statusText.title = "Press Play to capture a fresh request";
      button("run").disabled = false;
    });
  } else if (location.protocol === "file:") {
    const link = document.createElement("a");
    link.href = "http://127.0.0.1:5194/flow.html" + location.hash;
    link.textContent = "Live app ↗";
    link.title = "Start with npm run dev -w flow-example";
    statusText.replaceChildren("Sample · ", link);
  }
  async function runScenario(start = 0) {
    const run = button("run");
    if (run.disabled) return;
    player.pause();
    run.disabled = true;
    try {
      if (live) {
        statusText.textContent = "Querying…";
        const trace = await window.runProjects();
        calls = trace.calls;
        payloads = trace.payloads;
        player.load(payloads, true);
        captured = true;
        statusText.textContent = "Live · " + payloads.query[1].ctx.rid;
        statusText.title = "GET /projects · Captured request";
        statusText.className = "live";
      }
      player.play(start);
    } catch (error) {
      statusText.className = "error";
      statusText.textContent = "Request failed";
      statusText.title = error.message;
    } finally {
      run.disabled = false;
    }
  }
  function togglePlayback() {
    if (!button("run").disabled)
      dispatch({
        id: "toggle",
        payload: {
          playing: player.playing,
          finished: player.finished,
          capture: live && !captured,
          position: timeline.valueAsNumber - 1,
        },
      });
  }
  button("run").onclick = togglePlayback;
  const desk = button("desk");
  function resized() {
    player.resize();
    editor.refresh();
  }
  function syncScreen() {
    const full =
      !!document.fullscreenElement || desk.classList.contains("expanded");
    button("full").setAttribute("aria-pressed", full);
    button("full").title = full ? "Exit fullscreen" : "Fullscreen canvas";
    button("full").setAttribute("aria-label", button("full").title);
    requestAnimationFrame(resized);
  }
  button("full").onclick = async () => {
    if (document.fullscreenElement) return document.exitFullscreen();
    if (desk.classList.contains("expanded")) desk.classList.remove("expanded");
    else
      try {
        await desk.requestFullscreen();
      } catch {
        desk.classList.add("expanded");
      }
    syncScreen();
  };
  document.addEventListener("fullscreenchange", syncScreen);
  window.onresize = resized;
  window.onkeydown = (e) => {
    if (
      e.defaultPrevented ||
      e.target.tagName === "SELECT" ||
      button("run").disabled
    )
      return;
    if (e.key === "Escape") {
      if (desk.classList.contains("expanded")) {
        desk.classList.remove("expanded");
        syncScreen();
      }
    }
    if (
      !e.target.matches('input[type="range"]') &&
      (e.key === "ArrowLeft" || e.key === "ArrowRight")
    ) {
      e.preventDefault();
      dispatch({ id: "step", payload: e.key === "ArrowLeft" ? -1 : 1 });
    }
    if (e.key === " " && !e.repeat && !tabs.contains(e.target)) {
      e.preventDefault();
      togglePlayback();
    }
  };
  imports.connect(locations, payloads.http[1]);
  player.init(payloads);

  return ({ type, value }) => {
    switch (type) {
      case "imports":
        button("focusImports").click();
        break;
      case "pause":
        player.pause();
        break;
      case "play":
        player.play();
        break;
      case "capture":
        runScenario(value);
        break;
      case "step":
        player.step(value);
        break;
      case "seek":
        player.seek(value);
        break;
    }
  };
}
let handle;
createApp({
  init: { id: "start" },
  app: flowApp,
  plugins: {
    router: createRouterPlugin(),
    canvas: {
      init(dispatch) {
        handle = mountCanvas(dispatch);
      },
      handle(effect) {
        handle(effect);
      },
    },
  },
});
