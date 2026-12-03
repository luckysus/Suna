# 钢铁智能体桌面端

第一阶段提供模型配置、流式聊天、停止和历史会话。聊天界面和回复渲染沿用钢铁智能体的 React 代码。Tauri 启动本机 Rust 服务，流式读取已配置的 OpenAI 兼容服务，并在本机保存会话。Windows Credential Manager 保存 API 密钥。

版本来源为钢铁智能体提交 `4c4eeedf38c1c18b58f23b3e62b3fc38253596b7` 的 `frontend/`，导入到本仓库的 `steel-frontend/`。桌面入口为 `steel-frontend/src/desktop/DesktopApp.tsx`。运行中断后可以打开历史继续，关机前已收到的答复片段仍保留。

## 启动与打包

从本仓库根目录执行。Tauri 构建钢铁智能体前端，并把静态资源嵌入客户端。

```powershell
npm --prefix steel-frontend ci
Set-Location src-tauri
cargo tauri dev
```

从 `src-tauri/` 构建 NSIS 安装包。

```powershell
cargo tauri build --ci --bundles nsis -- --locked
```

安装包位于 `src-tauri/target/release/bundle/nsis/`。应用的安装标识为 `com.suna.steel-agent-desktop`，SQLite 文件为 `steel-agent.sqlite3`。启动验收时可以用绝对路径 `STEEL_DESKTOP_DATA_DIR` 指向独立数据目录。

原 Suna 的协议导出、领域包签名命令由 Cargo 的 `legacy-tools` 功能提供，供开发时单独运行。

## 安装后验收

在 `steel-frontend/` 运行以下命令，把参数换成实际安装的程序路径。脚本使用本机 OpenAI 兼容测试服务，依次验证半截回复可见、请求重放、停止时关闭模型连接、重启后恢复历史以及在原会话继续发问。

```powershell
node scripts/verify-desktop-phase-one.mjs 'C:\path\to\steel-agent-desktop.exe'
```
