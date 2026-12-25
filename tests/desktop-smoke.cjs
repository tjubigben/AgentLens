const { chromium } = require("playwright-core");
const { readFileSync } = require("node:fs");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROME_BIN ||
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 830 },
    });
    page.setDefaultTimeout(3000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route("**/*", (route) => {
      const path = new URL(route.request().url()).pathname;
      const name = path === "/" ? "/index.html" : path;
      return route.fulfill({
        status: 200,
        contentType: name.endsWith(".js")
          ? "text/javascript"
          : name.endsWith(".css")
            ? "text/css"
            : "text/html",
        body: readFileSync("dist" + name),
      });
    });
    await page.addInitScript(() => {
      const root = "/Users/demo/code/test";
      let approved = false,
        personal = false;
      const doc = (rel, text, path = root) => ({
        personal: path === "/home",
        key: path,
        rel,
        path: path + "/" + rel,
        root: path,
        branch: path === "/home" ? "" : "main",
        time: 1000,
        text,
      });
      const files = [
        doc("AGENTS.md", "# 个人规则", "/home"),
        doc("AGENTS.md", "# 示例仓库"),
        doc("apps/web/AGENTS.md", "# 前端规范"),
        doc(
          "apps/web/modules/contracts/AGENTS.md",
          "# 合同规则\n\n## 硬规则\n\n业务规则",
        ),
      ];
      const history = [],
        cb = {},
        events = {};
      let id = 0,
        imported = false,
        notes = [];
      const skill = {
        kind: "skill",
        name: "sample-skill",
        path: root + "/.agents/skills/sample-skill/SKILL.md",
        source: "项目技能",
        key: root,
        root,
        text: "# 技能演示",
        folders: ["scripts"],
        time: 2000,
      };
      const resources = [
        skill,
        {
          ...skill,
          key: "",
          root: "",
          source: "共享技能",
          path: "/home/.agents/skills/sample-skill/SKILL.md",
        },
        {
          kind: "mcp",
          name: "demo-server",
          key: "",
          root: "",
          path: "/home/.codex/config.toml",
          source: "MCP 配置",
          time: 3000,
          text: "",
          enabled: false,
          transport: "HTTP",
        },
      ];

      window.externalUpdate = () => {
        files[3].text = "external";
        events["rules-changed"]({ payload: null });
      };
      window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
        unregisterListener(event, id) {
          delete events[event];
          delete cb[id];
        },
      };
      const sources = [
        { id: root, path: root, label: "示例目录", mask: 3 },
        {
          id: "shared",
          path: "/home/.agents/skills",
          label: "共享技能",
          mask: 2,
        },
        {
          id: "mcp",
          path: "/home/.codex/config.toml",
          label: "MCP 配置",
          mask: 8,
        },
      ];
      window.snapshots = 0;
      const added = "/Users/demo/more";
      window.__TAURI_INTERNALS__ = {
        metadata: { currentWindow: { label: "main" } },
        transformCallback: (f) => {
          cb[++id] = f;
          return id;
        },
        invoke: async (cmd, args) => {
          if (cmd === "plugin:event|unlisten") return;
          if (cmd === "plugin:event|listen") {
            events[args.event] = cb[args.handler];
            return args.handler;
          }
          if (cmd === "choose_scan_path") {
            sources.push({
              id: added,
              path: added,
              label: "更多示例",
              mask: 3,
              custom: true,
            });
            return [added, structuredClone(sources)];
          }
          if (cmd === "snapshot") window.snapshots++;
          if (cmd === "snapshot")
            return structuredClone({
              files: files.filter((f) => (f.personal ? personal : approved)),
              personal_enabled: personal,
              removed: [],
              projects: approved ? [root] : [],
              roots: approved ? [root] : [],
              warnings: [],
              sources,
              resources: [...(imported ? resources : []), ...notes],
              recent: [],
            });
          if (cmd === "scan_resources") {
            if (
              !args.sources.includes(root) ||
              !args.sources.includes(added) ||
              args.mask !== 15
            )
              throw Error("scan options");
            return {
              groups: [
                {
                  key: root,
                  title: "示例项目",
                  roots: [root],
                  skills: 1,
                  rules: 3,
                },
                { key: "mcp", roots: [], title: "MCP 配置", mcp: 1 },
                { key: "shared", roots: [], title: "共享技能", skills: 1 },
              ].map((g) => ({ skills: 0, rules: 0, mcp: 0, memory: 0, ...g })),
              warnings: [],
            };
          }
          if (cmd === "import_scan") {
            if (args.keys.length !== 3) throw Error("selection");
            imported = true;
            approved = true;
            return;
          }
          if (cmd === "create_note") {
            const path = "/home/notes/" + args.name + ".md";
            notes.push({
              path,
              kind: "memory",
              time: 4000,
              name: args.name,
              text: args.body,
              source: "本地笔记",
              key: "",
              root: "",
            });
            return path;
          }
          if (cmd === "choose_project") {
            approved = true;
            return root;
          }
          if (cmd === "set_personal") {
            personal = args.enabled;
            return;
          }
          if (cmd === "save_rule") {
            const d = files.find((f) => f.path === args.path);
            if (args.expected !== d.text) throw Error("stale");
            history.unshift({
              id: history.length + 1,
              time: 1000,
              text: d.text,
            });
            d.text = args.text;
            return;
          }
          if (cmd === "versions") return structuredClone(history);
          throw Error(cmd);
        },
      };
    });
    await page.goto("http://localhost/");
    const click = (text) =>
      page.getByRole("button", { name: text, exact: true }).click();
    await page.getByText("从一个项目开始").waitFor();
    if (process.env.PREVIEW_DIR)
      await page.screenshot({ path: process.env.PREVIEW_DIR + "/welcome.png" });
    assert.equal(await page.locator(".project").count(), 0);
    await page.locator(".profile").click();
    await page.locator("dialog summary").click();
    assert.equal(await page.locator("dialog .feed button").isDisabled(), true);
    const requests = [];
    await page.route("https://api.github.com/**", (route) => {
      requests.push(route.request().url());
      return route.fulfill({ json: { tag_name: "v0.4.0" } });
    });
    const input = page.getByLabel("更新仓库");
    await input.fill("example/product");
    assert.equal(requests.length, 0);
    await page.locator("dialog .feed button").click();
    await page.getByText(/发现新版本 v0.4.0/).waitFor();
    assert.deepEqual(requests, [
      "https://api.github.com/repos/example/product/releases/latest",
    ]);
    await page.keyboard.press("Escape");
    const screen = async (name) => {
      if (process.env.PREVIEW_DIR)
        await page.screenshot({
          path: process.env.PREVIEW_DIR + "/" + name + ".png",
        });
    };
    await click("选择项目目录");
    await page.locator(".getting").waitFor({ state: "hidden" });
    await click("全局扫描");
    const before = await page.evaluate(() => window.snapshots);
    await click("添加扫描目录");
    const added = page
      .locator(".choices label")
      .filter({ hasText: "更多示例" })
      .locator("input");
    await added.waitFor();
    assert.ok(await added.isChecked());
    assert.equal(await page.evaluate(() => window.snapshots), before);
    await screen("scan03");
    await click("开始扫描");
    await click("导入所选");
    await page.locator(".batch").waitFor();
    assert.equal(await page.locator(".table button").count(), 6);
    await click("总览");
    await page.locator("#toast").waitFor({ state: "hidden", timeout: 5500 });
    await screen("home03");
    await click("项目空间");
    assert.equal(await page.locator(".table button").count(), 4);
    await screen("projects03");
    await click("资源目录");
    await page.locator(".toolbar input").fill("技能演示");
    assert.equal(await page.locator(".table button").count(), 2);
    await page.locator(".table button").first().click();
    await page.locator(".readonly").waitFor();
    assert.equal(
      await page.locator(".detail article button,.detail textarea").count(),
      0,
    );
    await click("仅看重复组");
    assert.equal(await page.locator(".scroll .row").count(), 1);
    await screen("skill03");
    await page.keyboard.press("Meta+k");
    await page.locator(".big input").fill("demo-server");
    await page.keyboard.press("Enter");
    await page.getByText("配置已停用").waitFor();
    assert.equal(
      await page
        .locator(".detail article button,.detail textarea,[role=switch]")
        .count(),
      0,
    );
    await click("记忆");
    await click("新建笔记");
    await page.locator(".noteName").fill("dev");
    await page.locator(".memoryInput").fill("hello notes");
    await click("检查修改");
    await click("确认保存");
    await page.getByText("hello notes", { exact: true }).waitFor();
    await click("移除记忆");
    await click("取消");
    await page.getByText("hello notes", { exact: true }).waitFor();
    await click("规则");

    await page.locator(".project").waitFor();
    assert.equal(await page.locator(".nav.global").count(), 0);
    await click("载入个人规则");
    await page.locator(".nav.global").waitFor();
    await click("停用");
    await page.locator(".nav.global").waitFor({ state: "detached" });
    await click("载入个人规则");
    await page.locator(".nav.global").waitFor();
    await page.locator(".leaf").last().click();
    await page.setViewportSize({ width: 980, height: 650 });
    await screen("rule03");
    await page.setViewportSize({ width: 1280, height: 830 });
    assert.equal(await page.locator(".step").count(), 4);
    await click("查看组合规则");
    assert.equal(await page.locator("details").count(), 4);
    await page.keyboard.press("Escape");
    await click("编辑");
    await page.locator("textarea").fill("draft");
    await page.evaluate(() => window.externalUpdate());
    await page.getByText("外部变更", { exact: true }).waitFor();
    await click("检查改动");
    await click("保留草稿并重新编辑");
    assert.equal(await page.locator("textarea").inputValue(), "draft");
    await click("检查改动");
    await click("确认保存");
    await page.getByText("draft", { exact: true }).first().waitFor();
    await click("历史");
    await click("对比与恢复");
    await click("载入历史草稿");
    assert.equal(await page.locator("textarea").inputValue(), "external");
    await click("检查改动");
    await click("确认保存");
    await page.locator("article").getByText("external").waitFor();
    await page.locator("input").fill("前端");
    await page.locator(".result").first().click();
    assert.ok((await page.locator(".found").innerText()).includes("前端"));
    await click("总览");
    await page.setViewportSize({ width: 980, height: 650 });
    await screen("compact03");
    await click("资源目录");
    await screen("all03");
    await page.reload();
    await page.getByText("资源总览").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "React smoke with mock IPC: tree, map, concurrent edit, save, restore, search passed",
    );
  } finally {
    await browser.close();
  }
})();
