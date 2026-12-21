const { chromium } = require("playwright-core");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL,
    headless: true,
  });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 1360, height: 900 },
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(7000);
    p.on("pageerror", (e) => console.error(e.message));
    p.on("response", (r) => {
      if (r.status() >= 400) console.error(r.status(), r.url());
    });
    await p.goto("http://127.0.0.1:8197/");
    const fill = (k, v) => p.locator("[name=" + k + "]").fill(v);
    const click = (t) =>
      p.getByRole("button", { name: t, exact: true }).first().click();
    await fill("username", "admin");
    await fill("password", process.env.RFID_ADMIN_PASSWORD);
    await p.getByText("Código do autenticador (administrador)", { exact: true }).click();
    await fill("otp", process.env.TEST_CODE);
    await click("Entrar");
    await p.waitForSelector(".metric");
    await p.keyboard.press("/");
    await p.waitForSelector('input[aria-label="Pesquisar no menu"]:focus');
    await p.keyboard.type("Relatórios");
    await p.keyboard.press("Enter");
    await p.getByRole("heading", { name: "Kit × atribuído" }).waitFor();
    await p.getByRole("button", { name: "Imprimir relatório" }).waitFor();
    await p.getByRole("link", { name: "Vencimentos", exact: true }).click();
    await p.getByLabel("Data inicial").waitFor();
    await p.locator(".identity img.edp-logo").evaluate((img) => img.decode());
    if (process.env.UI_PREVIEW) await p.screenshot({ path: "tmp/home.png" });
    await p.locator('nav a[href="#equipment"]').click();
    await click("Abrir");
    await click("Editar");
    await click("Salvar");
    await p.waitForSelector("#record", { state: "hidden" });
    await click("Hierarquia");
    await p.locator(".asset-tree").waitFor();
    if (process.env.UI_PREVIEW) await p.screenshot({ path: "tmp/tree.png" });
    await click("Adicionar filho a Multímetro 4");
    await fill("asset_tag", "CHILD-01");
    await fill("name", "Estojo azul");
    await p
      .locator("#record [name=equipment_model_id]")
      .selectOption({ index: 1 });
    await click("Salvar");
    await p
      .locator(".asset-branch .asset-branch")
      .getByText("Estojo azul")
      .waitFor();
    await p.locator(".rfid-search").fill("Estojo azul");
    await p.locator(".asset-context").getByText("Multímetro 4").waitFor();
    await click("Exportar CSV");
    const downloading = p.waitForEvent("download");
    await click("Baixar CSV");
    const file = await downloading;
    const csv = require("node:fs").readFileSync(await file.path(), "utf8");
    if (
      !csv.includes("CHILD-01") ||
      !csv.includes("PAT-4") ||
      !csv.includes("parent_id")
    )
      throw Error("CSV incompleto");
    await click("Fechar");
    await p.locator('nav a[href="#geolocation"]').click();
    await ctx.grantPermissions(["geolocation"], {
      origin: "http://127.0.0.1:8197",
    });
    await ctx.setGeolocation({ latitude: -23.555, longitude: -46.633 });
    await p.locator(".record-position [role=combobox]").click();
    await p.getByRole("option", { name: /Estojo azul/ }).click();
    await click("Usar GPS agora");
    await p.getByText("Leitura registrada.").waitFor();
    await p
      .locator(".position-results li")
      .filter({ hasText: "Estojo azul" })
      .getByText("Histórico")
      .click();
    await p.getByText(/-23.55500/).waitFor();
    console.log("Árvore, CSV e GPS OK");
    await p.setViewportSize({ width: 390, height: 842 });
    await p.goto("http://127.0.0.1:8197/field/");
    await p.waitForSelector("[name=location_id]");
    const select = (k, v) => p.locator("[name=" + k + "]").selectOption(v);
    await select("location_id", { label: "Base Paulista" });
    await select("reader_id", { index: 1 });
    await fill("token", process.env.RFID_DEMO_TOKEN);
    await click("Baixar referência");
    await p.waitForSelector("[name=session_type]");
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await ctx.setOffline(true);
    await select("session_type", "VEHICLE_CHECK_OUT");
    await select("vehicle_id", { label: "ABC1D21" });
    await click("Iniciar conferência");
    await p.locator("summary").click();
    await click("Simular esperados");
    await p.getByText(/2 EPCs/).waitFor();
    await p.reload();
    await p.getByText(/2 EPCs/).waitFor();
    await p.locator(".brand img").evaluate((img) => img.decode());
    await click("Concluir leitura");
    await p.getByText(/1 na fila/).waitFor();
    await ctx.setOffline(false);
    await p.getByText(/Sincronizado/).waitFor();
    console.log("E2E OK", await p.locator("#history").innerText());
    await click("Sair");
    await p.getByRole("button", { name: "Entrar", exact: true }).waitFor();
    await p.getByRole("link", { name: "Voltar à gestão" }).click();
    await p.getByRole("button", { name: "Entrar", exact: true }).waitFor();
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
