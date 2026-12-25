import { useState } from "react";
import { Layers } from "lucide-react";
import { version } from "../package.json";
import { latestVersion } from "./updates";
export function About() {
  const [repo, setRepo] = useState(
    () => localStorage.getItem("release-repo") || "",
  );
  const [status, setStatus] = useState(""),
    [checking, setChecking] = useState(false);
  async function check() {
    const name = repo.trim();
    if (
      !/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(name)
    ) {
      setStatus("请输入发布方提供的 GitHub 仓库名，例如 owner/repository。");
      return;
    }
    setChecking(true);
    setStatus("");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(
        "https://api.github.com/repos/" + name + "/releases/latest",
        {
          signal: controller.signal,
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
        },
      );
      if (!res.ok) {
        setStatus(
          res.status === 404
            ? "未找到公开的正式版本，请核对仓库名。"
            : "检查失败，请稍后重试。",
        );
        return;
      }
      const { tag_name } = await res.json();
      const update = latestVersion(version, tag_name);
      if (update === null) {
        setStatus("无法识别发布版本号。");
        return;
      }
      localStorage.setItem("release-repo", name);
      setStatus(
        update
          ? "发现新版本 " +
              tag_name +
              "，请到该仓库的 Releases 页面核对发布信息。"
          : "当前版本已是最新。",
      );
    } catch {
      setStatus("无法连接 GitHub，请检查网络或稍后重试。");
    } finally {
      clearTimeout(timeout);
      setChecking(false);
    }
  }
  return (
    <div className="aboutProduct">
      <div className="productTitle">
        <span className="square blue">
          <Layers />
        </span>
        <b>AgentLens</b>
        <span className="tag">v{version}</span>
      </div>
      <details>
        <summary>检查更新</summary>
        <p>
          请填写发布方提供的公开 GitHub 仓库。仅在点击检查时连接
          GitHub，不发送规则或本地路径，不会自动安装。
        </p>
        <div className="feed">
          <input
            placeholder="owner/repository"
            aria-label="更新仓库"
            disabled={checking}
            value={repo}
            onChange={(e) => {
              setRepo(e.target.value);
              setStatus("");
              if (!e.target.value) localStorage.removeItem("release-repo");
            }}
          />
          <button
            className="light"
            disabled={checking || !repo.trim()}
            onClick={check}
          >
            {checking ? "检查中…" : "检查更新"}
          </button>
        </div>
        <p role="status">
          {status || (!repo.trim() ? "尚未配置更新源。" : "")}
        </p>
      </details>
    </div>
  );
}
