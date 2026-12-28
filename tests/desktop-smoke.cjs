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
        hidden = false,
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
      const hiddenNotes = new Set();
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

      window.addScopeExamples = () => {
        const linked = "/home/.codex/worktrees/demo/test";
        resources.push(
          {
            ...skill,
            name: "branch-skill",
            root: linked,
            path: linked + "/.agents/skills/branch-skill/SKILL.md",
          },
          {
            ...skill,
            name: "plugin-skill",
            source: "插件缓存",
            root: "",
            key: "",
            path: "/home/.codex/plugins/cache/demo/skills/plugin-skill/SKILL.md",
          },
          {
            ...skill,
            name: "system-skill",
            source: "系统技能",
            root: "",
            key: "",
            path: "/home/.codex/skills/.system/system-skill/SKILL.md",
          },
        );
      };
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
      const favorites = new Set();
      const extraProjects = [];
      window.addDemoProjects = () => {
        extraProjects.push("/demo/alpha", "/demo/omega");
        files.push(doc("AGENTS.md", "alpha", extraProjects[0]));
        events["rules-changed"]({ payload: null });
      };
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
              files: files.filter((f) =>
                f.personal ? personal : approved && !hidden,
              ),
              personal_enabled: personal,
              hidden_memory: [...hiddenNotes],
              removed: hidden ? [root] : [],
              favorites: [...favorites],
              projects: approved && !hidden ? [root, ...extraProjects] : [],
              roots: approved && !hidden ? [root] : [],
              warnings: [],
              sources,
              resources: [
                ...(imported
                  ? resources.filter((r) => !hidden || r.key !== root)
                  : []),
                ...notes.filter((n) => !hiddenNotes.has(n.path)),
              ],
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
                {
                  key: "/home/hidden",
                  roots: ["/home/hidden"],
                  title: "示例隐藏项目",
                  rules: 1,
                  removed: true,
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
          if (cmd === "hide_memory") {
            if (
              !notes.some((n) => n.path === args.path) ||
              typeof args.hidden !== "boolean" ||
              hiddenNotes.has(args.path) === args.hidden
            )
              throw Error("unexpected memory change");
            if (args.hidden) hiddenNotes.add(args.path);
            else hiddenNotes.delete(args.path);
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
          if (cmd === "set_favorite") {
            if (args.favorite) favorites.add(args.key);
            else favorites.delete(args.key);
            return;
          }
          if (cmd === "set_hidden") {
            if (args.key !== root) throw Error("wrong project");
            hidden = args.hidden;
            return;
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
    const hiddenRow = page
      .locator(".resultsList .row")
      .filter({ hasText: "示例隐藏项目" });
    await hiddenRow.getByText("已隐藏", { exact: true }).waitFor();
    assert.equal(await hiddenRow.locator("input").isChecked(), false);
    await click("导入所选");
    await page.locator(".batch").waitFor();
    assert.equal(await page.locator(".table button").count(), 6);
    await click("总览");
    await page.locator("#toast").waitFor({ state: "hidden", timeout: 5500 });
    await screen("home03");
    await page.getByText("查看项目及工作树").waitFor();
    await page.getByText("跨项目搜索与筛选").waitFor();
    assert.equal(await page.getByText("项目快捷入口").count(), 0);
    assert.equal(await page.locator(".hub .sidebar .plink").count(), 0);
    const visibleProject = page.locator(
      ".projectEntry .plink, .classic .projectRow",
    );
    const tooltip = page.getByRole("tooltip");
    async function verifyHint(button) {
      await tooltip.waitFor();
      assert.equal(await button.locator("svg.lucide-eye-off").count(), 1);
      assert.match(await button.getAttribute("aria-label"), /^隐藏( test)?$/);
      const text = await tooltip.innerText();
      assert.doesNotMatch(text, /移除|删除/);
      assert.match(text, /隐藏 · test/);
      assert.match(text, /3 份规则、项目技能和关联工作树/);
      assert.match(text, /本地文件不变/);
      assert.match(text, /项目管理 → 已隐藏/);
      assert.equal(
        await button.getAttribute("aria-describedby"),
        await tooltip.getAttribute("id"),
      );
      const box = await tooltip.boundingBox();
      const size = page.viewportSize();
      assert.ok(
        box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= size.width &&
          box.y + box.height <= size.height,
      );
      assert.equal(await page.locator("dialog[open]").count(), 0);
    }
    async function checkHiddenAndShow() {
      await visibleProject.waitFor({ state: "detached" });
      assert.equal(await page.locator("dialog[open]").count(), 0);
      assert.equal(await tooltip.count(), 0);
      await click("已隐藏 1");
      await page
        .getByText("已隐藏的项目", { exact: true })
        .and(page.locator("dialog .modalTitle"))
        .waitFor();
      assert.equal(await page.locator("dialog .lucide-eye").count(), 1);
      await click("重新显示");
      await visibleProject.waitFor();
    }
    await click("项目管理");
    await click("常用 0");
    await page.getByText("暂无常用项目", { exact: true }).waitFor();
    await click("全部 1");
    await click("设为常用 test");
    await click("常用 1");
    await page.locator(".projectEntry .plink").click();
    await click("全部 1");
    assert.equal(await page.locator(".catalog h1").innerText(), "test");
    const catalogHide = page.getByRole("button", {
      name: "隐藏",
      exact: true,
    });
    await catalogHide.hover();
    await verifyHint(catalogHide);
    await screen("catalogHint");
    await catalogHide.click();
    await page.getByText("暂无项目", { exact: true }).waitFor();
    assert.equal(await page.locator(".table button").count(), 0);
    await checkHiddenAndShow();
    await page.getByRole("button", { name: "取消常用 test" }).waitFor();
    assert.equal(await page.locator(".table button").count(), 4);
    await screen("projects03");
    await click("全部资源");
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
    const hideNote = page.getByRole("button", {
      name: "隐藏记忆",
      exact: true,
    });
    assert.equal(await hideNote.locator(".lucide-eye-off").count(), 1);
    assert.equal(await hideNote.innerText(), "隐藏");
    await hideNote.hover();
    await tooltip.waitFor();
    assert.match(await tooltip.innerText(), /隐藏 · dev/);
    assert.match(await tooltip.innerText(), /本地文件不变/);
    assert.match(await tooltip.innerText(), /修改历史 → 已隐藏的记忆/);
    assert.equal(
      await hideNote.getAttribute("aria-describedby"),
      await tooltip.getAttribute("id"),
    );
    await screen("memoryHint");
    await page.mouse.move(5, 5);
    await tooltip.waitFor({ state: "detached" });
    await page.setViewportSize({ width: 980, height: 650 });
    // Resize dismisses existing tooltips. Focus after the new layout settles.
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    await hideNote.focus();
    await tooltip.waitFor();
    const hintBox = await tooltip.boundingBox();
    assert.ok(
      hintBox.x >= 0 &&
        hintBox.y >= 0 &&
        hintBox.x + hintBox.width <= 980 &&
        hintBox.y + hintBox.height <= 650,
    );
    await screen("memoryNarrow");
    assert.ok(
      await page
        .locator(".detail article .line")
        .first()
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await page.keyboard.press("Escape");
    await tooltip.waitFor({ state: "detached" });
    await hideNote.click();
    await page.getByText("暂无本地记忆", { exact: true }).waitFor();
    assert.equal(await page.locator("dialog[open]").count(), 0);
    assert.equal(await tooltip.count(), 0);
    await click("刷新资源");
    await click("修改历史");
    await page.getByText("已隐藏的记忆", { exact: true }).waitFor();
    const restoreNote = page
      .locator(".row")
      .filter({ hasText: "dev.md" })
      .filter({ hasText: "重新显示" });
    assert.equal(await restoreNote.locator(".lucide-eye").count(), 1);
    await restoreNote.click();
    await restoreNote.waitFor({ state: "detached" });
    await click("记忆");
    await page.getByText("hello notes", { exact: true }).waitFor();
    await page.setViewportSize({ width: 1280, height: 830 });
    const menu = page.locator(".hub .sidebar");
    const expandedWidth = (await menu.boundingBox()).width;
    await click("规则");
    const checkMenu = async () => {
      const m = await menu.boundingBox();
      const r = await page.locator(".ruleDock").boundingBox();
      assert.ok(m.width > 150 && Math.abs(m.x + m.width - r.x) < 1);
      assert.ok(await menu.getByText("规则", { exact: true }).isVisible());
      assert.equal(await menu.locator(".plink").count(), 0);
      for (const sel of [
        ".classic header",
        ".classic .tabs",
        ".classic .fileTitle",
        ".classic .sideTitle",
        ".classic .layout",
        ".hub .nav.explained span small",
      ]) {
        const ok = await page
          .locator(sel)
          .evaluateAll((els) =>
            els.every((el) => el.scrollWidth <= el.clientWidth + 1),
          );
        assert.ok(ok, sel + " overflow at " + page.viewportSize().width);
      }
    };
    assert.equal((await menu.boundingBox()).width, expandedWidth);
    await checkMenu();
    await click("折叠边栏");
    assert.ok((await menu.boundingBox()).width < 80);
    await click("全部资源");
    await click("规则");
    assert.ok((await menu.boundingBox()).width < 80);
    await click("展开边栏");
    await checkMenu();
    await click("切换项目栏");
    assert.ok(!(await page.locator(".classic .sidebar").isVisible()));
    await checkMenu();
    await click("切换项目栏");
    await click("常用 1");
    await page.locator(".projectRow").waitFor();
    await click("取消常用 test");
    await page.locator(".projectRow").waitFor({ state: "detached" });
    await click("全部 1");
    const treeHide = page.locator(".classic .hideProject");
    await treeHide.focus();
    await verifyHint(treeHide);
    await page.keyboard.press("Escape");
    await tooltip.waitFor({ state: "detached" });
    assert.ok(await treeHide.evaluate((el) => document.activeElement === el));
    await page.keyboard.press("Enter");
    await checkHiddenAndShow();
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
    await checkMenu();
    for (const width of [1111, 1171, 1251, 1360, 1580]) {
      await page.setViewportSize({ width, height: 890 });
      await checkMenu();
    }
    await screen("ruleWide032");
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
    await click("全部资源");
    await screen("all03");
    await page.evaluate(() => window.addScopeExamples());
    await click("刷新资源");
    const filter = page.getByRole("combobox", { name: "资源归属" });
    const heading = page.locator(".table .scopeHeading");
    const meanings = {
      个人: "当前用户",
      项目: "项目主目录",
      工作树: "同一 Git 仓库",
      插件: "插件缓存",
      系统: "Codex 内置",
    };
    await page
      .locator(".table .scopeValue")
      .filter({ hasText: "工作树" })
      .first()
      .waitFor();
    async function checkGuide() {
      await tooltip.waitFor();
      assert.equal(await tooltip.locator(".scopeGuide > div").count(), 5);
      for (const term of Object.values(meanings))
        assert.ok((await tooltip.innerText()).includes(term));
      const box = await tooltip.boundingBox(),
        view = page.viewportSize();
      assert.ok(
        box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= view.width &&
          box.y + box.height <= view.height,
      );
    }
    assert.equal(await heading.innerText(), "资源归属");
    await heading.hover();
    await checkGuide();
    await screen("scopeGuideNarrow");
    await page.mouse.move(3, 3);
    await tooltip.waitFor({ state: "detached" });
    await heading.focus();
    await checkGuide();
    await page.keyboard.press("Escape");
    await tooltip.waitFor({ state: "detached" });
    await filter.hover();
    await checkGuide();
    await page.setViewportSize({ width: 1360, height: 890 });
    await heading.hover();
    await checkGuide();
    await screen("scopeGuide");
    if (process.env.PREVIEW_DIR) {
      const box = await tooltip.boundingBox();
      const anchor = await heading.boundingBox();
      const left = Math.min(box.x, anchor.x) - 14;
      const right = Math.max(box.x + box.width, anchor.x + anchor.width) + 14;
      await page.screenshot({
        path: process.env.PREVIEW_DIR + "/scopePreview.png",
        clip: {
          x: left,
          y: box.y - 14,
          width: right - left,
          height: box.height + 28,
        },
      });
    }
    for (const [name, term] of Object.entries(meanings)) {
      await filter.selectOption(name);
      const cells = page.locator(".table .scopeValue");
      const labels = await cells.allTextContents();
      assert.ok(labels.length > 0 && labels.every((v) => v === name), name);
      await cells.first().hover();
      assert.equal(await tooltip.locator("strong").innerText(), name);
      assert.ok((await tooltip.innerText()).includes(term));
      assert.equal(await tooltip.locator(".scopeGuide").count(), 0);
      if (name === "工作树") await screen("worktreeHint");
    }
    await filter.selectOption("");
    await click("总览");
    const legend = page.locator(".legend button").filter({ hasText: "插件" });
    await legend.hover();
    assert.ok((await tooltip.innerText()).includes("插件缓存"));
    await legend.click();
    assert.equal(await filter.inputValue(), "插件");
    await page.locator(".table .scopeValue").first().click();
    await page.setViewportSize({ width: 980, height: 650 });
    await page.locator(".properties .scopeHeading").hover();
    await checkGuide();
    await page.locator(".properties .scopeValue").hover();
    assert.ok((await tooltip.innerText()).includes("插件缓存"));
    await screen("scopeDetail");
    await page.mouse.move(5, 5);
    await click("项目管理");
    await heading.hover();
    await checkGuide();
    assert.ok(
      await heading.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await page.evaluate(() => window.addDemoProjects());
    await page.getByRole("button", { name: "全部 3" }).waitFor();
    const projectNames = () =>
      page.locator(".projectEntry .plink span").allTextContents();
    assert.deepEqual(await projectNames(), ["alpha", "omega", "test"]);
    await click("设为常用 test");
    await click("设为常用 omega");
    await page.getByRole("button", { name: "常用 2" }).waitFor();
    assert.deepEqual(await projectNames(), ["omega", "test", "alpha"]);
    await click("常用 2");
    assert.deepEqual(await projectNames(), ["omega", "test"]);
    await page.locator(".projectQuery").fill("code/test");
    assert.deepEqual(await projectNames(), ["test"]);
    await page.locator(".projectQuery").fill("");
    await page.getByRole("button", { name: "常用 2", pressed: true }).waitFor();
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.target?.closest(".projectFilter"))
          .map((a) => a.finished),
      ),
    );
    await screen("popularProjects");
    await click("规则");
    await click("退出搜索");
    const treeNames = () => page.locator(".projectRow .clip").allTextContents();
    assert.deepEqual(await treeNames(), ["omega", "test", "alpha"]);
    await click("常用 2");
    assert.deepEqual(await treeNames(), ["omega", "test"]);
    await page.getByRole("button", { name: "常用 2", pressed: true }).waitFor();
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.target?.closest(".projectFilter"))
          .map((a) => a.finished),
      ),
    );
    await screen("popularRules");
    await click("取消常用 omega");
    await page.getByRole("button", { name: "常用 1" }).waitFor();
    assert.deepEqual(await treeNames(), ["test"]);
    await click("项目管理");
    assert.deepEqual(await projectNames(), ["test", "alpha", "omega"]);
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
