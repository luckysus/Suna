//! 在线更新：并行查询 GitHub / Gitee Releases，下载 NSIS 安装包并静默覆盖安装。
//! 流程对齐 OringinFix（自定义检查/下载/安装，不走 tauri-plugin-updater）。

use crate::providers::http::{build_client, HttpClientConfig};
use chrono::Utc;
use futures_util::StreamExt;
use reqwest::StatusCode;
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const GITHUB_API: &str = "https://api.github.com/repos/luckysus/Suna/releases/latest";
const GITEE_API: &str = "https://gitee.com/api/v5/repos/neusu/Suna/releases/latest";
const GITHUB_RELEASES: &str = "https://github.com/luckysus/Suna/releases";
const GITEE_RELEASES: &str = "https://gitee.com/neusu/Suna/releases";
const SETUP_PREFIX: &str = "Suna-";
const SETUP_SUFFIX: &str = "-setup.exe";
const USER_AGENT: &str = "Suna-update";

#[derive(Debug, Clone, Serialize)]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: Option<String>,
    pub update_available: bool,
    pub release_url: Option<String>,
    pub download_url: Option<String>,
    pub source: Option<String>,
    pub published_at: Option<String>,
    pub checked_at: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct UpdateDownloadProgress {
    pub percent: Option<u8>,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
}

#[derive(Clone)]
struct RemoteRelease {
    version: String,
    url: String,
    download_url: Option<String>,
    published_at: Option<String>,
    source: &'static str,
}

#[derive(Debug, Deserialize)]
struct ReleaseResponse {
    tag_name: String,
    html_url: Option<String>,
    published_at: Option<String>,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    assets: Vec<AssetJson>,
}

#[derive(Debug, Deserialize)]
struct AssetJson {
    name: String,
    browser_download_url: Option<String>,
}

fn version_tuple(value: &str) -> Option<(u64, u64, u64)> {
    let trimmed = normalize_version(value);
    let mut parts = trimmed.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next()?.parse().ok()?;
    let patch = parts.next()?.split(['-', '+']).next()?.parse().ok()?;
    Some((major, minor, patch))
}

fn normalize_version(value: &str) -> String {
    value
        .trim()
        .trim_start_matches(['v', 'V'])
        .split(|c: char| c == '-' || c == '+' || c.is_whitespace())
        .next()
        .unwrap_or("0")
        .to_string()
}

fn cmp_version(a: &str, b: &str) -> Ordering {
    match (version_tuple(a), version_tuple(b)) {
        (Some(left), Some(right)) => left.cmp(&right),
        _ => normalize_version(a).cmp(&normalize_version(b)),
    }
}

fn pick_setup_asset(assets: &[AssetJson]) -> Option<String> {
    assets
        .iter()
        .find(|asset| {
            let name = asset.name.to_ascii_lowercase();
            name.starts_with(&SETUP_PREFIX.to_ascii_lowercase())
                && name.ends_with(SETUP_SUFFIX)
                && name.ends_with(".exe")
        })
        .and_then(|asset| asset.browser_download_url.clone())
        .or_else(|| {
            assets.iter().find_map(|asset| {
                let name = asset.name.to_ascii_lowercase();
                if name.contains("setup") && name.ends_with(".exe") {
                    asset.browser_download_url.clone()
                } else {
                    None
                }
            })
        })
}

fn validate_download_url(url: &str) -> Result<(), String> {
    let parsed =
        reqwest::Url::parse(url).map_err(|error| format!("invalid download url: {error}"))?;
    if parsed.scheme() != "https" {
        return Err("download url must use https".into());
    }
    let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
    const ALLOWED: &[&str] = &[
        "github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "gitee.com",
    ];
    if ALLOWED
        .iter()
        .any(|allowed| host == *allowed || host.ends_with(&format!(".{allowed}")))
    {
        Ok(())
    } else {
        Err(format!("download host is not allowed: {host}"))
    }
}

fn installer_temp_path(version: &str) -> PathBuf {
    let safe =
        normalize_version(version).replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_");
    std::env::temp_dir().join(format!("{SETUP_PREFIX}{safe}{SETUP_SUFFIX}"))
}

/// 启动时清掉 %TEMP% 里遗留的安装包。
pub fn sweep_temp_installers() {
    let Ok(entries) = std::fs::read_dir(std::env::temp_dir()) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(text) = name.to_str() else {
            continue;
        };
        let lower = text.to_ascii_lowercase();
        if lower.starts_with(&SETUP_PREFIX.to_ascii_lowercase()) && lower.ends_with(SETUP_SUFFIX) {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

async fn fetch_one(
    client: &reqwest::Client,
    api: &str,
    fallback_url: &str,
    source: &'static str,
    accept: &str,
) -> Result<Option<RemoteRelease>, String> {
    let response = client
        .get(api)
        .header(reqwest::header::ACCEPT, accept)
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .send()
        .await
        .map_err(|error| format!("{source}: {error}"))?;
    if response.status() == StatusCode::NOT_FOUND {
        return Ok(None);
    }
    if response.status() != StatusCode::OK {
        return Err(format!("{source}: HTTP {}", response.status()));
    }
    let release = response
        .json::<ReleaseResponse>()
        .await
        .map_err(|error| format!("{source}: decode failed: {error}"))?;
    if release.draft || release.prerelease {
        return Ok(None);
    }
    Ok(Some(RemoteRelease {
        version: normalize_version(&release.tag_name),
        url: release.html_url.unwrap_or_else(|| fallback_url.to_string()),
        download_url: pick_setup_asset(&release.assets),
        published_at: release.published_at,
        source,
    }))
}

async fn fetch_both(client: &reqwest::Client) -> Result<Vec<RemoteRelease>, String> {
    let github = fetch_one(
        client,
        GITHUB_API,
        GITHUB_RELEASES,
        "GitHub",
        "application/vnd.github+json",
    );
    let gitee = fetch_one(
        client,
        GITEE_API,
        GITEE_RELEASES,
        "Gitee",
        "application/json",
    );
    let (github, gitee) = tokio::join!(github, gitee);

    let mut remotes = Vec::new();
    let mut errors = Vec::new();
    match github {
        Ok(Some(remote)) => remotes.push(remote),
        Ok(None) => {}
        Err(error) => errors.push(error),
    }
    match gitee {
        Ok(Some(remote)) => remotes.push(remote),
        Ok(None) => {}
        Err(error) => errors.push(error),
    }

    if remotes.is_empty() {
        if errors.is_empty() {
            return Err("GitHub / Gitee 均未找到可用稳定版本".into());
        }
        return Err(errors.join("；"));
    }
    Ok(remotes)
}

fn pick_best(remotes: Vec<RemoteRelease>) -> RemoteRelease {
    remotes
        .into_iter()
        .max_by(|left, right| {
            cmp_version(&left.version, &right.version)
                .then_with(|| {
                    left.download_url
                        .is_some()
                        .cmp(&right.download_url.is_some())
                })
                .then_with(|| (left.source == "GitHub").cmp(&(right.source == "GitHub")))
        })
        .expect("non-empty remotes")
}

#[tauri::command]
pub async fn check_for_updates() -> Result<UpdateCheckResult, String> {
    let current_version = env!("CARGO_PKG_VERSION").to_string();
    let checked_at = Utc::now().to_rfc3339();
    let client = build_client(&HttpClientConfig {
        request_timeout: Duration::from_secs(12),
        ..HttpClientConfig::default()
    })
    .map_err(|error| format!("create update client failed: {error}"))?;

    let remotes = fetch_both(&client).await?;
    let best = pick_best(remotes);
    let update_available = cmp_version(&current_version, &best.version) == Ordering::Less;

    Ok(UpdateCheckResult {
        current_version,
        latest_version: Some(best.version),
        update_available,
        release_url: Some(best.url),
        download_url: if update_available {
            best.download_url
        } else {
            None
        },
        source: Some(best.source.to_string()),
        published_at: best.published_at,
        checked_at,
    })
}

#[tauri::command]
pub async fn download_update_installer(
    app: AppHandle,
    download_url: String,
    version: String,
) -> Result<String, String> {
    validate_download_url(&download_url)?;
    let path = installer_temp_path(&version);
    if path.exists() {
        let _ = std::fs::remove_file(&path);
    }

    let client = build_client(&HttpClientConfig {
        request_timeout: Duration::from_secs(180),
        ..HttpClientConfig::default()
    })
    .map_err(|error| format!("create download client failed: {error}"))?;

    let response = client
        .get(&download_url)
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .send()
        .await
        .map_err(|error| format!("下载失败：{error}"))?;
    if !response.status().is_success() {
        return Err(format!("下载失败：HTTP {}", response.status()));
    }

    let total = response.content_length().filter(|&n| n > 0);
    let mut stream = response.bytes_stream();
    let mut file =
        std::fs::File::create(&path).map_err(|error| format!("无法写入临时文件：{error}"))?;
    let mut downloaded = 0_u64;
    let mut last_percent: Option<u8> = None;

    let _ = app.emit(
        "update-download-progress",
        &UpdateDownloadProgress {
            percent: total.map(|_| 0),
            downloaded_bytes: 0,
            total_bytes: total,
        },
    );

    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|error| {
            let _ = std::fs::remove_file(&path);
            format!("写入失败：{error}")
        })?;
        file.write_all(&chunk).map_err(|error| {
            let _ = std::fs::remove_file(&path);
            format!("写入失败：{error}")
        })?;
        downloaded = downloaded.saturating_add(chunk.len() as u64);
        let percent = total
            .map(|total_bytes| ((downloaded.saturating_mul(100)) / total_bytes).min(100) as u8);
        if percent != last_percent {
            last_percent = percent;
            let _ = app.emit(
                "update-download-progress",
                &UpdateDownloadProgress {
                    percent,
                    downloaded_bytes: downloaded,
                    total_bytes: total,
                },
            );
        }
    }

    file.flush().map_err(|error| {
        let _ = std::fs::remove_file(&path);
        format!("写入失败：{error}")
    })?;

    if let Some(total_bytes) = total {
        if downloaded < total_bytes {
            let _ = std::fs::remove_file(&path);
            return Err(format!("下载不完整（{downloaded}/{total_bytes}）"));
        }
    }

    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn install_downloaded_update(installer_path: String) -> Result<(), String> {
    let path = PathBuf::from(installer_path);
    if !path.is_file() {
        return Err("安装包不存在，请重新下载".into());
    }
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if !(name.starts_with(&SETUP_PREFIX.to_ascii_lowercase()) && name.ends_with(SETUP_SUFFIX)) {
        return Err("安装包文件名无效".into());
    }
    launch_silent_installer(&path)
}

#[cfg(windows)]
fn launch_silent_installer(path: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;

    let path_str = path.to_string_lossy().replace('"', "");
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const DETACHED_PROCESS: u32 = 0x0000_0008;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
    let cmdline = format!(
        "start \"\" /wait \"{path_str}\" /S /AUTORUN=1 & del /f /q \"{path_str}\" >nul 2>&1"
    );
    std::process::Command::new("cmd")
        .args(["/C", &cmdline])
        .creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP)
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("无法启动安装程序：{error}"))
}

#[cfg(not(windows))]
fn launch_silent_installer(_path: &Path) -> Result<(), String> {
    Err("在线安装目前仅支持 Windows".into())
}

#[cfg(test)]
mod tests {
    use super::{
        cmp_version, normalize_version, pick_setup_asset, validate_download_url, AssetJson,
    };
    use std::cmp::Ordering;

    #[test]
    fn parses_release_versions_with_tags_and_metadata() {
        assert_eq!(normalize_version("v1.2.3-beta"), "1.2.3");
        assert_eq!(cmp_version("1.0.0", "1.0.1"), Ordering::Less);
        assert_eq!(cmp_version("1.2.3", "1.2.3"), Ordering::Equal);
    }

    #[test]
    fn picks_suna_setup_asset() {
        let assets = vec![
            AssetJson {
                name: "notes.txt".into(),
                browser_download_url: Some("https://x/notes".into()),
            },
            AssetJson {
                name: "Suna-1.0.1-setup.exe".into(),
                browser_download_url: Some("https://github.com/luckysus/Suna/releases/download/v1.0.1/Suna-1.0.1-setup.exe".into()),
            },
        ];
        assert!(pick_setup_asset(&assets)
            .unwrap()
            .ends_with("Suna-1.0.1-setup.exe"));
    }

    #[test]
    fn rejects_untrusted_download_hosts() {
        assert!(validate_download_url(
            "https://github.com/luckysus/Suna/releases/download/v1.0.1/Suna-1.0.1-setup.exe"
        )
        .is_ok());
        assert!(validate_download_url("https://evil.example/payload.exe").is_err());
        assert!(validate_download_url("http://github.com/luckysus/Suna/a.exe").is_err());
    }
}
