//! Finds the user's Steam copy of Counter-Strike (app 10) and Half-Life
//! (app 70), so the engine can read their data in place with `-rodir` instead
//! of the user copying `valve/` and `cstrike/` around. Both install into the
//! same `Half-Life` folder. Read-only: nothing in Steam's folders is modified.

use crate::game::Game;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

const CS_APP_ID: &str = "10";
const HL_APP_ID: &str = "70";
/// StateFlags bit 2 (value 4) = "fully installed".
const STATE_FULLY_INSTALLED: u64 = 4;

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SteamStatus {
    /// Steam itself is installed.
    pub steam_installed: bool,
    /// Counter-Strike's manifest says it is fully installed.
    pub cs_installed: bool,
    /// Half-Life's manifest says it is fully installed.
    pub hl_installed: bool,
    /// Folder holding `valve/` and, with Counter-Strike, `cstrike/`
    /// (Steam's `common/Half-Life`).
    pub data_dir: Option<String>,
}

fn steam_root() -> Option<PathBuf> {
    let home = std::env::var_os("HOME")?;
    let root = Path::new(&home).join("Library/Application Support/Steam");
    root.is_dir().then_some(root)
}

/// Value of a `"key"  "value"` line in Valve's KeyValues text format.
fn kv_value<'a>(line: &'a str, key: &str) -> Option<&'a str> {
    let mut parts = line.split('"').filter(|s| !s.trim().is_empty());
    (parts.next()? == key).then_some(())?;
    parts.next()
}

/// Library folders from `steamapps/libraryfolders.vdf`, plus Steam's root.
fn libraries(root: &Path) -> Vec<PathBuf> {
    let mut libs = vec![root.to_path_buf()];
    if let Ok(text) = fs::read_to_string(root.join("steamapps/libraryfolders.vdf")) {
        for line in text.lines() {
            if let Some(path) = kv_value(line, "path") {
                let path = PathBuf::from(path.replace("\\\\", "\\"));
                if !libs.contains(&path) {
                    libs.push(path);
                }
            }
        }
    }
    libs
}

struct Manifest {
    install_dir: String,
    state_flags: u64,
}

fn parse_manifest(text: &str) -> Option<Manifest> {
    let mut install_dir = None;
    let mut state_flags = 0;
    for line in text.lines() {
        if let Some(v) = kv_value(line, "installdir") {
            install_dir = Some(v.to_string());
        } else if let Some(v) = kv_value(line, "StateFlags") {
            state_flags = v.parse().unwrap_or(0);
        }
    }
    Some(Manifest { install_dir: install_dir?, state_flags })
}

fn has_data(dir: &Path, game: Game) -> bool {
    crate::game::has_mod_data(&dir.join(game.dir()))
}

/// Install folder of a Steam app in this library, if it is fully installed.
fn installed_app(apps: &Path, app_id: &str) -> Option<PathBuf> {
    let text = fs::read_to_string(apps.join(format!("appmanifest_{app_id}.acf"))).ok()?;
    let manifest = parse_manifest(&text)?;
    (manifest.state_flags & STATE_FULLY_INSTALLED != 0).then(|| apps.join("common").join(&manifest.install_dir))
}

pub fn detect() -> SteamStatus {
    match steam_root() {
        Some(root) => detect_in(&libraries(&root)),
        None => SteamStatus { steam_installed: false, cs_installed: false, hl_installed: false, data_dir: None },
    }
}

fn detect_in(libraries: &[PathBuf]) -> SteamStatus {
    let mut status = SteamStatus { steam_installed: true, cs_installed: false, hl_installed: false, data_dir: None };
    for lib in libraries {
        let apps = lib.join("steamapps");
        // Counter-Strike needs Half-Life's base data (valve/) next to its own.
        let cs = installed_app(&apps, CS_APP_ID).filter(|d| has_data(d, Game::Valve) && has_data(d, Game::Cstrike));
        let hl = installed_app(&apps, HL_APP_ID).filter(|d| has_data(d, Game::Valve));
        status.cs_installed |= cs.is_some();
        status.hl_installed |= hl.is_some();
        // Prefer the folder that has Counter-Strike: it serves both games.
        if let Some(dir) = cs.or(hl.filter(|_| status.data_dir.is_none())) {
            status.data_dir = Some(dir.display().to_string());
        }
    }
    status
}

/// Is `dir` a usable read-only data folder? It needs Half-Life's `valve/`
/// (every game uses it); `cstrike/` is only needed to play Counter-Strike.
pub fn is_data_dir(dir: &Path) -> bool {
    has_data(dir, Game::Valve)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Inspects the real machine; run with `cargo test steam -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn live_detect() {
        println!("{:?}", detect());
    }

    fn manifest(dir: &str, flags: u32) -> String {
        format!("\"AppState\"\n{{\n\t\"StateFlags\"\t\t\"{flags}\"\n\t\"installdir\"\t\t\"{dir}\"\n}}\n")
    }

    #[test]
    fn detects_each_game_on_its_own() {
        let lib = std::env::temp_dir().join(format!("cs16l-steam-{}", std::process::id()));
        let _ = fs::remove_dir_all(&lib);
        let apps = lib.join("steamapps");
        let game = apps.join("common/Half-Life");
        fs::create_dir_all(game.join("valve")).unwrap();
        fs::create_dir_all(game.join("cstrike")).unwrap();
        let libs = [lib.clone()];

        assert_eq!(detect_in(&libs), SteamStatus { steam_installed: true, cs_installed: false, hl_installed: false, data_dir: None });

        // Only Half-Life owned: its folder is the data folder.
        fs::write(apps.join("appmanifest_70.acf"), manifest("Half-Life", 4)).unwrap();
        assert!(!detect_in(&libs).hl_installed, "the manifest alone is not the game data");
        fs::write(game.join("valve/liblist.gam"), b"").unwrap();
        let status = detect_in(&libs);
        assert!(status.hl_installed && !status.cs_installed);
        assert_eq!(status.data_dir.as_deref(), game.to_str());
        assert!(is_data_dir(&game));

        // Counter-Strike still downloading, then done.
        fs::write(apps.join("appmanifest_10.acf"), manifest("Half-Life", 1026)).unwrap();
        fs::write(game.join("cstrike/liblist.gam"), b"").unwrap();
        assert!(!detect_in(&libs).cs_installed);
        fs::write(apps.join("appmanifest_10.acf"), manifest("Half-Life", 4)).unwrap();
        let status = detect_in(&libs);
        assert!(status.cs_installed && status.hl_installed);
        assert_eq!(status.data_dir.as_deref(), game.to_str());
        fs::remove_dir_all(&lib).unwrap();
    }

    #[test]
    fn reads_keyvalues() {
        assert_eq!(kv_value("\t\t\"path\"\t\t\"/Users/x/Steam\"", "path"), Some("/Users/x/Steam"));
        assert_eq!(kv_value("\t\"appid\"\t\t\"10\"", "path"), None);
        assert_eq!(kv_value("{", "path"), None);
    }

    #[test]
    fn parses_cs_manifest() {
        let acf = "\"AppState\"\n{\n\t\"appid\"\t\t\"10\"\n\t\"name\"\t\t\"Counter-Strike\"\n\t\"StateFlags\"\t\t\"4\"\n\t\"installdir\"\t\t\"Half-Life\"\n}\n";
        let m = parse_manifest(acf).unwrap();
        assert_eq!(m.install_dir, "Half-Life");
        assert_eq!(m.state_flags & STATE_FULLY_INSTALLED, 4);
        let updating = acf.replace("\"4\"", "\"1026\"");
        assert_eq!(parse_manifest(&updating).unwrap().state_flags & STATE_FULLY_INSTALLED, 0);
    }
}
