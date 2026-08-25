import React, { useState, useRef, useCallback, useEffect } from "react";
import { Camera, Upload, Save } from "lucide-react";

/* ---------- Color Math ---------- */

function rgbToHex(r, g, b) {
  return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h, s, l = (max + min) / 2;
  if (max === min) { h = s = 0; }
  else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4;
    }
    h /= 6;
  }
  return [h * 360, s * 100, l * 100];
}

function hslToRgb(h, s, l) {
  h /= 360; s /= 100; l /= 100;
  let r, g, b;
  if (s === 0) { r = g = b = l; }
  else {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

const NAMED_COLORS = [
  ["Crimson Red", 220, 20, 60], ["Fire Engine Red", 206, 32, 41], ["Maroon", 128, 0, 0],
  ["Coral", 255, 127, 80], ["Terracotta", 204, 78, 46], ["Burnt Orange", 191, 87, 0],
  ["Amber", 255, 191, 0], ["Gold", 212, 175, 55], ["Mustard", 255, 219, 88],
  ["Olive", 128, 128, 0], ["Forest Green", 34, 139, 34], ["Emerald", 80, 200, 120],
  ["Sage Green", 158, 175, 148], ["Mint", 152, 255, 152], ["Teal", 0, 128, 128],
  ["Turquoise", 64, 224, 208], ["Sky Blue", 135, 206, 235], ["Royal Blue", 65, 105, 225],
  ["Navy Blue", 0, 0, 128], ["Cobalt Blue", 0, 71, 171], ["Indigo", 75, 0, 130],
  ["Violet", 143, 0, 255], ["Lavender", 181, 126, 220], ["Plum", 142, 69, 133],
  ["Magenta", 255, 0, 255], ["Rose Pink", 255, 102, 170], ["Blush Pink", 222, 93, 131],
  ["Chocolate Brown", 92, 51, 23], ["Tan", 210, 180, 140], ["Beige", 222, 202, 173],
  ["Charcoal", 54, 54, 54], ["Slate Gray", 112, 128, 144], ["Silver", 192, 192, 192],
  ["Ivory", 255, 255, 240], ["Black", 10, 10, 10], ["White", 250, 250, 250],
];

function nearestColorName(r, g, b) {
  let best = null, bestDist = Infinity;
  for (const [name, nr, ng, nb] of NAMED_COLORS) {
    const d = (r - nr) ** 2 + (g - ng) ** 2 + (b - nb) ** 2;
    if (d < bestDist) { bestDist = d; best = name; }
  }
  return best;
}

function colorFamily(h, s, l) {
  if (l < 12) return "Black / Near-black";
  if (l > 92 && s < 12) return "White / Near-white";
  if (s < 12) return "Gray / Neutral";
  if (h < 15 || h >= 345) return "Red";
  if (h < 45) return "Orange";
  if (h < 65) return "Yellow";
  if (h < 170) return "Green";
  if (h < 200) return "Cyan/Teal";
  if (h < 255) return "Blue";
  if (h < 290) return "Purple/Violet";
  if (h < 345) return "Pink/Magenta";
  return "Other";
}

function extractPalette(imgData, k = 6) {
  const buckets = new Map();
  const data = imgData.data;
  const step = 4 * 6;
  for (let i = 0; i < data.length; i += step) {
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    if (a < 128) continue;
    const key = [Math.round(r / 24), Math.round(g / 24), Math.round(b / 24)].join(",");
    const entry = buckets.get(key);
    if (entry) { entry.count++; entry.r += r; entry.g += g; entry.b += b; }
    else buckets.set(key, { count: 1, r, g, b });
  }
  const arr = Array.from(buckets.values()).map((e) => ({
    r: Math.round(e.r / e.count), g: Math.round(e.g / e.count), b: Math.round(e.b / e.count), count: e.count,
  }));
  arr.sort((a, b) => b.count - a.count);
  const out = [];
  for (const c of arr) {
    if (out.some((o) => (o.r - c.r) ** 2 + (o.g - c.g) ** 2 + (o.b - c.b) ** 2 < 900)) continue;
    out.push(c);
    if (out.length >= k) break;
  }
  return out;
}

function buildShadeLadder(baseH, baseS) {
  const lightnessSteps = [
    { label: "Palest", l: 88 },
    { label: "Light", l: 72 },
    { label: "Base", l: 52 },
    { label: "Deep", l: 34 },
    { label: "Darkest", l: 18 },
  ];
  return lightnessSteps.map((step) => {
    const s = Math.max(15, baseS * (1 - Math.abs(step.l - 50) / 140));
    const [r, g, b] = hslToRgb(baseH, s, step.l);
    const hex = rgbToHex(r, g, b);
    const name = nearestColorName(r, g, b);
    const intensity = step.l >= 55 ? "Light" : "Dark";
    const shineScore = (s / 100) * (1 - Math.abs(step.l - 50) / 100);
    const shine = shineScore > 0.45 ? "High" : shineScore > 0.22 ? "Medium" : "Low";
    const smoothness = s > 55 ? "High" : s > 30 ? "Medium" : "Low";
    const finish = shine === "High" ? "Glossy finish" : shine === "Medium" ? "Satin finish" : "Matte finish";
    const texture = shine === "High" ? "Glossy" : smoothness === "High" ? "Smooth" : step.l < 30 ? "Matte" : "Grainy";
    return {
      shade: `${step.label} ${name}`, hex, rgb: [r, g, b], h: baseH, s, l: step.l,
      intensity, texture, smoothness, shine, finish,
    };
  });
}

/* ---------- UI App ---------- */

export default function App() {
  const [image, setImage] = useState(null);
  const [dominant, setDominant] = useState(null);
  const [palette, setPalette] = useState([]);
  const [shades, setShades] = useState([]);
  const [tab, setTab] = useState("scan");
  const [saved, setSaved] = useState([]);
  const [toast, setToast] = useState("");
  const fileInputRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    const res = localStorage.getItem("saved-shades");
    if (res) {
      try { setSaved(JSON.parse(res)); } catch (e) {}
    }
  }, []);

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(""), 2200); };

  const handleFile = useCallback((file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const url = e.target.result;
      setImage(url);
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current;
        const ctx = canvas.getContext("2d");
        const scale = Math.min(1, 260 / Math.max(img.width, img.height));
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const pal = extractPalette(data, 6);
        setPalette(pal);
        if (pal.length > 0) {
          const dom = pal[0];
          const [h, s, l] = rgbToHsl(dom.r, dom.g, dom.b);
          const hex = rgbToHex(dom.r, dom.g, dom.b);
          const name = nearestColorName(dom.r, dom.g, dom.b);
          const family = colorFamily(h, s, l);
          setDominant({ r: dom.r, g: dom.g, b: dom.b, h, s, l, hex, name, family });
          setShades(buildShadeLadder(h, s));
          setTab("analyze");
        }
      };
      img.src = url;
    };
    reader.readAsDataURL(file);
  }, []);

  const saveShade = (shade) => {
    if (saved.some((s) => s.hex === shade.hex)) { showToast("Already saved"); return; }
    const next = [{ ...shade, savedAt: Date.now() }, ...saved].slice(0, 60);
    setSaved(next);
    localStorage.setItem("saved-shades", JSON.stringify(next));
    showToast(`Saved ${shade.shade}`);
  };

  const accent = dominant ? dominant.hex : "#5B6CFF";
  const accentSoft = dominant ? `hsl(${dominant.h},${Math.min(dominant.s, 60)}%,94%)` : "#EEF0FF";
  const accentDeep = dominant ? `hsl(${dominant.h},${Math.min(dominant.s + 10, 70)}%,28%)` : "#333B8F";

  return (
    <div style={{
      fontFamily: "'Inter', system-ui, sans-serif", maxWidth: 420, margin: "20px auto", minHeight: 720,
      background: "#121214", borderRadius: 28, overflow: "hidden", position: "relative", color: "#F4F2ED",
      boxShadow: "0 20px 60px rgba(0,0,0,0.35)", border: "1px solid #232326",
    }}>
      <canvas ref={canvasRef} style={{ display: "none" }} />

      {toast && (
        <div style={{
          position: "absolute", top: 12, left: "50%", transform: "translateX(-50%)", zIndex: 99,
          background: "#2A2A2E", color: "#FFF", padding: "8px 16px", borderRadius: 20, fontSize: 12,
          boxShadow: "0 4px 12px rgba(0,0,0,0.5)",
        }}>{toast}</div>
      )}

      {/* Header */}
      <div style={{
        padding: "22px 20px 16px", background: "linear-gradient(160deg, #17171A 0%, #121214 60%)",
        borderBottom: "1px solid #232326", display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <div>
          <div style={{ fontSize: 11, letterSpacing: 2, color: "#8B8A92", fontWeight: 600 }}>SHADESENSE</div>
          <div style={{ fontSize: 19, fontWeight: 700, marginTop: 2 }}>Color Shade Analyzer</div>
        </div>
        <div style={{
          width: 36, height: 36, borderRadius: 12, background: accent, border: "2px solid #2A2A2E"
        }} />
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 4, padding: "10px 14px 0", borderBottom: "1px solid #232326" }}>
        {["scan", "analyze", "saved"].map((t) => (
          <button key={t} onClick={() => setTab(t)}
            disabled={t !== "scan" && !dominant && t !== "saved"}
            style={{
              flex: 1, background: "none", border: "none", padding: "8px 4px 12px",
              color: tab === t ? "#F4F2ED" : "#6A6A72", fontSize: 13, fontWeight: 600,
              borderBottom: tab === t ? `2px solid ${accent}` : "2px solid transparent",
              cursor: (t !== "scan" && !dominant && t !== "saved") ? "not-allowed" : "pointer",
              opacity: (t !== "scan" && !dominant && t !== "saved") ? 0.35 : 1, textTransform: "capitalize",
            }}>{t}</button>
        ))}
      </div>

      <div style={{ padding: 18 }}>
        {tab === "scan" && (
          <div>
            <div style={{
              borderRadius: 20, background: "#18181B", border: "1px dashed #333338",
              padding: image ? 0 : "44px 20px", textAlign: "center", overflow: "hidden",
            }}>
              {image ? (
                <img src={image} alt="captured" style={{ width: "100%", display: "block", maxHeight: 260, objectFit: "cover" }} />
              ) : (
                <>
                  <div style={{
                    width: 64, height: 64, borderRadius: "50%", background: accentSoft, margin: "0 auto 16px",
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <Camera size={26} color={accentDeep} />
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>Scan a color</div>
                  <div style={{ fontSize: 12.5, color: "#8B8A92" }}>Upload an image to extract shades</div>
                </>
              )}
            </div>

            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button onClick={() => fileInputRef.current.click()} style={{
                flex: 1, background: accent, border: "none", borderRadius: 14, padding: "14px",
                color: "#111", fontWeight: 700, fontSize: 13.5, display: "flex", alignItems: "center",
                justifyContent: "center", gap: 8, cursor: "pointer",
              }}>
                <Upload size={17} /> Select Image
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" style={{ display: "none" }}
                onChange={(e) => handleFile(e.target.files[0])} />
            </div>
          </div>
        )}

        {tab === "analyze" && dominant && (
          <div>
            <div style={{
              borderRadius: 18, padding: 18, background: `linear-gradient(135deg, ${dominant.hex}, #000 220%)`,
              border: "1px solid #2A2A2E", marginBottom: 16,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 700 }}>{dominant.name}</div>
                  <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>{dominant.family}</div>
                </div>
                <button onClick={() => saveShade({ shade: dominant.name, hex: dominant.hex, rgb: [dominant.r, dominant.g, dominant.b] })}
                  style={{
                    background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.25)", borderRadius: 10,
                    padding: "7px 10px", color: "#fff", display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer",
                  }}><Save size={13} /> Save</button>
              </div>
              <div style={{ display: "flex", gap: 14, marginTop: 16, fontSize: 12 }}>
                <div><div style={{ opacity: 0.7, fontSize: 10 }}>HEX</div>{dominant.hex}</div>
                <div><div style={{ opacity: 0.7, fontSize: 10 }}>RGB</div>{dominant.r},{dominant.g},{dominant.b}</div>
              </div>
            </div>

            <div style={{ fontSize: 12, fontWeight: 600, color: "#9C9BA3", marginBottom: 8 }}>SHADE ANALYSIS</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {shades.map((s, i) => (
                <div key={i} style={{ background: "#18181B", border: "1px solid #232326", borderRadius: 14, padding: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ width: 30, height: 30, borderRadius: 8, background: s.hex, flexShrink: 0 }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>{s.shade}</div>
                      <div style={{ fontSize: 11, color: "#8B8A92" }}>{s.hex}</div>
                    </div>
                    <button onClick={() => saveShade(s)} style={{ background: "none", border: "none", color: accent, cursor: "pointer" }}>
                      <Save size={15} />
                    </button>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, marginTop: 10, fontSize: 10.5 }}>
                    {[["Intensity", s.intensity], ["Texture", s.texture], ["Finish", s.finish]].map(([k, v]) => (
                      <div key={k} style={{ background: "#0E0E10", borderRadius: 8, padding: "6px 8px" }}>
                        <div style={{ color: "#8B8A92", fontSize: 9 }}>{k}</div>
                        <div style={{ fontWeight: 600, marginTop: 1 }}>{v}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "saved" && (
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#9C9BA3", marginBottom: 12 }}>SAVED SHADES ({saved.length})</div>
            {saved.length === 0 ? (
              <div style={{ textAlign: "center", color: "#6A6A72", padding: "40px 0" }}>No saved shades yet</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {saved.map((s, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, background: "#18181B", padding: 10, borderRadius: 12 }}>
                    <div style={{ width: 28, height: 28, borderRadius: 6, background: s.hex }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{s.shade}</div>
                      <div style={{ fontSize: 11, color: "#8B8A92" }}>{s.hex}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}