/* ── Wittgenstein — Book Concept Map App ─────────────────── */

const STORAGE_KEY      = 'wittgenstein_thoughts';
const LINKS_KEY        = 'wittgenstein_links';
const YEARS_KEY        = 'wittgenstein_years';
const NODE_LABELS_KEY  = 'wittgenstein_node_labels';
const EDGE_LABELS_KEY  = 'wittgenstein_edge_labels';
const IMAGES_KEY       = 'wittgenstein_images';

let allBooks = [];
let currentBook = null;
let network = null;
let allNodes = null;
let allEdges = null;
let connectSource = null;  // node id currently being connected from

// ── Boot ────────────────────────────────────────────────────
async function init() {
  const res = await fetch('data/books.json');
  const data = await res.json();
  allBooks = data.books;
  renderBookList();
  setupThoughtPanel();
  setupPhysicsPanel();
  setupGlobalKeys();
}

// ── Book list ────────────────────────────────────────────────
function renderBookList() {
  const ul = document.getElementById('bookList');
  ul.innerHTML = '';
  allBooks.forEach(book => {
    const li = document.createElement('li');
    li.className = 'book-item';
    li.dataset.id = book.id;
    li.innerHTML = `
      <div class="book-item-title">${book.title}</div>
      <div class="book-item-meta">${book.author}${book.year ? ' · ' + book.year : ''}</div>
    `;
    li.addEventListener('click', () => selectBook(book.id));
    ul.appendChild(li);
  });
}

function selectBook(id) {
  currentBook = allBooks.find(b => b.id === id);
  if (!currentBook) return;

  document.querySelectorAll('.book-item').forEach(el => {
    el.classList.toggle('active', el.dataset.id === id);
  });

  showBookDetail(currentBook);
  document.getElementById('mapPlaceholder').classList.add('hidden');
  document.getElementById('legend').classList.remove('hidden');
  document.getElementById('thoughtPanel').classList.remove('disabled');

  exitConnectMode();
  hideNodeDetail();
  drawMap();
}

// ── Book detail sidebar ──────────────────────────────────────
function showBookDetail(book) {
  document.getElementById('detailTitle').textContent = book.title;
  document.getElementById('detailAuthor').textContent = book.author;
  document.getElementById('detailYear').textContent = book.year || '';
  document.getElementById('bookDetail').classList.remove('hidden');

  const input = document.getElementById('yearRead');
  const years = getYears();
  input.value = years[book.id] || '';

  input.oninput = () => {
    const years = getYears();
    if (input.value) years[book.id] = input.value;
    else delete years[book.id];
    saveYears(years);
  };
}

// ── Concept map ──────────────────────────────────────────────
const NODE_STYLES = {
  chapter: { color: { background: '#e8e8f0', border: '#b0b0c8', highlight: { background: '#ffffff', border: '#9090b8' } }, font: { color: '#08080e', size: 12, bold: true, face: 'Inter, sans-serif' }, shape: 'box', borderWidth: 1, borderWidthSelected: 2, shapeProperties: { borderRadius: 6 }, margin: { top: 8, bottom: 8, left: 12, right: 12 } },
  concept: { color: { background: '#e8175d', border: '#b01044', highlight: { background: '#ff2d6f', border: '#b01044' } }, font: { color: '#ffffff', size: 11, face: 'Inter, sans-serif', strokeWidth: 0 }, shape: 'box', borderWidth: 0, borderWidthSelected: 2, shapeProperties: { borderRadius: 6 }, margin: { top: 8, bottom: 8, left: 12, right: 12 } },
  theme:   { color: { background: '#00cfff', border: '#009ac4', highlight: { background: '#33daff', border: '#009ac4' } }, font: { color: '#08080e', size: 11, face: 'Inter, sans-serif', strokeWidth: 0 }, shape: 'box', borderWidth: 0, borderWidthSelected: 2, shapeProperties: { borderRadius: 6 }, margin: { top: 8, bottom: 8, left: 12, right: 12 } },
  person:  { color: { background: '#9f7aea', border: '#7c5cc4', highlight: { background: '#b899f5', border: '#7c5cc4' } }, font: { color: '#ffffff', size: 11, face: 'Inter, sans-serif', strokeWidth: 0 }, shape: 'box', borderWidth: 0, borderWidthSelected: 2, shapeProperties: { borderRadius: 6 }, margin: { top: 8, bottom: 8, left: 12, right: 12 } },
  thought: { color: { background: '#ffd166', border: '#c4a020', highlight: { background: '#ffe38a', border: '#c4a020' } }, font: { color: '#ffffff', size: 10, face: 'Inter, sans-serif', strokeWidth: 0 }, shape: 'star', size: 14, borderWidth: 0, borderWidthSelected: 2 },
};

function buildVisNodes(book) {
  const thoughts = getThoughts().filter(t => t.bookId === book.id);
  const labelOverrides = getNodeLabels()[book.id] || {};
  const nodes = book.nodes.map(n => ({
    id: n.id,
    label: labelOverrides[n.id] || n.label,
    title: n.description || '',
    group: n.type,
    ...NODE_STYLES[n.type] || NODE_STYLES.concept,
    _data: n,
  }));

  thoughts.forEach(t => {
    const label = t.text.length > 30 ? t.text.slice(0, 28) + '…' : t.text;
    nodes.push({
      id: t.id,
      label: '💭 ' + label,
      title: t.text,
      group: 'thought',
      ...NODE_STYLES.thought,
      _data: { type: 'thought', label: t.text, description: t.text },
    });
  });

  getImages().filter(img => img.bookId === book.id).forEach(img => {
    nodes.push({
      id: img.id,
      label: img.label || '',
      title: img.label || 'Image',
      shape: 'image',
      image: img.dataUrl,
      size: 48,
      borderWidth: 2,
      borderWidthSelected: 3,
      color: { border: '#3e4260', background: 'transparent', highlight: { border: '#e8175d', background: 'transparent' }, hover: { border: '#e8175d' } },
      font: { color: '#ffffff', size: 10, face: 'Inter, sans-serif', strokeWidth: 0 },
      shapeProperties: { useBorderWithImage: true, borderRadius: 0 },
      _data: { type: 'image', label: img.label || 'Image', description: '' },
    });
  });

  return nodes;
}

function buildVisEdges(book) {
  const links = getLinks().filter(l => l.bookId === book.id);
  const edgeOverrides = getEdgeLabels()[book.id] || {};
  const edges = book.edges.map((e, i) => ({
    id: `e${i}`,
    from: e.from,
    to: e.to,
    label: edgeOverrides[`e${i}`] !== undefined ? edgeOverrides[`e${i}`] : (e.label || ''),
    arrows: { to: { enabled: true, scaleFactor: 0.4 } },
    color: { color: '#252838', highlight: '#e8175d', hover: '#e8175d' },
    font: { color: '#ffffff', size: 12, align: 'middle', face: 'Inter, sans-serif', strokeWidth: 0 },
    smooth: { type: 'continuous' },
  }));

  links.forEach(l => {
    edges.push({
      id: `tl_${l.id}`,
      from: l.fromId,
      to: l.toId,
      label: l.label || '',
      dashes: true,
      color: { color: '#ffd16688', highlight: '#ffd166', hover: '#ffd166' },
      arrows: { to: { enabled: true, scaleFactor: 0.4 } },
      smooth: { type: 'curvedCW', roundness: 0.3 },
      width: 1.5,
      selectionWidth: 3,
    });
  });

  return edges;
}

function drawMap() {
  const container = document.getElementById('conceptMap');
  allNodes = new vis.DataSet(buildVisNodes(currentBook));
  allEdges = new vis.DataSet(buildVisEdges(currentBook));

  const options = {
    physics: {
      enabled: true,
      barnesHut: {
        gravitationalConstant: -2500,
        centralGravity: 0.4,
        springLength: 100,
        springConstant: 0.05,
        damping: 0.1,
        avoidOverlap: 1,
      },
      stabilization: { iterations: 500, updateInterval: 25 },
    },
    interaction: {
      hover: true,
      tooltipDelay: 150,
      zoomView: true,
      dragView: true,
    },
    nodes: {
      font: { face: '-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif' },
    },
    edges: {
      width: 1.5,
      selectionWidth: 2.5,
    },
  };

  if (network) network.destroy();
  network = new vis.Network(container, { nodes: allNodes, edges: allEdges }, options);

  // Fit view after physics settles
  network.once('stabilizationIterationsDone', () => {
    network.fit({ animation: { duration: 500, easingFunction: 'easeInOutQuad' } });
  });

  // Mouse move → draw connect line
  container.addEventListener('mousemove', onConnectMouseMove);

  // Click handler
  network.on('click', params => {
    hideContextMenu();

    if (connectSource !== null) {
      // In connect mode: click a different node to connect
      if (params.nodes.length > 0 && params.nodes[0] !== connectSource) {
        createLink(connectSource, params.nodes[0]);
      }
      exitConnectMode();
      return;
    }

    if (params.nodes.length > 0) {
      showNodeDetail(allNodes.get(params.nodes[0]));
    } else if (params.edges.length > 0) {
      hideNodeDetail();
      showEdgePopup(params.event.clientX, params.event.clientY, params.edges[0]);
    } else {
      hideNodeDetail();
    }
  });
}

function refreshMap() {
  if (!currentBook || !network) return;
  allNodes.clear();
  allEdges.clear();
  allNodes.add(buildVisNodes(currentBook));
  allEdges.add(buildVisEdges(currentBook));
}

// ── Connect mode ─────────────────────────────────────────────
function enterConnectMode(nodeId) {
  connectSource = nodeId;
  document.querySelector('.map-area').classList.add('connecting');
  document.getElementById('connectHint').classList.remove('hidden');
  hideNodeDetail();
}

function exitConnectMode() {
  if (connectSource === null) return;
  connectSource = null;
  document.querySelector('.map-area').classList.remove('connecting');
  document.getElementById('connectHint').classList.add('hidden');
  clearSvgLine();
}

function onConnectMouseMove(e) {
  if (connectSource === null || !network) return;
  const container = document.getElementById('conceptMap');
  const rect = container.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;
  const src = network.canvasToDOM(network.getPosition(connectSource));

  const svg = document.getElementById('connectOverlay');
  svg.innerHTML = `
    <defs>
      <marker id="arr" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
        <polygon points="0 0, 8 3, 0 6" fill="#ffd166" opacity="0.9"/>
      </marker>
    </defs>
    <line
      x1="${src.x}" y1="${src.y}"
      x2="${mouseX}" y2="${mouseY}"
      stroke="#ffd166" stroke-width="2" stroke-dasharray="6,4"
      opacity="0.9" marker-end="url(#arr)"
    />
  `;
}

function clearSvgLine() {
  document.getElementById('connectOverlay').innerHTML = '';
}

function setupGlobalKeys() {
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      exitConnectMode();
      hideContextMenu();
    }
  });
}

// ── Links ────────────────────────────────────────────────────
function createLink(fromId, toId) {
  const links = getLinks();
  const exists = links.some(
    l => l.bookId === currentBook.id && l.fromId === fromId && l.toId === toId
  );
  if (exists) return;
  links.push({ id: `link_${Date.now()}`, bookId: currentBook.id, fromId, toId });
  saveLinks(links);
  refreshMap();
}

function deleteLink(linkId) {
  saveLinks(getLinks().filter(l => l.id !== linkId));
  refreshMap();
}

// ── Edge popup (edit label + delete) ─────────────────────────
function showEdgePopup(x, y, edgeId) {
  const edge = allEdges.get(edgeId);
  const isUserLink = String(edgeId).startsWith('tl_');
  const popup = document.getElementById('edgePopup');
  const input = document.getElementById('edgeLabelInput');
  const deleteBtn = document.getElementById('edgeLabelDelete');

  input.value = edge ? (edge.label || '') : '';
  deleteBtn.classList.toggle('hidden', !isUserLink);

  // Position — keep inside viewport
  const pw = 240, ph = 90;
  popup.style.left = Math.min(x, window.innerWidth  - pw - 10) + 'px';
  popup.style.top  = Math.min(y, window.innerHeight - ph - 10) + 'px';
  popup.classList.remove('hidden');
  input.focus();
  input.select();

  document.getElementById('edgeLabelSave').onclick = () => {
    saveEdgeLabel(edgeId, input.value.trim());
    hideEdgePopup();
  };

  input.onkeydown = e => {
    if (e.key === 'Enter') { saveEdgeLabel(edgeId, input.value.trim()); hideEdgePopup(); }
    if (e.key === 'Escape') hideEdgePopup();
  };

  deleteBtn.onclick = () => {
    deleteLink(String(edgeId).slice(3));
    hideEdgePopup();
  };
}

function hideEdgePopup() {
  document.getElementById('edgePopup').classList.add('hidden');
}

function saveEdgeLabel(edgeId, label) {
  if (String(edgeId).startsWith('tl_')) {
    const linkId = String(edgeId).slice(3);
    saveLinks(getLinks().map(l => l.id === linkId ? { ...l, label } : l));
  } else {
    const overrides = getEdgeLabels();
    if (!overrides[currentBook.id]) overrides[currentBook.id] = {};
    overrides[currentBook.id][edgeId] = label;
    saveEdgeLabels(overrides);
  }
  refreshMap();
}

function hideContextMenu() {
  document.getElementById('contextMenu').classList.add('hidden');
}

document.addEventListener('click', e => {
  if (!e.target.closest('#edgePopup'))  hideEdgePopup();
  if (!e.target.closest('#contextMenu')) hideContextMenu();
});

// ── Node detail panel ────────────────────────────────────────
function showNodeDetail(node) {
  if (!node) return;
  const data = node._data || {};
  const type = data.type || 'concept';

  document.getElementById('nodeDetailType').textContent = type.charAt(0).toUpperCase() + type.slice(1);
  document.getElementById('nodeDetailType').className = `node-detail-type ${type}`;

  const titleEl = document.getElementById('nodeDetailTitle');
  titleEl.textContent = data.label || node.label || '';
  titleEl.contentEditable = 'true';
  titleEl.spellcheck = false;
  titleEl.onblur = () => {
    const newLabel = titleEl.textContent.trim();
    if (newLabel && newLabel !== (data.label || node.label)) {
      applyNodeLabel(node.id, type, newLabel);
    }
  };
  titleEl.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); titleEl.blur(); }
    if (e.key === 'Escape') { titleEl.textContent = data.label || node.label || ''; titleEl.blur(); }
  };

  document.getElementById('nodeDetailDesc').textContent = data.description || '';

  // Connect button
  const actionsEl = document.getElementById('nodeDetailActions');
  actionsEl.innerHTML = '';
  const btn = document.createElement('button');
  btn.className = 'connect-node-btn';
  btn.textContent = '↗ Connect to another node';
  btn.addEventListener('click', () => enterConnectMode(node.id));
  actionsEl.appendChild(btn);

  // Linked thoughts / connections
  const thoughtsEl = document.getElementById('nodeDetailThoughts');
  thoughtsEl.innerHTML = '';

  if (type === 'image') {
    // Image preview
    const imgData = getImages().find(img => img.id === node.id);
    if (imgData) {
      const preview = document.createElement('img');
      preview.src = imgData.dataUrl;
      preview.style.cssText = 'width:100%;max-height:140px;object-fit:contain;border:1px solid var(--border);margin-bottom:4px;';
      thoughtsEl.appendChild(preview);
    }
    // Outgoing links
    const outLinks = getLinks().filter(l => l.bookId === currentBook.id && l.fromId === node.id);
    outLinks.forEach(l => {
      const target = allNodes.get(l.toId);
      addChip(thoughtsEl, `→ ${escapeHtml(target ? target.label : String(l.toId))}`, () => {
        deleteLink(l.id); showNodeDetail(node);
      });
    });
    // Delete button
    const del = document.createElement('button');
    del.className = 'add-btn';
    del.style.cssText = 'background:#ff6b6b;font-size:12px;padding:6px 12px;margin-top:8px;width:100%;';
    del.textContent = 'Delete image';
    del.addEventListener('click', () => {
      saveLinks(getLinks().filter(l => l.fromId !== node.id && l.toId !== node.id));
      saveImages(getImages().filter(img => img.id !== node.id));
      refreshMap(); hideNodeDetail();
    });
    thoughtsEl.appendChild(del);

  } else if (type === 'thought') {
    // Outgoing links from this thought
    const outLinks = getLinks().filter(l => l.bookId === currentBook.id && l.fromId === node.id);
    outLinks.forEach(l => {
      const target = allNodes.get(l.toId);
      addChip(thoughtsEl, `→ ${escapeHtml(target ? target.label : String(l.toId))}`, () => {
        deleteLink(l.id);
        showNodeDetail(node);
      });
    });

    // Delete thought button
    const del = document.createElement('button');
    del.className = 'add-btn';
    del.style.cssText = 'background:#ff6b6b;font-size:12px;padding:6px 12px;margin-top:8px;width:100%;';
    del.textContent = 'Delete this thought';
    del.addEventListener('click', () => {
      saveLinks(getLinks().filter(l => l.fromId !== node.id && l.toId !== node.id));
      deleteThought(node.id);
      hideNodeDetail();
    });
    thoughtsEl.appendChild(del);
  } else {
    // Incoming thought links to this concept/chapter
    const inLinks = getLinks().filter(l => l.bookId === currentBook.id && l.toId === node.id);
    inLinks.forEach(l => {
      const thought = getThoughts().find(t => t.id === l.fromId);
      if (!thought) return;
      addChip(thoughtsEl, `💭 ${escapeHtml(thought.text)}`, () => {
        deleteLink(l.id);
        showNodeDetail(node);
      });
    });
  }

  document.getElementById('nodeDetail').classList.remove('hidden');
}

function addChip(container, text, onDelete) {
  const chip = document.createElement('div');
  chip.className = 'thought-chip';
  chip.innerHTML = `
    <span class="thought-chip-text">${text}</span>
    <button class="thought-chip-delete" title="Remove">✕</button>
  `;
  chip.querySelector('.thought-chip-delete').addEventListener('click', e => {
    e.stopPropagation();
    onDelete();
  });
  container.appendChild(chip);
}

function hideNodeDetail() {
  document.getElementById('nodeDetail').classList.add('hidden');
}

document.getElementById('closeDetail').addEventListener('click', hideNodeDetail);

// ── Thought panel ────────────────────────────────────────────
function setupPhysicsPanel() {
  document.getElementById('physicsToggle').addEventListener('click', () => {
    document.getElementById('physicsPanel').classList.toggle('hidden');
  });
  document.getElementById('physicsClose').addEventListener('click', () => {
    document.getElementById('physicsPanel').classList.add('hidden');
  });

  const sliders = [
    { id: 'slSpringLength',   valId: 'springLengthVal',   key: 'springLength',          transform: v => parseInt(v),           fmt: v => v },
    { id: 'slRepulsion',      valId: 'repulsionVal',      key: 'gravitationalConstant', transform: v => -parseInt(v),          fmt: v => v },
    { id: 'slCentralGravity', valId: 'centralGravityVal', key: 'centralGravity',        transform: v => parseInt(v) / 100,     fmt: v => (parseInt(v) / 100).toFixed(2) },
    { id: 'slSpringConstant', valId: 'springConstantVal', key: 'springConstant',        transform: v => parseInt(v) / 100,     fmt: v => (parseInt(v) / 100).toFixed(2) },
  ];

  sliders.forEach(({ id, valId, key, transform, fmt }) => {
    const el = document.getElementById(id);
    const valEl = document.getElementById(valId);
    el.addEventListener('input', () => {
      valEl.textContent = fmt(el.value);
      if (network) network.setOptions({ physics: { barnesHut: { [key]: transform(el.value) } } });
    });
  });
}

function setupThoughtPanel() {
  document.getElementById('addThought').addEventListener('click', addThought);
  document.getElementById('thoughtText').addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) addThought();
  });

  const fileInput = document.getElementById('imageFileInput');
  document.getElementById('addImageBtn').addEventListener('click', () => {
    if (!currentBook) return;
    fileInput.click();
  });
  fileInput.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file || !currentBook) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const img = {
        id: `img_${Date.now()}`,
        bookId: currentBook.id,
        dataUrl: ev.target.result,
        label: file.name.replace(/\.[^.]+$/, ''),
        createdAt: new Date().toISOString(),
      };
      saveImages([...getImages(), img]);
      refreshMap();
    };
    reader.readAsDataURL(file);
    fileInput.value = '';
  });
}

function addThought() {
  const text = document.getElementById('thoughtText').value.trim();
  if (!text || !currentBook) return;

  const thought = {
    id: `thought_${Date.now()}`,
    bookId: currentBook.id,
    text,
    createdAt: new Date().toISOString(),
  };

  const thoughts = getThoughts();
  thoughts.push(thought);
  saveThoughts(thoughts);
  document.getElementById('thoughtText').value = '';
  refreshMap();
}

function deleteThought(id) {
  saveThoughts(getThoughts().filter(t => t.id !== id));
  refreshMap();
}

// ── Node label editing ───────────────────────────────────────
function applyNodeLabel(nodeId, type, newLabel) {
  if (type === 'thought') {
    saveThoughts(getThoughts().map(t => t.id === nodeId ? { ...t, text: newLabel } : t));
  } else if (type === 'image') {
    saveImages(getImages().map(img => img.id === nodeId ? { ...img, label: newLabel } : img));
  } else {
    const overrides = getNodeLabels();
    if (!overrides[currentBook.id]) overrides[currentBook.id] = {};
    overrides[currentBook.id][nodeId] = newLabel;
    saveNodeLabels(overrides);
  }
  refreshMap();
}

// ── localStorage helpers ─────────────────────────────────────
function getThoughts() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { return []; }
}
function saveThoughts(t) { localStorage.setItem(STORAGE_KEY, JSON.stringify(t)); }

function getLinks() {
  try { return JSON.parse(localStorage.getItem(LINKS_KEY)) || []; }
  catch { return []; }
}
function saveLinks(l) { localStorage.setItem(LINKS_KEY, JSON.stringify(l)); }

function getYears() {
  try { return JSON.parse(localStorage.getItem(YEARS_KEY)) || {}; }
  catch { return {}; }
}
function saveYears(y) { localStorage.setItem(YEARS_KEY, JSON.stringify(y)); }

function getImages() {
  try { return JSON.parse(localStorage.getItem(IMAGES_KEY)) || []; }
  catch { return []; }
}
function saveImages(v) { localStorage.setItem(IMAGES_KEY, JSON.stringify(v)); }

function getNodeLabels() {
  try { return JSON.parse(localStorage.getItem(NODE_LABELS_KEY)) || {}; }
  catch { return {}; }
}
function saveNodeLabels(v) { localStorage.setItem(NODE_LABELS_KEY, JSON.stringify(v)); }

function getEdgeLabels() {
  try { return JSON.parse(localStorage.getItem(EDGE_LABELS_KEY)) || {}; }
  catch { return {}; }
}
function saveEdgeLabels(v) { localStorage.setItem(EDGE_LABELS_KEY, JSON.stringify(v)); }

// ── Misc ─────────────────────────────────────────────────────
function escapeHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── Start ─────────────────────────────────────────────────────
init();
