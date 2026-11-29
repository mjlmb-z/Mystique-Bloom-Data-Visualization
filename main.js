const MAX_SLOTS = 3;
const ROMAN = ["", "i", "ii", "iii"];

//const DEFAULT_DISTRICT = "Ahilyanagar";
const DEFAULT_DISTRICT = "Mumbai City";

const DETAILS_COLUMN = "";

const REGIONS = {
  trunk: {
    visual: "Trunk thickness",
    label: "Population",
    unit: "",
    words: ["population"],
    exclude: ["density", "urban"],
  },
  branch: {
    visual: "Branch thickness",
    label: "Area",
    unit: "sq. km",
    words: ["area"],
    exclude: [],
  },
  canopy: {
    visual: "Canopy angle",
    label: "Urban population",
    unit: "%",
    words: ["urban"],
    exclude: [],
  },
  twig: {
    visual: "Canopy lean",
    label: "Sex ratio",
    unit: "females per 1,000 males",
    words: ["sex"],
    exclude: [],
  },
  petal: {
    visual: "Petal size",
    label: "Population density",
    unit: "per sq. km",
    words: ["density"],
    exclude: [],
  },
  glow: {
    visual: "Glow intensity",
    label: "Literacy rate",
    unit: "%",
    words: ["literacy"],
    exclude: [],
  },
};

let districts = [];
let districtsAZ = [];
let galleryList = [];
let detailsMap = {};
let slots = [];
let ready = false;

const birthFrames = new Map();
const thumbs = {};

let hover = null;
let tipKey = "";
const pointer = { active: false, x: 0, y: 0, cx: 0, cy: 0 };

const $ = (selector) => document.querySelector(selector);
const keyOf = (name) =>
  String(name || "")
    .trim()
    .toLowerCase();

async function setup() {
  if (typeof loadingAnimation === "function") loadingAnimation();

  const loading = $("#loading");

  try {
    loadPalette();

    const normalizedRows = await loadCSV(
      "./Datasets/maharashtra-districts_normalised.csv",
    );

    const detailRows = await loadCSV(
      "./Datasets/maharashtra-districts_normalised_Display.csv",
    );

    checkColumns(
      normalizedRows,
      [
        "District Name",
        "Area (in sq. km)",
        "Population (Census 2011)",
        "Population Density (per sq. km)",
        "Sex Ratio",
        "Literacy Rate (%)",
        "Urban Population (%)",
      ],
      "normalised CSV",
    );

    districts = normalizedRows.map((row) => ({
      name: row["District Name"],
      area: toNumber(row["Area (in sq. km)"]),
      population: toNumber(row["Population (Census 2011)"]),
      density: toNumber(row["Population Density (per sq. km)"]),
      sexRatio: toNumber(row["Sex Ratio"]),
      literacy: toNumber(row["Literacy Rate (%)"]),
      urbanPopulation: toNumber(row["Urban Population (%)"]),
    }));

    if (districts.length === 0) {
      throw new Error("No districts were found in the normalised CSV.");
    }

    buildDetailsMap(detailRows);

    districtsAZ = [...districts].sort((a, b) => a.name.localeCompare(b.name));

    const stage = stageSize();
    createCanvas(stage.w, stage.h).parent("tree-stage");

    buildThumbnails();
    bindPointerEvents();

    $("#sort-type").addEventListener("change", updateGallery);
    $("#sort-metric").addEventListener("change", updateGallery);
    $("#district-search").addEventListener("input", updateGallery);

    slots = [
      districts.find((d) => keyOf(d.name) === keyOf(DEFAULT_DISTRICT)) ||
        districtsAZ[0],
    ];

    markBorn(slots[0]);

    renderHero();
    updateGallery();

    loading.remove();
    ready = true;
  } catch (error) {
    console.error(error);

    loading.innerHTML = `
      Could not load district data.<br><br>
      ${error.message}<br><br>
      Check that both CSV files exist inside <code>./Datasets/</code>
    `;
    loading.classList.add("error");
  }
}

function draw() {
  background(...PALETTE.bg);

  if (!ready) return;

  const slotWidth = width / slots.length;
  const fit = min(1, slotWidth / (height * 1.15));

  let best = null;

  slots.forEach((district, i) => {
    const originX = slotWidth * (i + 0.5);
    const originY = height * 0.93;

    const age = frameCount - (birthFrames.get(district.name) ?? 0);

    push();
    translate(originX, originY);
    scale(fit);

    drawLSystemTree(
      createDistrictTree(district),
      growthProgress(age),
      height * 0.16,
      {
        focus: hover && hover.slot === i ? hover.region : null,
        onSegment: pointer.active
          ? (segment) => {
              const hit = scoreSegment(segment, originX, originY, fit);

              if (hit && (!best || hit.score < best.score)) {
                best = { ...hit, slot: i };
              }
            }
          : null,
      },
    );

    pop();
  });

  hover = best ? { slot: best.slot, region: best.region } : null;
  updateTooltip(best);
}

function windowResized() {
  const stage = stageSize();
  resizeCanvas(stage.w, stage.h);
}

function stageSize() {
  const stage = $("#tree-stage");
  return { w: stage.clientWidth, h: stage.clientHeight };
}

function markBorn(district) {
  birthFrames.set(district.name, frameCount);
}

function createDistrictTree(district) {
  const v = (value) => constrain(value, 0, 1);

  return {
    axiom: "X",
    rules: {
      X: "F[+X][-X]",
      F: "F",
    },
    iterations: 6,
    params: {
      trunkThickness: map(v(district.population), 0, 1, 4, 14),
      branchThickness: map(v(district.area), 0, 1, 0.6, 0.85),
      canopyAngle: map(v(district.urbanPopulation), 0, 1, 42, 18),
      lean: map(v(district.sexRatio), 0, 1, -1.8, 1) * LEAN_STRENGTH,
      petalSize: map(v(district.density), 0, 1, 5, 15),
      glow: map(v(district.literacy), 0, 1, 0.1, 1),
      jitter: 5,
      seed: hashString(district.name),
    },
  };
}

function buildThumbnails() {
  const w = 480;
  const h = 360;
  const fit = min(1, w / (h * 1.15));

  const pg = createGraphics(w, h);
  pg.pixelDensity(1);

  districts.forEach((district) => {
    pg.clear();
    pg.background(...PALETTE.bg);

    pg.push();
    pg.translate(w / 2, h * 0.93);
    pg.scale(fit);

    drawLSystemTree(createDistrictTree(district), 1, h * 0.16, {
      pg,
      time: 0,
    });

    pg.pop();

    const canvasElement = pg.canvas || pg.elt;
    thumbs[district.name] = canvasElement.toDataURL("image/png");
  });

  pg.remove();
}

function bindPointerEvents() {
  const stage = $("#tree-stage");

  const track = (event) => {
    if (event.target.closest(".slot-btn")) {
      pointer.active = false;
      return;
    }

    const rect = stage.getBoundingClientRect();

    pointer.x = event.clientX - rect.left;
    pointer.y = event.clientY - rect.top;
    pointer.cx = event.clientX;
    pointer.cy = event.clientY;
    pointer.active = true;
  };

  stage.addEventListener("pointermove", track);
  stage.addEventListener("pointerdown", track);

  stage.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse") pointer.active = false;
  });

  document.addEventListener("pointerdown", (event) => {
    if (!stage.contains(event.target)) pointer.active = false;
  });

  window.addEventListener("scroll", () => {
    pointer.active = false;
  });
}

function scoreSegment(segment, originX, originY, fit) {
  const ax = originX + segment.x1 * fit;
  const ay = originY + segment.y1 * fit;
  const bx = originX + segment.x2 * fit;
  const by = originY + segment.y2 * fit;

  const distance = distanceToSegment(pointer.x, pointer.y, ax, ay, bx, by);
  const size = segment.thickness * fit;

  if (segment.region === "petal") {
    if (distance <= size / 2 + 6)
      return { score: distance - 6, region: "petal" };
    if (distance <= size * 1.2 + 10)
      return { score: distance + 50, region: "glow" };
    return null;
  }

  if (distance <= size / 2 + 6)
    return { score: distance, region: segment.region };
  if (distance <= size * 1.3 + 12)
    return { score: distance + 50, region: "glow" };

  return null;
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;

  let t =
    lengthSquared === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lengthSquared;
  t = Math.max(0, Math.min(1, t));

  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function updateTooltip(best) {
  const tip = $("#tooltip");

  if (!pointer.active || !best) {
    tip.classList.remove("show");
    tipKey = "";
    return;
  }

  const district = slots[best.slot];
  const info = REGIONS[best.region];
  const key = `${district.name}|${best.region}`;

  if (key !== tipKey) {
    tipKey = key;
    tip.textContent = "";

    const name = document.createElement("span");
    name.className = "tip-district";
    name.textContent = district.name;

    const head = document.createElement("div");
    head.className = "tip-head";

    const title = document.createElement("span");
    title.className = "tip-title";
    title.textContent = info.visual;

    const feature = document.createElement("span");
    feature.className = "tip-feature";
    feature.textContent = info.label;

    head.append(title, feature);

    const value = document.createElement("span");
    value.className = "tip-value";
    value.textContent = withUnit(
      findDetail(district.name, info.words, info.exclude),
      info.unit,
    );

    tip.append(name, head, value);
  }

  const gap = 16;
  const width = tip.offsetWidth;
  const height = tip.offsetHeight;

  let left = pointer.cx + gap;
  let top = pointer.cy + gap;

  if (left + width > window.innerWidth - 8) left = pointer.cx - width - gap;
  if (top + height > window.innerHeight - 8) top = pointer.cy - height - gap;

  tip.style.left = `${Math.max(8, left)}px`;
  tip.style.top = `${Math.max(8, top)}px`;
  tip.classList.add("show");
}

function withUnit(value, unit) {
  if (value === null || value === undefined || value === "") return "—";
  if (!unit || /[a-z%]/i.test(value)) return value;

  return unit === "%" ? `${value}${unit}` : `${value} ${unit}`;
}

function findDetail(name, words, exclude = []) {
  const rows = detailsMap[keyOf(name)] || [];

  const hit = rows.find((row) => {
    const label = row.label.toLowerCase();

    return (
      words.some((word) => label.includes(word)) &&
      !exclude.some((word) => label.includes(word))
    );
  });

  return hit ? hit.value : null;
}

function renderHero() {
  const count = slots.length;
  const overlay = $("#slot-overlay");
  const info = $("#hero-info");

  hover = null;

  overlay.style.setProperty("--cols", count);
  info.style.setProperty("--cols", count);
  overlay.textContent = "";
  info.textContent = "";

  slots.forEach((district, i) => {
    const slot = document.createElement("div");
    slot.className = "slot";

    const actions = document.createElement("div");
    actions.className = "slot-actions";

    if (i > 0) {
      actions.append(makeButton("−", "Remove this tree", () => removeSlot(i)));
    }

    if (i === count - 1 && count < MAX_SLOTS) {
      const hint = document.createElement("span");
      hint.className = "slot-hint";
      hint.textContent = count === 1 ? "Compare with other tree" : "";

      actions.append(hint, makeButton("+", "Add a tree to compare", addSlot));
    }

    slot.append(actions);
    overlay.append(slot);

    const column = document.createElement("div");
    column.className = "slot-info";

    const picker = document.createElement("div");
    picker.className = "picker";

    const label = document.createElement("label");
    label.htmlFor = `district-select-${i}`;
    label.textContent =
      i === 0 ? "Select district:" : `Compare district ${ROMAN[i]}:`;

    const dropdown = document.createElement("select");
    dropdown.id = `district-select-${i}`;

    districtsAZ.forEach((option) => {
      const element = document.createElement("option");
      element.value = option.name;
      element.textContent = option.name;
      element.selected = option === district;
      element.disabled = slots.some((s, j) => j !== i && s === option);
      dropdown.append(element);
    });

    dropdown.addEventListener("change", () => {
      slots[i] = districts.find((d) => d.name === dropdown.value);
      markBorn(slots[i]);
      renderHero();
    });

    picker.append(label, dropdown);

    const details = document.createElement("div");
    details.className = "slot-details";
    renderDetails(details, district.name);

    column.append(picker, details);
    info.append(column);
  });

  updateCardStates();
}

function makeButton(symbol, label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "slot-btn";
  button.textContent = symbol;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", onClick);
  return button;
}

function addSlot() {
  if (slots.length >= MAX_SLOTS) {
    showToast("You can compare a maximum of 3 trees.");
    return;
  }

  const next = districtsAZ.find((d) => !slots.includes(d));

  if (next) {
    slots.push(next);
    markBorn(next);
    renderHero();
  }
}

function removeSlot(index) {
  slots.splice(index, 1);
  renderHero();
}

function selectDistrict(district) {
  const existing = slots.indexOf(district);

  if (existing > 0) {
    slots.splice(existing, 1);
  }

  if (slots[0] !== district) {
    slots[0] = district;
    markBorn(district);
  }

  renderHero();

  $("#masthead").scrollIntoView({ behavior: "smooth" });
}

function updateGallery() {
  const sortType = $("#sort-type").value;
  const metric = $("#sort-metric").value;
  const query = keyOf($("#district-search").value);

  $("#sort-metric").disabled =
    sortType === "alphabetical" || sortType === "alphabeticalDesc";

  galleryList = districts.filter((d) => keyOf(d.name).includes(query));

  if (sortType === "alphabetical") {
    galleryList.sort((a, b) => a.name.localeCompare(b.name));
  } else if (sortType === "alphabeticalDesc") {
    galleryList.sort((b, a) => a.name.localeCompare(b.name));
  } else {
    galleryList.sort((a, b) =>
      sortType === "desc" ? b[metric] - a[metric] : a[metric] - b[metric],
    );
  }

  buildGallery();
}

function buildGallery() {
  const grid = $("#district-grid");
  grid.textContent = "";

  if (galleryList.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No district matches your search.";
    grid.append(empty);
    return;
  }

  galleryList.forEach((district) => {
    const card = document.createElement("div");
    card.className = "district-card";
    card.dataset.name = district.name;
    card.tabIndex = 0;
    card.setAttribute("role", "button");

    const thumb = document.createElement("img");
    thumb.className = "district-thumb";
    thumb.src = thumbs[district.name] || "";
    thumb.alt = `${district.name} tree`;
    thumb.loading = "lazy";

    const title = document.createElement("div");
    title.className = "district-name";
    title.textContent = district.name;

    const details = document.createElement("div");
    renderDetails(details, district.name);

    card.append(thumb, title, details);

    card.addEventListener("click", () => selectDistrict(district));
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectDistrict(district);
      }
    });

    grid.append(card);
  });

  updateCardStates();
}

function updateCardStates() {
  document.querySelectorAll(".district-card").forEach((card) => {
    const index = slots.findIndex((d) => d.name === card.dataset.name);

    card.classList.toggle("selected", index === 0);
    card.classList.toggle("compared", index > 0);
  });
}

function buildDetailsMap(rows) {
  detailsMap = {};

  if (rows.length === 0) return;

  const headers = Object.keys(rows[0]);
  const nameKey = headers.includes("District Name")
    ? "District Name"
    : headers[0];

  let columns = headers.filter((header) => header !== nameKey);

  if (DETAILS_COLUMN) {
    if (!headers.includes(DETAILS_COLUMN)) {
      throw new Error(`Column "${DETAILS_COLUMN}" not found in display CSV.`);
    }

    columns = [DETAILS_COLUMN];
  }

  const uniqueNames = new Set(rows.map((row) => keyOf(row[nameKey])));
  const longFormat = uniqueNames.size < rows.length && columns.length === 2;

  rows.forEach((row) => {
    const key = keyOf(row[nameKey]);

    if (!key) return;

    const items = detailsMap[key] || (detailsMap[key] = []);

    if (longFormat) {
      items.push({ label: row[columns[0]], value: row[columns[1]] });
      return;
    }

    columns.forEach((column) => {
      const value = row[column];

      if (!value) return;

      if (columns.length === 1) {
        value
          .split(/\r?\n/)
          .filter((line) => line.trim() !== "")
          .forEach((line) => {
            const match = line.match(/^([^:]+):\s*(.+)$/);

            items.push(
              match
                ? { label: match[1].trim(), value: match[2].trim() }
                : { label: "", value: line.trim() },
            );
          });
      } else {
        items.push({ label: column, value });
      }
    });
  });

  console.log(
    "Details loaded for",
    Object.keys(detailsMap).length,
    "districts. Sample:",
    Object.values(detailsMap)[0],
  );
}

function renderDetails(container, name) {
  container.textContent = "";
  container.style.fontStyle = "normal";

  const rows = detailsMap[keyOf(name)];

  if (!rows || rows.length === 0) {
    container.textContent = "No details available.";
    return;
  }

  rows.forEach(({ label, value }) => {
    const row = document.createElement("div");
    row.className = "detail-row";
    row.style.fontStyle = "normal";

    if (label) {
      const key = document.createElement("span");
      key.className = "detail-key";
      key.textContent = label;
      key.style.fontStyle = "normal";
      row.append(key);
    }

    const val = document.createElement("span");
    val.className = "detail-value";
    val.textContent = value;
    val.style.fontStyle = "normal";
    row.append(val);

    container.append(row);
  });
}

async function loadCSV(filePath) {
  const response = await fetch(filePath);

  if (!response.ok) {
    throw new Error(
      `Could not find ${filePath}. Server responded with ${response.status}.`,
    );
  }

  const csvText = await response.text();

  if (!csvText.trim()) {
    throw new Error(`${filePath} is empty.`);
  }

  return parseCSV(csvText);
}

function parseCSV(text) {
  const cleaned = text.replace(/^\uFEFF/, "");
  const records = [];

  let row = [];
  let cell = "";
  let insideQuotes = false;

  const endRow = () => {
    row.push(cell);
    cell = "";

    if (row.some((value) => value.trim() !== "")) records.push(row);

    row = [];
  };

  for (let i = 0; i < cleaned.length; i++) {
    const character = cleaned[i];

    if (insideQuotes) {
      if (character === '"') {
        if (cleaned[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          insideQuotes = false;
        }
      } else {
        cell += character;
      }
    } else if (character === '"') {
      insideQuotes = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && cleaned[i + 1] === "\n") i++;
      endRow();
    } else {
      cell += character;
    }
  }

  endRow();

  if (records.length < 2) {
    throw new Error(
      "The CSV file must contain a header row and at least one data row.",
    );
  }

  const seen = {};

  const headers = records[0].map((header, index) => {
    let name = header.trim() || `Column ${index + 1}`;

    if (seen[name]) {
      seen[name]++;
      name = `${name} (${seen[name]})`;
    } else {
      seen[name] = 1;
    }

    return name;
  });

  return records.slice(1).map((record) => {
    const object = {};

    headers.forEach((header, index) => {
      object[header] = (record[index] ?? "").trim();
    });

    return object;
  });
}

function checkColumns(rows, requiredColumns, fileName) {
  const missing = requiredColumns.filter((column) => !(column in rows[0]));

  if (missing.length > 0) {
    throw new Error(`Missing columns in ${fileName}: ${missing.join(", ")}`);
  }
}

function toNumber(value) {
  const number = parseFloat(value);
  return isNaN(number) ? 0 : number;
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");

  setTimeout(() => toast.classList.remove("show"), 2200);
}

function hashString(value) {
  let hash = 0;

  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) % 100000;
  }

  return hash;
}
