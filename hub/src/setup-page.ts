import { listSetupGuides } from "./adapters/index.js";

export function renderSetupPageHtml(): string {
  const guides = listSetupGuides();
  const guidesJson = JSON.stringify(guides).replace(/</g, "\\u003c");

  return `<!doctype html>
<html lang="da">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>EMA Kurer – Tilslut din webshop</title>
  <style>
    :root { --bg:#f7f8fa; --card:#ffffff; --text:#18202c; --muted:#5c6678; --brand:#0f5c4d; --brand-hover:#0b463b; --border:#e2e6ee; --ok-bg:#e8f7f0; --ok:#0f6b47; --err-bg:#fdeeee; --err:#a62626; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); line-height: 1.5; }
    .wrap { max-width: 780px; margin: 0 auto; padding: 32px 16px 56px; }
    .header { margin-bottom: 24px; }
    .badge { display: inline-block; background: #e3f2ee; color: var(--brand); font-weight: 600; font-size: 13px; padding: 4px 10px; border-radius: 999px; margin-bottom: 8px; }
    h1 { margin: 0 0 8px; font-size: 28px; }
    .lead { margin: 0; color: var(--muted); }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 24px; margin-bottom: 18px; box-shadow: 0 1px 3px rgba(0,0,0,0.03); }
    label { display: block; font-weight: 600; font-size: 14px; margin-bottom: 6px; }
    select, input { width: 100%; padding: 11px 12px; border: 1px solid var(--border); border-radius: 8px; font-size: 15px; background: #fff; color: var(--text); }
    .field { margin-bottom: 14px; }
    .steps { margin: 12px 0 0; padding-left: 20px; }
    .steps li { margin-bottom: 8px; }
    .btn { display: inline-flex; align-items: center; gap: 8px; background: var(--brand); color: #fff; border: 0; border-radius: 8px; padding: 12px 18px; font-size: 15px; font-weight: 600; cursor: pointer; }
    .btn:hover { background: var(--brand-hover); }
    .btn:disabled { opacity: 0.6; cursor: wait; }
    .status { margin-top: 14px; padding: 12px 14px; border-radius: 8px; font-size: 14px; display: none; }
    .status.ok { display: block; background: var(--ok-bg); color: var(--ok); }
    .status.err { display: block; background: var(--err-bg); color: var(--err); }
    .footer { text-align: center; color: var(--muted); font-size: 13px; margin-top: 28px; }
    .footer a { color: var(--brand); text-decoration: none; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="header">
      <span class="badge">EMA Kurer – Webshop-integration</span>
      <h1>Tilslut din webshop på 3 enkle trin</h1>
      <p class="lead">Vælg dit webshopsystem herunder, indtast dine oplysninger og test forbindelsen med ét klik.</p>
    </div>

    <div class="card">
      <div class="field">
        <label for="platform">1. Vælg dit webshopsystem</label>
        <select id="platform"></select>
      </div>
      <p id="desc" class="lead"></p>
      <ol id="steps" class="steps"></ol>
    </div>

    <div class="card">
      <h2 style="margin-top:0;font-size:18px;">2. Dine oplysninger</h2>
      <div id="fields"></div>
      <div class="field">
        <label for="shippingMethodName">Navn på leveringsmetode i din webshop</label>
        <input id="shippingMethodName" type="text" value="EMA Kurer" placeholder="f.eks. EMA Kurer – levering i aften" />
      </div>
      <div class="field">
        <label for="adminToken">EMA Kurer opsætningskode</label>
        <input id="adminToken" type="password" placeholder="Indsæt koden du har fået fra EMA Kurer" />
      </div>
      <button id="testBtn" class="btn" type="button">Test forbindelse</button>
      <div id="status" class="status" role="status"></div>
    </div>

    <div class="footer">
      Brug for hjælp? Skriv til <a href="mailto:kontakt@emakurer.dk">kontakt@emakurer.dk</a> · <a href="https://emakurer.dk">emakurer.dk</a>
    </div>
  </div>
  <script>
    const GUIDES = ${guidesJson};
    const sel = document.getElementById("platform");
    const desc = document.getElementById("desc");
    const stepsEl = document.getElementById("steps");
    const fieldsEl = document.getElementById("fields");
    const testBtn = document.getElementById("testBtn");
    const statusEl = document.getElementById("status");

    GUIDES.forEach((g) => {
      const opt = document.createElement("option");
      opt.value = g.id;
      opt.textContent = g.displayName;
      sel.appendChild(opt);
    });

    function renderSelected() {
      const g = GUIDES.find((x) => x.id === sel.value) || GUIDES[0];
      desc.textContent = g.shortDescription;
      stepsEl.innerHTML = "";
      g.steps.forEach((s) => {
        const li = document.createElement("li");
        li.textContent = s;
        stepsEl.appendChild(li);
      });
      fieldsEl.innerHTML = "";
      g.fields.forEach((f) => {
        const div = document.createElement("div");
        div.className = "field";
        const lbl = document.createElement("label");
        lbl.htmlFor = "cred_" + f.key;
        lbl.textContent = f.label + (f.required ? "" : " (valgfri)");
        const inp = document.createElement("input");
        inp.id = "cred_" + f.key;
        inp.name = f.key;
        inp.type = f.secret ? "password" : "text";
        inp.placeholder = f.placeholder;
        div.appendChild(lbl);
        div.appendChild(inp);
        fieldsEl.appendChild(div);
      });
      statusEl.className = "status";
      statusEl.textContent = "";
    }

    sel.addEventListener("change", renderSelected);
    renderSelected();

    testBtn.addEventListener("click", async () => {
      const g = GUIDES.find((x) => x.id === sel.value) || GUIDES[0];
      const credentials = {};
      g.fields.forEach((f) => {
        const inp = document.getElementById("cred_" + f.key);
        if (inp && inp.value.trim()) credentials[f.key] = inp.value.trim();
      });
      const token = document.getElementById("adminToken").value.trim();
      testBtn.disabled = true;
      statusEl.className = "status";
      statusEl.textContent = "";
      try {
        const res = await fetch("/test-connection", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: "Bearer " + token } : {}),
          },
          body: JSON.stringify({ platform: g.id, credentials }),
        });
        const data = await res.json();
        statusEl.className = "status " + (data.ok ? "ok" : "err");
        statusEl.textContent = data.message || data.error || "Der opstod en fejl. Prøv igen.";
      } catch {
        statusEl.className = "status err";
        statusEl.textContent = "Vi kunne ikke oprette forbindelse lige nu. Tjek din internetforbindelse og prøv igen.";
      } finally {
        testBtn.disabled = false;
      }
    });
  </script>
</body>
</html>`;
}
