/* Prüfbarer Schritt-Typ contextmap: Context Map verbinden.
 * Die App zeichnet Kontexte (Kästen im Raster) und ihre Beziehungen (Linien) aus Daten. Jede Beziehung hat an
 * ihrer Mitte einen nummerierten Knopf. Antippen öffnet darunter die Auswahl: Muster (ACL, Conformist …) und
 * Richtung (wer ist Upstream). Gleichrangige Muster (Partnership, Shared Kernel, Separate Ways) haben keine
 * Richtung. Auswertung pro Beziehung mit Zeichen und Begründung; die Karte zeigt danach die Lösung. */
(function () {
  'use strict';
  const LA = window.LA;
  const { h } = LA;

  /** Beziehungsmuster nach Evans/Vernon. sym = gleichrangig, ohne Upstream/Downstream */
  const PATTERNS = {
    partnership: { label: 'Partnership', short: 'P', sym: true },
    'shared-kernel': { label: 'Shared Kernel', short: 'SK', sym: true },
    'customer-supplier': { label: 'Customer/Supplier', short: 'C/S' },
    conformist: { label: 'Conformist', short: 'CF' },
    acl: { label: 'Anticorruption Layer', short: 'ACL' },
    ohs: { label: 'Open Host Service + Published Language', short: 'OHS/PL' },
    'separate-ways': { label: 'Separate Ways', short: 'SW', sym: true },
  };
  LA.contextPatterns = PATTERNS;

  // Raster in viewBox-Einheiten: zwei Spalten passen gut aufs Handy, drei gehen noch
  const W = 184, H = 68, GX = 124, GY = 112, PAD = 16;

  const accepted = (link) => [].concat(link.pattern);

  /** Geometrie aus den Daten: Kastenpositionen, Linien (an den Kastenrändern abgeschnitten) und Mitten */
  function layout(step) {
    const cols = Math.max(...step.contexts.map((c) => c.col)) + 1;
    const rows = Math.max(...step.contexts.map((c) => c.row)) + 1;
    const vw = PAD * 2 + cols * W + (cols - 1) * GX;
    const vh = PAD * 2 + rows * H + (rows - 1) * GY;
    const box = {};
    step.contexts.forEach((c) => {
      const x = PAD + c.col * (W + GX), y = PAD + c.row * (H + GY);
      box[c.id] = { ...c, x, y, cx: x + W / 2, cy: y + H / 2 };
    });
    const edge = (from, to, gap) => {
      const dx = to.cx - from.cx, dy = to.cy - from.cy;
      const t = Math.min(dx ? W / 2 / Math.abs(dx) : Infinity, dy ? H / 2 / Math.abs(dy) : Infinity);
      const len = Math.hypot(dx, dy) || 1;
      return { x: from.cx + dx * t + (dx / len) * gap, y: from.cy + dy * t + (dy / len) * gap };
    };
    const links = step.links.map((l) => {
      const a = box[l.a], b = box[l.b];
      const pa = edge(a, b, 4), pb = edge(b, a, 4);
      return { a, b, pa, pb, mx: (pa.x + pb.x) / 2, my: (pa.y + pb.y) / 2 };
    });
    return { vw, vh, box, links };
  }

  const r1 = (n) => Math.round(n * 10) / 10;

  /** Kleines Kästchen „U“ bzw. „D“ genau auf dem Kastenrand – weit weg vom Knopf in der Linienmitte */
  function udMark(p, q, letter) {
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const x = p.x - ((q.x - p.x) / len) * 4, y = p.y - ((q.y - p.y) / len) * 4;
    return `<rect x="${r1(x - 12)}" y="${r1(y - 12)}" width="24" height="24" class="f-text"/>` +
      `<text x="${r1(x)}" y="${r1(y + 6)}" class="f-surface t-mid t-bold cm-ud">${letter}</text>`;
  }

  function svgOf(step, geo, state, active) {
    const parts = [], marks = []; // Marken nach den Kästen zeichnen, sonst verdeckt der Kasten sie
    geo.links.forEach((g, i) => {
      const cls = i === active ? 's-accent' : 's-text';
      parts.push(`<line x1="${r1(g.pa.x)}" y1="${r1(g.pa.y)}" x2="${r1(g.pb.x)}" y2="${r1(g.pb.y)}" class="${cls}" stroke-width="${i === active ? 4 : 2}"/>`);
      const s = state[i];
      if (s.up && !(s.pattern && PATTERNS[s.pattern].sym)) {
        const upA = s.up === step.links[i].a;
        marks.push(udMark(g.pa, g.pb, upA ? 'U' : 'D'), udMark(g.pb, g.pa, upA ? 'D' : 'U'));
      }
    });
    Object.values(geo.box).forEach((b) => {
      const fill = b.tone ? `f-soft${b.tone}` : 'f-surface';
      parts.push(`<rect x="${b.x}" y="${b.y}" width="${W}" height="${H}" class="${fill} s-text" stroke-width="2"/>`);
      const lines = [LA.escapeHtml(b.label)].concat(b.sub ? [LA.escapeHtml(b.sub)] : []);
      if (lines.length === 1) parts.push(`<text x="${b.cx}" y="${b.cy + 6}" class="f-text t-mid t-bold cm-label">${lines[0]}</text>`);
      else {
        parts.push(`<text x="${b.cx}" y="${b.cy - 3}" class="f-text t-mid t-bold cm-label">${lines[0]}</text>`);
        parts.push(`<text x="${b.cx}" y="${b.cy + 19}" class="f-muted t-mid cm-sub">${lines[1]}</text>`);
      }
    });
    return `<svg viewBox="0 0 ${geo.vw} ${geo.vh}" role="img" aria-label="Context Map">${parts.join('')}${marks.join('')}</svg>`;
  }

  LA.defineStep('contextmap', {
    mode: 'check',
    label: 'Context Map',
    render(step, ctx) {
      const geo = layout(step);
      const name = (id) => geo.box[id].label;
      const options = (step.options || Object.keys(PATTERNS)).filter((k) => PATTERNS[k]);
      const state = step.links.map(() => ({ pattern: null, up: null }));
      const done = (s) => !!s.pattern && (PATTERNS[s.pattern].sym || !!s.up);
      let active = -1;
      let locked = false;

      const art = h('div', { class: 'cm-art' });
      const badges = step.links.map((l, i) => {
        const g = geo.links[i];
        const b = h('button', {
          class: 'cm-badge', type: 'button',
          style: { left: (g.mx / geo.vw) * 100 + '%', top: (g.my / geo.vh) * 100 + '%' },
          onclick: () => open(i),
        });
        return b;
      });
      const panel = h('div', { class: 'cm-panel muted' }, 'Tippe auf eine nummerierte Beziehung in der Karte.');
      const status = h('div', { class: 'game-status', 'aria-live': 'polite' });
      const notesEl = h('div', { class: 'cm-notes' });

      function paint() {
        art.innerHTML = svgOf(step, geo, state, active);
        badges.forEach((b, i) => {
          const s = state[i];
          if (b.classList.contains('correct') || b.classList.contains('wrong')) return;
          b.classList.toggle('active', i === active);
          b.classList.toggle('set', done(s));
          b.setAttribute('aria-label', `Beziehung ${i + 1}: ${name(step.links[i].a)} und ${name(step.links[i].b)}` +
            (s.pattern ? `, gewählt: ${PATTERNS[s.pattern].label}` : ', noch offen'));
          b.replaceChildren(...[h('span', { class: 'cm-num' }, String(i + 1)), s.pattern ? h('span', { class: 'cm-short' }, PATTERNS[s.pattern].short) : null].filter(Boolean));
        });
        const n = state.filter(done).length;
        status.textContent = `${n} / ${state.length} Beziehungen bestimmt`;
        ctx.ready(n === state.length);
      }

      function choice(label, on, fn, extra) {
        return h('button', { class: 'option cm-opt' + (on ? ' selected' : ''), type: 'button', 'aria-pressed': String(on), onclick: fn, ...extra },
          h('span', { class: 'opt-text' }, label));
      }

      function open(i) {
        if (locked) return;
        active = i;
        const l = step.links[i], s = state[i];
        const sym = s.pattern && PATTERNS[s.pattern].sym;
        panel.className = 'cm-panel';
        panel.replaceChildren(
          h('div', { class: 'hs-title' }, h('span', { class: 'hs-num' }, i + 1), `${name(l.a)} – ${name(l.b)}`),
          h('div', { class: 'cm-group-label', id: `cm-p-${i}` }, 'Muster'),
          h('div', { class: 'cm-group', role: 'group', 'aria-labelledby': `cm-p-${i}` },
            options.map((k) => choice(PATTERNS[k].label, s.pattern === k, () => set(i, { pattern: k })))),
          h('div', { class: 'cm-group-label', id: `cm-d-${i}` }, 'Richtung'),
          sym
            ? h('p', { class: 'cm-sym' }, 'Gleichrangig – bei diesem Muster gibt es kein Upstream und Downstream.')
            : h('div', { class: 'cm-group cm-dir', role: 'group', 'aria-labelledby': `cm-d-${i}` },
              [l.a, l.b].map((id) => choice(`${name(id)} ist Upstream`, s.up === id, () => set(i, { up: id })))));
        paint();
        LA.fx.sound.tap();
      }

      function set(i, patch) {
        if (locked) return;
        const was = done(state[i]);
        Object.assign(state[i], patch);
        const now = done(state[i]);
        const next = state.findIndex((s, k) => k !== i && !done(s));
        // Gerade fertig geworden: zur nächsten offenen Beziehung weiter, sonst Auswahl neu zeichnen
        if (!was && now && next >= 0) {
          paint();
          LA.fx.sound.tap();
          setTimeout(() => !locked && open(next), 250);
        } else open(i);
      }

      paint();
      return {
        el: h('div', { class: 'step step-contextmap' },
          LA.ui.stepHead(step, ctx, { kicker: 'Bestimme Muster und Richtung jeder Beziehung', text: step.prompt }),
          status,
          h('div', { class: 'cm-wrap' }, h('div', { class: 'cm-inner' }, art, badges)),
          step.caption ? h('div', { class: 'fig-caption', html: LA.mdi(step.caption) }) : null,
          panel,
          notesEl),
        check() {
          locked = true;
          active = -1;
          let right = 0;
          // Karte zeigt jetzt die Lösung: richtige Richtung, richtiges Muster
          const solution = step.links.map((l) => ({ pattern: accepted(l)[0], up: l.up || null }));
          art.innerHTML = svgOf(step, geo, solution, -1);
          panel.replaceChildren();
          panel.className = 'cm-panel cm-done';
          step.links.forEach((l, i) => {
            const s = state[i];
            const okP = accepted(l).includes(s.pattern);
            const okD = PATTERNS[accepted(l)[0]].sym || s.up === l.up;
            const ok = okP && okD;
            if (ok) right++;
            const sol = PATTERNS[accepted(l)[0]];
            const b = badges[i];
            b.disabled = true;
            b.classList.remove('active', 'set');
            b.classList.add(ok ? 'correct' : 'wrong');
            b.replaceChildren(h('span', { class: 'cm-num' }, LA.icon(ok ? 'check' : 'x')), h('span', { class: 'cm-short' }, sol.short));
            const solText = sol.label + (sol.sym ? ', gleichrangig' : `, ${name(l.up)} ist Upstream`);
            const mine = s.pattern ? PATTERNS[s.pattern].label + (PATTERNS[s.pattern].sym ? '' : `, ${name(s.up)} Upstream`) : '–';
            notesEl.appendChild(h('div', { class: 'cm-note ' + (ok ? 'ok' : 'no') },
              h('div', { class: 'cm-note-head' }, LA.icon(ok ? 'check' : 'x'),
                h('strong', null, `${i + 1} · ${name(l.a)} – ${name(l.b)}: `), ok ? 'richtig' : 'nicht ganz'),
              h('p', { html: `<strong>Lösung:</strong> ${LA.escapeHtml(solText)}` + (ok ? '' : ` · <span class="muted">deine Wahl: ${LA.escapeHtml(mine)}${okP && !okD ? ' (Richtung vertauscht)' : ''}</span>`) }),
              l.why ? h('p', { class: 'cm-why', html: LA.mdi(l.why) }) : null));
          });
          return { correct: right === step.links.length, score: right / step.links.length };
        },
        key(e) {
          const n = parseInt(e.key, 10);
          if (!locked && n >= 1 && n <= badges.length) return open(n - 1), true;
          return false;
        },
      };
    },
  });
})();
