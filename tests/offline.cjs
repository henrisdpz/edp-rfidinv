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
    await p.getByText("Código do autenticador (MFA)", { exact: true }).click();
    await fill("otp", process.env.TEST_CODE);
    await click("Entrar");
    await p.waitForSelector(".metric");
    await p.locator(".metric").filter({hasText:"Equipamentos"}).getByText("150",{exact:true}).waitFor();
    const rates = p.locator(".rates");
    if (await rates.first().locator("progress").count() !== 5 ||
        await rates.last().locator("progress").count() !== 20) throw Error("Totais da demonstração");
    if (process.env.UI_PREVIEW) await p.screenshot({path:"tmp/dashboard-controls.png"});
    await click("Personalizar");
    await click("Subir Conformidade por sede");
    await click("Salvar disposição");
    await p.locator(".widget-list").waitFor({state:"hidden"});
    await p.keyboard.press("Control+k");
    await p.waitForSelector('input[aria-label="Pesquisar no menu"]:focus');
    await p.keyboard.type("Equipamentos");
    await p.getByRole("button",{name:"Inventário / Equipamentos",exact:true}).waitFor();
    await p.keyboard.press("Escape");
    await p.goto("http://127.0.0.1:8197/master-data/sites");
    await click("Importar CSV");
    await p.locator('dialog input[type=file]').setInputFiles({
      name:"sedes.csv",mimeType:"text/csv",
      buffer:Buffer.from("code;name;address_line;city\nCSV01;Sede CSV;Rua B;Manaus")
    });
    await click("Confirmar importação");
    await p.getByText("1 registro importado.").waitFor();
    await click("Fechar");
    await p.getByRole("cell",{name:"Sede CSV",exact:true}).waitFor();
    await p.goto("http://127.0.0.1:8197/system/settings");
    await p.getByRole("heading",{name:"Regras de inventário"}).waitFor();
    if (process.env.UI_PREVIEW) await p.screenshot({path:"tmp/admin-controls.png"});
    await click("Segurança");
    if(await p.getByLabel("Tamanho mínimo da senha").inputValue() !== "8") throw Error("Mínimo incorreto");
    await p.getByLabel("Caractere especial").check();
    await click("RFID e tags");
    await p.getByLabel("RSSI mínimo (dBm)").waitFor();
    await click("Salvar alterações");
    await p.getByText("Configurações salvas.").waitFor();
    await p.goto("http://127.0.0.1:8197/system/users");
    await p.getByText("Perfis e matriz de permissões").click();
    await p.getByLabel("Nome da cópia").waitFor();
    if(await p.locator(".listing .controls.panel, .listing [data-select]").count()) throw Error("Painel antigo de usuários");
    await p.getByRole("link",{name:/Configurações da conta/}).first().click();
    await p.getByLabel("Matrícula").waitFor();
    await p.keyboard.press("/");
    await p.waitForSelector('input[aria-label="Pesquisar no menu"]:focus');
    await p.keyboard.type("Relatórios");
    await p.keyboard.press("Enter");
    await p.waitForURL("**/reports/kits");
    await p.getByRole("heading", { name: "Kit × atribuído" }).waitFor();
    await p.getByRole("button", { name: "Imprimir relatório" }).waitFor();
    await p.getByRole("link", { name: "Vencimentos", exact: true }).click();
    await p.waitForURL("**/reports/due");
    await p.getByLabel("Data inicial").waitFor();
    await p.goBack();
    await p.waitForURL("**/reports/kits");
    await p.getByRole("heading", { name: "Kit × atribuído" }).waitFor();
    await p.locator(".identity img.edp-logo").evaluate((img) => img.decode());
    if (process.env.UI_PREVIEW) await p.screenshot({ path: "tmp/home.png" });
    await p.getByRole("navigation", { name: "Atalhos da área de trabalho" })
      .getByRole("link", { name: "Equipamentos", exact: true })
      .click();
    await p.waitForURL("**/inventory/equipment");
    await p.reload();
    await p.getByRole("heading", { name: "Todos os equipamentos" }).waitFor();
    const account = p.getByRole("region", { name: "Conta", exact: true });
    await account.getByText("admin", { exact: true }).waitFor();
    await account.getByText("Admin", { exact: true }).waitFor();
    await account.getByRole("button", { name: "Sair", exact: true }).waitFor();
    await click("Abrir");
    await click("Editar");
    await click("Salvar");
    await p.waitForSelector("#record", { state: "hidden" });
    await click("Hierarquia");
    await p.locator(".asset-tree").waitFor();
    if (process.env.UI_PREVIEW) await p.screenshot({ path: "tmp/tree.png" });
    if(await p.locator(".asset-tree .asset-node, .asset-tree details[open]").count()) throw Error("Árvore aberta");
    await p.locator(".asset-tree summary").filter({hasText:"EDP"}).click();
    await p.locator(".asset-tree summary").filter({hasText:"Base Paulista"}).click();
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
    await p.goto("http://127.0.0.1:8197/#geolocation");
    await p.waitForURL("**/inventory/geolocation");
    await p.locator('.position-marker-site[title^="Base Paulista"]').click();
    await click("Editar área da sede");
    await p.locator(".position-map").click({ position: { x: 130, y: 130 } });
    await p.getByLabel("Raio da sede (m)").fill("250");
    await click("Salvar área");
    await p.getByText("Área da sede atualizada.").waitFor();
    const siteMarker = p.locator('.position-marker-site[title^="Base Paulista"]');
    await siteMarker.waitFor();
    if (await siteMarker.count() !== 1) throw Error("Esperava um pino para a sede");
    await siteMarker.click();
    await p.getByRole("heading", { name: "Base Paulista" }).waitFor();
    await p.getByLabel("Idade da posição").selectOption("never");
    await p.waitForURL(/age=never/);
    await p.reload();
    await p.getByRole("heading", { name: "Base Paulista" }).waitFor();
    await p.getByRole("heading", { name: /Nunca lidos/ }).waitFor();
    await p.getByLabel("Idade da posição").selectOption("");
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
