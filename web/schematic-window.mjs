const stylesheet = new URL('./schematic-window.css', import.meta.url).href;

export function openSchematic(svg, title, summary) {
  const popup = window.open('', '_blank');
  if (!popup) return false;
  popup.opener = null;
  const {document} = popup;
  document.title = title;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = stylesheet;
  document.head.append(style);
  const bar = document.createElement('header');
  bar.textContent = title + ' · ' + summary + ' · Scroll to zoom. Drag to pan. Double-click to fit.';
  const area = document.createElement('main');
  const drawing = document.importNode(svg, true);
  area.append(drawing);
  document.body.append(bar, area);

  let scale = 1, x = 0, y = 0, drag;
  function apply() {
    drawing.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
  }
  function fit() {
    const width = parseFloat(drawing.getAttribute('width')) || area.clientWidth;
    const height = parseFloat(drawing.getAttribute('height')) || area.clientHeight;
    scale = Math.max(.05, Math.min((area.clientWidth - 40) / width, (area.clientHeight - 40) / height, 4));
    x = Math.max(20, (area.clientWidth - width * scale) / 2);
    y = 20;
    apply();
  }
  area.addEventListener('wheel', event => {
    event.preventDefault();
    const bounds = area.getBoundingClientRect();
    const px = event.clientX - bounds.left, py = event.clientY - bounds.top;
    const nextScale = Math.max(.05, Math.min(scale * (event.deltaY < 0 ? 1.1 : 1 / 1.1), 20));
    const factor = nextScale / scale;
    x = px - (px - x) * factor;
    y = py - (py - y) * factor;
    scale = nextScale;
    apply();
  }, {passive: false});
  area.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    drag = [event.clientX - x, event.clientY - y];
    area.setPointerCapture(event.pointerId);
  });
  area.addEventListener('pointermove', event => {
    if (!drag) return;
    x = event.clientX - drag[0];
    y = event.clientY - drag[1];
    apply();
  });
  area.addEventListener('lostpointercapture', () => { drag = null; });
  area.addEventListener('dblclick', fit);
  popup.addEventListener('resize', fit);
  style.addEventListener('load', fit, {once: true});
  fit();
  return true;
}
