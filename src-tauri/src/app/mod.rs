pub(crate) mod agent_automation;
pub(crate) mod agent_cancel_commands;
pub(crate) mod agent_commands;
pub(crate) mod automation_commands;
pub(crate) mod bundled_domain;
pub(crate) mod bundled_domain_commands;
pub(crate) mod capability_commands;
pub(crate) mod child_turn_commands;
pub(crate) mod commands;
pub mod compute_commands;
pub(crate) mod compute_task_commands;
pub(crate) mod database_commands;
pub(crate) mod desktop_agent_runtime;
pub(crate) mod desktop_chat_commands;
pub(crate) mod desktop_stream;
pub(crate) mod desktop_summary_commands;
pub mod domain_commands;
pub(crate) mod domain_removal;
pub(crate) mod event_sink;
pub(crate) mod experiment_commands;
pub(crate) mod export_commands;
pub(crate) mod identity;
pub(crate) mod knowledge_api;
pub(crate) mod knowledge_commands;
pub(crate) mod literature_commands;
pub(crate) mod mcp_agent_runtime;
pub(crate) mod mcp_commands;
pub(crate) mod mcp_runtime;
pub(crate) mod permission_commands;
pub(crate) mod provider_commands;
pub(crate) mod report_commands;
pub(crate) mod research_commands;
pub(crate) mod secret_commands;
pub(crate) mod skills_commands;
pub mod steel_agent_gateway;
pub(crate) mod steel_commands;
pub(crate) mod steel_desktop;
pub(crate) mod storage_commands;
pub(crate) mod task_commands;
pub(crate) mod update_commands;

use crate::{db, tasks::scheduler::SchedulerState};
use std::time::Duration;
use tauri::webview::{Color, PageLoadEvent};
use tauri::{Manager, RunEvent};

pub(crate) const SUNA_TOKIO_WORKER_STACK_BYTES: usize = 8 * 1024 * 1024;

pub fn run() {
    let boot = std::time::Instant::now();
    // 先安装统一日志出口：之后所有 log 宏记录都会经 Redactor 脱敏再写 stderr。
    crate::diagnostics::logging::install();
    log::info!("启动计时: 进程启动");
    // 再安装脱敏 panic hook，确保任何崩溃报告在写入 stderr 前都经过 Redactor。
    crate::diagnostics::observability::install_panic_hook();
    install_async_runtime();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .on_page_load(move |webview, payload| {
            // 主窗口以 visible=false 启动：页面一开始加载就显示，首帧即已渲染的启动画面。
            if webview.label() != "main" {
                return;
            }
            match payload.event() {
                PageLoadEvent::Started => {
                    let _ = webview.set_background_color(Some(Color(34, 34, 38, 255)));
                    let _ = webview
                        .window()
                        .set_background_color(Some(Color(34, 34, 38, 255)));
                    let _ = webview.window().show();
                    let _ = webview.window().set_focus();
                    log::info!(
                        "启动计时: 页面开始加载并显示窗口 (+{}ms)",
                        boot.elapsed().as_millis()
                    );
                }
                PageLoadEvent::Finished => {
                    log::info!("启动计时: 页面加载完成 (+{}ms)", boot.elapsed().as_millis());
                }
            }
        })
        .manage(identity::LocalIdentity)
        .manage(db::DbState::default())
        .manage(mcp_runtime::McpRuntimeState::default())
        .manage(crate::agent::runtime::RuntimeHost::default())
        .manage(crate::storage::secrets::SecretState::default())
        .manage(crate::knowledge_db::KnowledgeDatabaseState::default())
        .manage(SchedulerState::default())
        .manage(agent_automation::AgentAutomationState::default())
        .setup(|app| {
            app.manage(
                crate::storage::data_directory::DataDirectoryState::initialize(app.handle())
                    .map_err(std::io::Error::other)?,
            );
            update_commands::sweep_temp_installers();
            Ok(())
        })
        .invoke_handler(commands::handler!())
        .build(tauri::generate_context!())
        .expect("failed to build Suna");
    log::info!(
        "启动计时: Tauri 初始化完成 (+{}ms)",
        boot.elapsed().as_millis()
    );

    // 本地知识 API 仅绑定 loopback，供桌面端集成和本地自动化使用。
    knowledge_api::start(app.handle().clone());

    app.run(|app_handle, event| match event {
        RunEvent::ExitRequested { api, .. } => {
            let stopped = app_handle
                .state::<SchedulerState>()
                .shutdown(Duration::from_secs(2));
            if !stopped {
                api.prevent_exit();
            } else {
                app_handle
                    .state::<agent_automation::AgentAutomationState>()
                    .request_shutdown();
            }
        }
        RunEvent::Exit => {
            app_handle
                .state::<agent_automation::AgentAutomationState>()
                .request_shutdown();
            let _ = tauri::async_runtime::block_on(
                app_handle
                    .state::<mcp_runtime::McpRuntimeState>()
                    .shutdown_all(),
            );
            app_handle.state::<SchedulerState>().request_shutdown();
        }
        _ => {}
    });
}

fn install_async_runtime() {
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .thread_name("suna-async")
        .thread_stack_size(SUNA_TOKIO_WORKER_STACK_BYTES)
        .build()
        .expect("failed to build Suna async runtime");
    let handle = runtime.handle().clone();
    let _ = Box::leak(Box::new(runtime));
    tauri::async_runtime::set(handle);
}

#[cfg(test)]
mod tests {
    use super::SUNA_TOKIO_WORKER_STACK_BYTES;

    #[test]
    fn async_runtime_stack_is_sized_for_desktop_agent_runs() {
        assert!(SUNA_TOKIO_WORKER_STACK_BYTES >= 8 * 1024 * 1024);
    }
}

pub(crate) mod microstructure_commands;

pub(crate) mod literature_discovery;

pub(crate) mod industrial_commands;
