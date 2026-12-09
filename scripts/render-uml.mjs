import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const root = process.cwd();
const outDir = path.join(root, "docs", "requirements", "diagrams");
fs.mkdirSync(outDir, { recursive: true });

// Standard PlantUML deflate + 6-bit alphabet encoder
function encode6bit(b) {
  if (b < 10) return String.fromCharCode(48 + b);
  b -= 10;
  if (b < 26) return String.fromCharCode(65 + b);
  b -= 26;
  if (b < 26) return String.fromCharCode(97 + b);
  b -= 26;
  if (b === 0) return "-";
  if (b === 1) return "_";
  return "?";
}

function append3bytes(b1, b2, b3) {
  const c1 = b1 >> 2;
  const c2 = ((b1 & 0x3) << 4) | (b2 >> 4);
  const c3 = ((b2 & 0xf) << 2) | (b3 >> 6);
  const c4 = b3 & 0x3f;
  return (
    encode6bit(c1 & 0x3f) +
    encode6bit(c2 & 0x3f) +
    encode6bit(c3 & 0x3f) +
    encode6bit(c4 & 0x3f)
  );
}

function encodePlantUML(text) {
  const deflated = zlib.deflateRawSync(Buffer.from(text, "utf-8"), { level: 9 });
  let res = "";
  for (let i = 0; i < deflated.length; i += 3) {
    if (i + 2 === deflated.length) {
      res += append3bytes(deflated[i], deflated[i + 1], 0);
    } else if (i + 1 === deflated.length) {
      res += append3bytes(deflated[i], 0, 0);
    } else {
      res += append3bytes(deflated[i], deflated[i + 1], deflated[i + 2]);
    }
  }
  return res;
}

const sources = [
  { file: "docs/requirements/01_BRS_business_requirements.md", names: ["01_brs_as_is_activity", "02_brs_to_be_activity"] },
  { file: "docs/requirements/03_AN01_use_cases.md", names: ["03_an01_traveler_usecases", "04_an01_admin_usecases"] },
  { file: "docs/requirements/04_AN02_domain_model.md", names: ["05_an02_domain_model"] },
  { file: "docs/requirements/07_PDS_product_design.md", names: ["06_pds_booking_deposit_flow", "07_pds_72h_cancel_flow", "08_pds_booking_state_machine"] },
];

async function renderDiagram(source, format) {
  // Try Kroki POST first (clean UTF-8 Chinese support), fallback to plantuml.com GET
  try {
    const resp = await fetch(`https://kroki.io/plantuml/${format}`, {
      method: "POST",
      headers: { "Content-Type": "text/plain; charset=utf-8" },
      body: source,
    });
    if (resp.ok) {
      return Buffer.from(await resp.arrayBuffer());
    }
  } catch {
    // fallback below
  }

  const encoded = encodePlantUML(source);
  const resp = await fetch(`https://www.plantuml.com/plantuml/${format}/${encoded}`);
  if (!resp.ok) {
    throw new Error(`Render failed (${format}): HTTP ${resp.status}`);
  }
  return Buffer.from(await resp.arrayBuffer());
}

let totalRendered = 0;
for (const entry of sources) {
  const fullPath = path.join(root, entry.file);
  const md = fs.readFileSync(fullPath, "utf-8");
  const blocks = [...md.matchAll(/```plantuml\r?\n([\s\S]*?)```/g)].map((m) => m[1].trim());
  if (blocks.length !== entry.names.length) {
    throw new Error(`Expected ${entry.names.length} PlantUML blocks in ${entry.file}, found ${blocks.length}`);
  }

  for (let i = 0; i < blocks.length; i++) {
    const name = entry.names[i];
    // Inject Noto Sans CJK / Microsoft YaHei font hint for crisp Chinese rendering
    const src = blocks[i].replace(
      "@startuml",
      `@startuml\nskinparam defaultFontName "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`
    );

    const svgBuf = await renderDiagram(src, "svg");
    const svgText = svgBuf.toString("utf-8");
    if (svgText.includes("Syntax Error") || svgText.includes("Cannot find")) {
      throw new Error(`PlantUML syntax error detected in ${name}!\n${svgText.slice(0, 500)}`);
    }
    fs.writeFileSync(path.join(outDir, `${name}.svg`), svgBuf);

    const pngBuf = await renderDiagram(src, "png");
    fs.writeFileSync(path.join(outDir, `${name}.png`), pngBuf);

    console.log(`Rendered ${name}.svg (${svgBuf.length}B) & ${name}.png (${pngBuf.length}B)`);
    totalRendered++;
  }
}

console.log(`SUCCESS: Rendered all ${totalRendered} UML diagrams cleanly!`);
