// The picture: friends in a ring, an arrow for every payment owed.
(function (root) {
  'use strict';
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const short = (s, n) => [...s].length > n ? [...s].slice(0, n - 1).join('') + '…' : s;
  const f = n => n.toFixed(1);

  // people: [{id,name,net}], edges: [{from,to,amount}], money: v => text
  function draw(svg, people, edges, money, { small = false, label = '', me = '' } = {}) {
    const W = svg.clientWidth; if (!W || !people.length) return;
    const n = people.length, r = small ? 13 : n > 9 ? 17 : 23;
    const H = small ? W * .86 : Math.min(Math.max(W * .82, 290), n > 9 ? 560 : 470);
    const pad = small ? 26 : 56, rx = Math.max(W / 2 - (small ? 24 : 48), 40), ry = H / 2 - pad - (small ? 0 : 8);
    const at = {};
    people.forEach((p, i) => {
      const a = -Math.PI / 2 + (i + (n === 2 ? .5 : 0)) * 2 * Math.PI / n;
      at[p.id] = { x: W / 2 + rx * Math.cos(a), y: H / 2 + ry * Math.sin(a), up: Math.sin(a) < .01 };
    });
    const max = Math.max(1, ...edges.map(e => e.amount)), showAmt = !small && W >= 440 && edges.length <= 7, tags = [];
    let lines = '', amts = '';
    for (const e of edges) {
      const ink = !me ? 'var(--on)' : e.from === me ? 'var(--hot)' : e.to === me ? 'var(--go)' : 'var(--on)';
      const a = at[e.from], b = at[e.to]; if (!a || !b) continue;
      const cx = (a.x + b.x) / 2 * .72 + W / 2 * .28, cy = (a.y + b.y) / 2 * .72 + H / 2 * .28;
      const cut = (p, d) => { const l = Math.hypot(cx - p.x, cy - p.y) || 1; return [p.x + (cx - p.x) * d / l, p.y + (cy - p.y) * d / l, (cx - p.x) / l, (cy - p.y) / l]; };
      const w = small ? 1.5 + 1.5 * e.amount / max : 2 + 4 * e.amount / max, h = small ? 8 : 9 + w;
      const [sx, sy] = cut(a, r + 3), [tx, ty, ux, uy] = cut(b, r + 3), ex = tx + ux * h * .8, ey = ty + uy * h * .8;
      lines += `<path class="e" pathLength="1" d="M${f(sx)} ${f(sy)}Q${f(cx)} ${f(cy)} ${f(ex)} ${f(ey)}" fill="none" stroke="${ink}" stroke-width="${f(w)}"/>` +
        `<path class="h" fill="${ink}" d="M${f(tx)} ${f(ty)}L${f(tx + ux * h - uy * h * .55)} ${f(ty + uy * h + ux * h * .55)}L${f(tx + ux * h + uy * h * .55)} ${f(ty + uy * h - ux * h * .55)}Z"/>`;
      if (showAmt) {
        const text = money(e.amount), half = text.length * 4.4 + 5; if (Math.hypot(ex - sx, ey - sy) < half * 2 + 36) continue; let spot, least = Infinity;
        for (const t of [.5, .4, .6, .3, .7, .22]) {
          const x = (1 - t) ** 2 * sx + 2 * t * (1 - t) * cx + t * t * ex, y = (1 - t) ** 2 * sy + 2 * t * (1 - t) * cy + t * t * ey;
          const hit = tags.reduce((s, g) => s + Math.max(0, half + g.half - Math.abs(x - g.x)) * Math.max(0, 24 - Math.abs(y - g.y)), 0);
          if (hit < least) { least = hit; spot = { x, y, half }; if (!hit) break; }
        }
        tags.push(spot);
        amts += `<g class="amt"><rect x="${f(spot.x - half)}" y="${f(spot.y - 12)}" width="${f(half * 2)}" height="24" rx="5" fill="var(--band)"/><text x="${f(spot.x)}" y="${f(spot.y + 5)}" text-anchor="middle" font-size="16" font-weight="700">${esc(text)}</text></g>`;
      }
    }
    const nodes = people.map(p => {
      const { x, y, up } = at[p.id], fill = p.net < 0 ? 'var(--hot)' : p.net > 0 ? 'var(--go)' : 'var(--band)';
      const words = p.net < 0 ? 'owes ' + money(-p.net) : p.net > 0 ? 'gets ' + money(p.net) : 'even';
      const ini = esc(([...p.name.trim()][0] || '?').toUpperCase());
      const c = `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${fill}" stroke="var(--on)" stroke-width="${p.net ? 0 : 2}"/><text x="${f(x)}" y="${f(y + (small ? 5 : 6))}" text-anchor="middle" font-size="${small ? 14 : 18}" font-weight="700" style="fill:${p.net ? '#fff' : 'var(--on)'}">${ini}</text>`;
      if (small) return c;
      const y1 = up ? y - r - 25 : y + r + 19;
      return c + `<text x="${f(x)}" y="${f(y1)}" text-anchor="middle" font-size="16" font-weight="700">${esc(short(p.name, n > 7 ? 9 : 12))}</text><text x="${f(x)}" y="${f(y1 + 17)}" text-anchor="middle" font-size="14">${esc(words)}</text>`;
    }).join('');
    svg.setAttribute('viewBox', `0 0 ${f(W)} ${f(H)}`); svg.style.height = f(H) + 'px';
    svg.setAttribute('aria-label', label);
    svg.innerHTML = lines + nodes + amts;
  }
  root.Ring = { draw, esc };
})(self);
