//! Everything the launcher needs to know about a Xash3D install and the games
//! it can run (Counter-Strike through cs16-client, Half-Life through the
//! engine's own Half-Life libraries).
//!
//! The launcher never ships game files: the user points it at their own
//! Xash3D folder (engine + Steam `valve/` and `cstrike/`), and these helpers
//! inspect and lightly maintain that folder.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::Command;

const ENGINE_BIN: &str = "xash3d";
const ENGINE_LIB: &str = "libxash.dylib";
const QUARANTINE_ATTR: &str = "com.apple.quarantine";

/// A game the launcher can start. Each one is a folder the engine loads
/// with `-game` and keeps its own config, saves and server history in.
#[derive(Debug, Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum Game {
    /// Counter-Strike 1.6 (`cstrike/`, needs cs16-client).
    #[default]
    Cstrike,
    /// Half-Life (`valve/`, needs the engine's Half-Life libraries).
    Valve,
}

impl Game {
    /// The game's folder inside the install and the data folder.
    pub fn dir(self) -> &'static str {
        match self {
            Game::Cstrike => "cstrike",
            Game::Valve => "valve",
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameDirStatus {
    /// `xash3d` binary is present.
    pub engine: bool,
    /// `xash3d` has the executable bit set.
    pub executable: bool,
    /// macOS Gatekeeper quarantine flag is set on the engine.
    pub quarantined: bool,
    /// Steam `valve/` folder is present.
    pub valve: bool,
    /// Steam `cstrike/` folder is present.
    pub cstrike: bool,
    /// cs16-client is installed into `cstrike/cl_dlls`.
    pub client: bool,
    /// YaPB bots are installed into `cstrike/dlls`.
    pub bots: bool,
    /// The Half-Life libraries for this Mac are in `valve/dlls` and `valve/cl_dlls`.
    pub hl_libs: bool,
    /// Half-Life's single-player maps are present (the campaign can be started).
    pub campaign: bool,
    /// Engine remembers the window's display in `vid_display` (FWGS PR #2848).
    pub supports_display: bool,
    /// Counter-Strike can be launched.
    pub cs_ready: bool,
    /// Half-Life can be launched.
    pub hl_ready: bool,
    /// At least one game can be launched.
    pub ok: bool,
}

impl GameDirStatus {
    pub fn ready(&self, game: Game) -> bool {
        match game {
            Game::Cstrike => self.cs_ready,
            Game::Valve => self.hl_ready,
        }
    }
}

pub fn engine_path(dir: &Path) -> PathBuf {
    dir.join(ENGINE_BIN)
}

/// `data_dir` is an optional read-only folder with `valve/` and, for
/// Counter-Strike, `cstrike/` (Steam's copy), used through the engine's `-rodir`.
pub fn check(dir: &Path, data_dir: Option<&Path>) -> GameDirStatus {
    let shared = data_dir.filter(|d| crate::steam::is_data_dir(d));
    let has_data = |game: Game| {
        has_mod_data(&dir.join(game.dir())) || shared.is_some_and(|d| has_mod_data(&d.join(game.dir())))
    };
    let engine = engine_path(dir);
    let has_engine = engine.is_file();
    let executable = has_engine
        && fs::metadata(&engine)
            .map(|m| m.permissions().mode() & 0o111 != 0)
            .unwrap_or(false);
    let quarantined = has_engine && has_quarantine(&engine);
    // The folders alone are not enough: an engine/client install has valve/
    // and cstrike/ with just libraries, and the engine needs the real game.
    let valve = has_data(Game::Valve);
    let cstrike = has_data(Game::Cstrike);
    // cs16-client = its libraries plus its resource pack (menu, HUD); without
    // extras.pk3 the game shows the wrong menu and crashes.
    let client = any_file(&dir.join("cstrike/cl_dlls"), &["client_arm64.dylib", "client.dylib"])
        && dir.join("cstrike/extras.pk3").is_file();
    let bots = any_file(&dir.join("cstrike/dlls"), &["yapb_arm64.dylib", "yapb.dylib"]);
    // The engine's own Half-Life game and client libraries. They must be in
    // the install: Steam's copies are for another architecture.
    let hl_libs = any_file(&dir.join("valve/dlls"), &["hl_arm64.dylib", "hl.dylib"])
        && any_file(&dir.join("valve/cl_dlls"), &["client_arm64.dylib", "client.dylib"]);
    let campaign = std::iter::once(dir)
        .chain(shared)
        .any(|base| base.join("valve/maps").join(format!("{CAMPAIGN_START_MAP}.bsp")).is_file());
    // Engines that remember the window's display register the vid_display cvar
    // (its name is stored as a C string, hence the surrounding NULs).
    let supports_display = file_contains(&dir.join(ENGINE_LIB), b"\0vid_display\0");

    let engine_ok = has_engine && executable && !quarantined;
    let cs_ready = engine_ok && valve && cstrike && client;
    let hl_ready = engine_ok && valve && hl_libs;
    GameDirStatus {
        engine: has_engine,
        executable,
        quarantined,
        valve,
        cstrike,
        client,
        bots,
        hl_libs,
        campaign,
        supports_display,
        cs_ready,
        hl_ready,
        ok: cs_ready || hl_ready,
    }
}

/// First map of Half-Life's campaign (`startmap` in valve/liblist.gam).
const CAMPAIGN_START_MAP: &str = "c0a0";

/// A game folder with its data (every GoldSrc mod has a `liblist.gam`).
pub fn has_mod_data(mod_dir: &Path) -> bool {
    mod_dir.join("liblist.gam").is_file() || mod_dir.join("gameinfo.txt").is_file()
}

/// Makes the engine executable and clears the Gatekeeper quarantine flag
/// from the whole folder (engine, dylibs, cs16-client libraries).
pub fn fix(dir: &Path) -> Result<(), String> {
    let engine = engine_path(dir);
    if !engine.is_file() {
        return Err("No se encontró xash3d en esa carpeta".into());
    }

    let mut perms = fs::metadata(&engine).map_err(|e| e.to_string())?.permissions();
    perms.set_mode(perms.mode() | 0o755);
    fs::set_permissions(&engine, perms).map_err(|e| e.to_string())?;

    let status = Command::new("/usr/bin/xattr")
        .args(["-dr", QUARANTINE_ATTR])
        .arg(dir)
        .status()
        .map_err(|e| e.to_string())?;
    if !status.success() {
        return Err("No se pudo quitar la cuarentena de macOS".into());
    }
    Ok(())
}

fn has_quarantine(path: &Path) -> bool {
    Command::new("/usr/bin/xattr")
        .args(["-p", QUARANTINE_ATTR])
        .arg(path)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

fn any_file(dir: &Path, names: &[&str]) -> bool {
    names.iter().any(|n| dir.join(n).is_file())
}

fn file_contains(path: &Path, needle: &[u8]) -> bool {
    fs::read(path)
        .map(|data| data.windows(needle.len()).any(|w| w == needle))
        .unwrap_or(false)
}

// ---------------------------------------------------------------------------
// Cvars in each game's config.cfg (player name, crosshair, HUD colour)
// ---------------------------------------------------------------------------

fn config_path(dir: &Path, game: Game) -> PathBuf {
    dir.join(game.dir()).join("config.cfg")
}

/// Value of `name "value"` if this config line sets the cvar `name`.
fn parse_cvar_line(line: &str, name: &str) -> Option<String> {
    let rest = line.trim_start().strip_prefix(name)?;
    if !rest.starts_with(char::is_whitespace) {
        return None; // e.g. `name_tag` when looking for `name`
    }
    let rest = rest.trim_start().strip_prefix('"')?;
    let end = rest.find('"')?;
    Some(rest[..end].to_string())
}

/// Reads the given cvars from the game's `config.cfg`; missing ones are left out.
pub fn read_cvars(dir: &Path, game: Game, names: &[&str]) -> HashMap<String, String> {
    let text = fs::read_to_string(config_path(dir, game)).unwrap_or_default();
    let mut out = HashMap::new();
    for line in text.lines() {
        for name in names {
            if !out.contains_key(*name) {
                if let Some(value) = parse_cvar_line(line, name) {
                    out.insert(name.to_string(), value);
                }
            }
        }
    }
    out
}

/// Sets cvars in `config.cfg`, replacing their existing lines and appending
/// new ones. The game execs this file at startup and rewrites it on exit, so
/// only call this while the game is not running. Values must already be safe.
pub fn write_cvars(dir: &Path, game: Game, values: &[(&str, String)]) -> Result<(), String> {
    fs::create_dir_all(dir.join(game.dir())).map_err(|e| e.to_string())?;
    write_cvars_to(&config_path(dir, game), values)
}

/// Monitor the window opens on, as the engine stores it in the game's
/// `video.cfg` (`vid_display`, an SDL display index). Only for engines that
/// support it.
pub fn write_display(dir: &Path, game: Game, display: u32) -> Result<(), String> {
    let folder = dir.join(game.dir());
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    write_cvars_to(&folder.join("video.cfg"), &[("vid_display", display.to_string())])
}

fn write_cvars_to(path: &Path, values: &[(&str, String)]) -> Result<(), String> {
    let text = fs::read_to_string(path).unwrap_or_default();
    if path.is_file() {
        // Safety net for every edit the launcher makes to the user's configs.
        let mut backup = path.as_os_str().to_owned();
        backup.push(".deagle.bak");
        fs::copy(path, PathBuf::from(backup)).map_err(|e| e.to_string())?;
    }
    let mut pending: Vec<&(&str, String)> = values.iter().collect();

    let mut lines: Vec<String> = text
        .lines()
        .map(|line| {
            if let Some(i) = pending.iter().position(|(name, _)| parse_cvar_line(line, name).is_some()) {
                let (name, value) = pending.remove(i);
                format!("{name} \"{value}\"")
            } else {
                line.to_string()
            }
        })
        .collect();
    lines.extend(pending.iter().map(|(name, value)| format!("{name} \"{value}\"")));

    let mut out = lines.join("\n");
    out.push('\n');
    fs::write(path, out).map_err(|e| e.to_string())
}

/// The config to read from: the install's own, or the shared data folder's
/// until the game has written one locally.
pub fn config_base<'a>(dir: &'a Path, data_dir: Option<&'a Path>, game: Game) -> &'a Path {
    match data_dir {
        Some(data) if !config_path(dir, game).is_file() && config_path(data, game).is_file() => data,
        _ => dir,
    }
}

/// Before the first edit of an install that reads its data from elsewhere,
/// start from that data folder's config.cfg instead of an empty file
/// (an almost empty config.cfg would wipe the player's key bindings).
pub fn seed_config(dir: &Path, data_dir: Option<&Path>, game: Game) -> Result<(), String> {
    let base = config_base(dir, data_dir, game);
    if base != dir {
        fs::create_dir_all(dir.join(game.dir())).map_err(|e| e.to_string())?;
        fs::copy(config_path(base, game), config_path(dir, game)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Reads the `name "..."` cvar the game saved in its `config.cfg`.
pub fn read_name(dir: &Path, game: Game) -> Option<String> {
    read_cvars(dir, game, &["name"]).remove("name")
}

/// Strips characters that would break out of the quoted cvar value or
/// inject extra console commands, and applies the engine's length limit.
pub fn sanitize_name(name: &str) -> String {
    name.chars()
        .filter(|c| !matches!(c, '"' | ';' | '\\') && !c.is_control())
        .take(31)
        .collect::<String>()
        .trim()
        .to_string()
}

/// Writes the player name into the game's `config.cfg`.
pub fn write_name(dir: &Path, game: Game, name: &str) -> Result<(), String> {
    let name = sanitize_name(name);
    if name.is_empty() {
        return Ok(());
    }
    write_cvars(dir, game, &[("name", name)])
}

/// Crosshair (cs16-client enhanced and classic) and HUD colour cvars the
/// launcher's crosshair editor may read and write. Nothing else is touched.
pub const CROSSHAIR_CVARS: &[&str] = &[
    "xhair_enable",
    "xhair_color",
    "xhair_size",
    "xhair_gap",
    "xhair_thick",
    "xhair_pad",
    "xhair_dot",
    "xhair_t",
    "xhair_additive",
    "xhair_dynamic_scale",
    "xhair_gap_useweaponvalue",
    "xhair_dynamic_move",
    "cl_crosshair_color",
    "cl_crosshair_size",
    "cl_crosshair_translucent",
    "cl_dynamiccrosshair",
    "hud_color",
];

/// Numbers (`-2`, `0.5`, `0 255 0 255`) or a single lowercase word
/// (`auto`, `small`): nothing that could close the quotes or chain commands.
pub fn is_safe_cvar_value(value: &str) -> bool {
    let numeric = value.chars().all(|c| c.is_ascii_digit() || matches!(c, ' ' | '.' | '-'));
    let word = value.chars().all(|c| c.is_ascii_lowercase());
    !value.is_empty() && value.len() <= 32 && (numeric || word)
}

/// Validates and writes crosshair/HUD cvars.
pub fn write_crosshair(dir: &Path, values: &HashMap<String, String>) -> Result<(), String> {
    let mut checked: Vec<(&str, String)> = Vec::new();
    for (name, value) in values {
        let known = CROSSHAIR_CVARS
            .iter()
            .find(|n| *n == name)
            .ok_or_else(|| format!("Variable no permitida: {name}"))?;
        let value = value.trim();
        if !is_safe_cvar_value(value) {
            return Err(format!("Valor inválido para {name}: {value}"));
        }
        checked.push((known, value.to_string()));
    }
    checked.sort_by_key(|(name, _)| *name); // stable output for appended lines
    write_cvars(dir, Game::Cstrike, &checked)
}

// ---------------------------------------------------------------------------
// Servers and maps
// ---------------------------------------------------------------------------

/// Servers from the game's in-game history (`history_servers.lst`), most
/// recently added first. Each line is `address protocol`.
pub fn recent_servers(dir: &Path, game: Game) -> Vec<String> {
    let Ok(text) = fs::read_to_string(dir.join(game.dir()).join("history_servers.lst")) else {
        return Vec::new();
    };
    let mut servers: Vec<String> = Vec::new();
    for addr in text.lines().rev().filter_map(|l| l.split_whitespace().next()) {
        if is_valid_address(addr) && !servers.iter().any(|s| s == addr) {
            servers.push(addr.to_string());
        }
    }
    servers
}

/// Playable multiplayer maps in `cstrike/maps` (de_, cs_ and as_ maps).
pub fn list_maps(dir: &Path) -> Vec<String> {
    let Ok(entries) = fs::read_dir(dir.join("cstrike/maps")) else {
        return Vec::new();
    };
    let mut maps: Vec<String> = entries
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let path = e.path();
            if path.extension()? != "bsp" {
                return None;
            }
            let stem = path.file_stem()?.to_str()?.to_string();
            let playable = ["de_", "cs_", "as_"].iter().any(|p| stem.starts_with(p));
            (playable && is_valid_map(&stem)).then_some(stem)
        })
        .collect();
    maps.sort();
    maps
}

/// `host`, `host:port`, IPv4 — no spaces or `;` that could inject commands.
pub fn is_valid_address(addr: &str) -> bool {
    !addr.is_empty()
        && addr.len() <= 255
        && addr.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | ':' | '-'))
}

pub fn is_valid_map(map: &str) -> bool {
    !map.is_empty()
        && map.len() <= 64
        && map.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-'))
}

// ---------------------------------------------------------------------------
// Installed versions (for the update checker)
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EngineVersion {
    pub build: u32,
    pub commit: String,
    pub branch: String,
    pub platform: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledVersions {
    /// From the header the engine writes into its .cfg files.
    pub engine: Option<EngineVersion>,
    /// Unix seconds when cs16-client's library was built / installed.
    pub client_built_at: Option<u64>,
}

/// Parses `Generated by Xash3D FWGS (4045, 7d87d65, master, apple-arm64)`.
fn parse_engine_header(text: &str) -> Option<EngineVersion> {
    let start = text.find("Generated by Xash3D FWGS (")? + "Generated by Xash3D FWGS (".len();
    let end = start + text[start..].find(')')?;
    let parts: Vec<&str> = text[start..end].split(',').map(str::trim).collect();
    let [build, commit, branch, platform] = parts.as_slice() else {
        return None;
    };
    if !commit.chars().all(|c| c.is_ascii_hexdigit()) || commit.len() < 7 {
        return None;
    }
    Some(EngineVersion {
        build: build.parse().ok()?,
        commit: commit.to_string(),
        branch: branch.to_string(),
        platform: platform.to_string(),
    })
}

fn modified_secs(path: &Path) -> Option<u64> {
    let time = fs::metadata(path).ok()?.modified().ok()?;
    Some(time.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs())
}

pub fn installed_versions(dir: &Path) -> InstalledVersions {
    let engine = ["cstrike/video.cfg", "cstrike/config.cfg", "cstrike/opengl.cfg", "valve/video.cfg", "valve/config.cfg"]
        .iter()
        .filter_map(|f| fs::read(dir.join(f)).ok())
        .find_map(|bytes| parse_engine_header(&String::from_utf8_lossy(&bytes)));
    let client_built_at = ["client_arm64.dylib", "client.dylib"]
        .iter()
        .find_map(|f| modified_secs(&dir.join("cstrike/cl_dlls").join(f)));
    InstalledVersions { engine, client_built_at }
}

// ---------------------------------------------------------------------------
// UI sound effects
// ---------------------------------------------------------------------------

/// Sound effects the launcher can play. They are read from the user's own game
/// install at runtime and never shipped with the launcher (they belong to
/// Valve). Only these fixed paths can be read: no arbitrary file access.
/// The menu sounds are shared; the action sounds follow the selected game.
pub fn sound_file(game: Game, name: &str) -> Option<&'static str> {
    Some(match (name, game) {
        ("click", _) => "valve/sound/common/launch_select2.wav",
        ("open", _) => "valve/sound/common/launch_upmenu1.wav",
        ("close", _) => "valve/sound/common/launch_dnmenu1.wav",
        ("select", _) => "valve/sound/common/wpn_moveselect.wav",
        ("deny", _) => "valve/sound/common/wpn_denyselect.wav",
        ("connect", Game::Cstrike) => "cstrike/sound/weapons/deagle-2.wav",
        ("bots", Game::Cstrike) => "cstrike/sound/radio/locknload.wav",
        ("launch", Game::Cstrike) => "cstrike/sound/radio/letsgo.wav",
        ("shuffle", Game::Cstrike) => "cstrike/sound/weapons/de_clipin.wav",
        ("connect", Game::Valve) => "valve/sound/weapons/357_shot1.wav",
        ("launch", Game::Valve) => "valve/sound/fvox/bell.wav",
        ("newgame", Game::Valve) => "valve/sound/items/suitchargeok1.wav",
        ("continue", Game::Valve) => "valve/sound/items/gunpickup2.wav",
        ("training", Game::Valve) => "valve/sound/fvox/boop.wav",
        _ => return None,
    })
}

/// Sound files are a few KB; anything bigger is not what we expect.
const MAX_SOUND_BYTES: u64 = 2 * 1024 * 1024;

/// Looks in the install first and then in the shared data folder (Steam's),
/// where the sounds live when the install reads its data through -rodir.
pub fn read_sound(dir: &Path, data_dir: Option<&Path>, game: Game, name: &str) -> Result<Vec<u8>, String> {
    let rel = sound_file(game, name).ok_or_else(|| format!("Sonido desconocido: {name}"))?;
    read_game_file(dir, data_dir, rel, MAX_SOUND_BYTES)
}

/// Reads a small file of the user's game: from the install first and then
/// from the shared data folder (Steam's). `rel` is always one of the
/// launcher's own fixed paths, never user input.
fn read_game_file(dir: &Path, data_dir: Option<&Path>, rel: &str, max_bytes: u64) -> Result<Vec<u8>, String> {
    let shared = data_dir.filter(|d| crate::steam::is_data_dir(d));
    let path = std::iter::once(dir)
        .chain(shared)
        .map(|base| base.join(rel))
        .find(|p| p.is_file())
        .ok_or_else(|| format!("No se encontró {rel}"))?;
    let len = fs::metadata(&path).map_err(|e| e.to_string())?.len();
    if len > max_bytes {
        return Err(format!("Archivo demasiado grande: {rel}"));
    }
    fs::read(&path).map_err(|e| e.to_string())
}

/// The game's own icon (`game.ico`), shown next to its name in the game
/// list. Like the sounds, it is read from the user's copy and never shipped.
pub fn read_icon(dir: &Path, data_dir: Option<&Path>, game: Game) -> Result<Vec<u8>, String> {
    const MAX_ICON_BYTES: u64 = 512 * 1024;
    read_game_file(dir, data_dir, &format!("{}/game.ico", game.dir()), MAX_ICON_BYTES)
}

// ---------------------------------------------------------------------------
// Half-Life saved games
// ---------------------------------------------------------------------------

/// Where the engine writes saved games, inside the game's folder.
const SAVE_DIR: &str = "valve/save";
/// Enough to reach the header of any save; the rest of the file is the level state.
const SAVE_HEADER_BYTES: u64 = 1024 * 1024;
const MAX_SAVES: usize = 100;
/// "JSAV", little-endian.
const SAVE_MAGIC: u32 = u32::from_le_bytes(*b"JSAV");
const SAVE_VERSION: u32 = 0x0071;

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SaveInfo {
    /// File name without `.sav`: what the engine's `load` command takes.
    pub name: String,
    /// Map the game was saved on (e.g. `c1a0`).
    pub map: Option<String>,
    /// The title the game stored with the save, when it is readable text
    /// (Half-Life stores a `#C1A0TITLE` key instead; the map tells the chapter).
    pub title: Option<String>,
    /// Play time when it was saved, as the game wrote it (`mm:ss`).
    pub elapsed: Option<String>,
    /// Unix seconds.
    pub modified: u64,
    /// The engine saved a screenshot (`<name>.bmp`) next to it.
    pub has_shot: bool,
}

/// Save names the launcher passes to the engine's `load` command.
pub fn is_valid_save_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-'))
}

/// Half-Life saved games in the install, newest first.
pub fn list_saves(dir: &Path) -> Vec<SaveInfo> {
    let folder = dir.join(SAVE_DIR);
    let Ok(entries) = fs::read_dir(&folder) else {
        return Vec::new();
    };
    let mut saves: Vec<SaveInfo> = entries
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let path = e.path();
            if !path.extension()?.eq_ignore_ascii_case("sav") {
                return None;
            }
            let name = path.file_stem()?.to_str()?.to_string();
            if !is_valid_save_name(&name) {
                return None;
            }
            let (map, comment) = read_save_header(&path)?;
            let (title, elapsed) = comment.as_deref().map(split_save_comment).unwrap_or_default();
            Some(SaveInfo {
                has_shot: folder.join(format!("{name}.bmp")).is_file(),
                modified: modified_secs(&path).unwrap_or(0),
                name,
                map,
                title,
                elapsed,
            })
        })
        .collect();
    saves.sort_by(|a, b| b.modified.cmp(&a.modified).then_with(|| a.name.cmp(&b.name)));
    saves.truncate(MAX_SAVES);
    saves
}

/// Splits the comment the game stores with a save, `<title>   <mm:ss>`, into
/// a readable title (if it is not just a `#TITLE` key) and the play time.
fn split_save_comment(comment: &str) -> (Option<String>, Option<String>) {
    let is_time = |t: &str| {
        t.split_once(':').is_some_and(|(m, s)| {
            !m.is_empty() && s.len() == 2 && m.chars().chain(s.chars()).all(|c| c.is_ascii_digit())
        })
    };
    let (title, elapsed) = match comment.trim().rsplit_once(char::is_whitespace) {
        Some((title, last)) if is_time(last) => (title.trim(), Some(last.to_string())),
        _ if is_time(comment.trim()) => ("", Some(comment.trim().to_string())),
        _ => (comment.trim(), None),
    };
    let title = (!title.is_empty() && !title.starts_with('#')).then(|| title.to_string());
    (title, elapsed)
}

/// Map and comment of a save, or `None` if the file is not a save the engine
/// would load.
fn read_save_header(path: &Path) -> Option<(Option<String>, Option<String>)> {
    use std::io::Read;
    let mut bytes = Vec::new();
    fs::File::open(path).ok()?.take(SAVE_HEADER_BYTES).read_to_end(&mut bytes).ok()?;
    parse_save_header(&bytes)
}

/// Reads the `GameHeader` block at the start of a GoldSrc/Xash3D save:
/// magic, version, data size, then a table of NUL-terminated field names
/// followed by fields of `u16 size, u16 name index, data`.
fn parse_save_header(bytes: &[u8]) -> Option<(Option<String>, Option<String>)> {
    let int = |at: usize| Some(u32::from_le_bytes(bytes.get(at..at + 4)?.try_into().ok()?));
    if int(0)? != SAVE_MAGIC || int(4)? != SAVE_VERSION {
        return None;
    }
    let token_count = int(12)? as usize;
    let token_size = int(16)? as usize;
    let tokens = bytes.get(20..20usize.checked_add(token_size)?)?;
    let names: Vec<&[u8]> = tokens.split(|&b| b == 0).take(token_count).collect();
    let data = &bytes[20 + token_size..];

    // One field: its name and its bytes, plus what comes after it.
    let field = |at: usize| -> Option<(&[u8], &[u8], usize)> {
        let size = u16::from_le_bytes(data.get(at..at + 2)?.try_into().ok()?) as usize;
        let token = u16::from_le_bytes(data.get(at + 2..at + 4)?.try_into().ok()?) as usize;
        let value = data.get(at + 4..at + 4 + size)?;
        Some((*names.get(token)?, value, at + 4 + size))
    };
    let text = |value: &[u8]| {
        let end = value.iter().position(|&b| b == 0).unwrap_or(value.len());
        let clean: String = String::from_utf8_lossy(&value[..end])
            .chars()
            .filter(|c| !c.is_control())
            .take(80)
            .collect();
        let clean = clean.trim().to_string();
        (!clean.is_empty()).then_some(clean)
    };

    let (name, count, mut at) = field(0)?;
    if !name.eq_ignore_ascii_case(b"GameHeader") || count.len() != 4 {
        return None;
    }
    let count = u32::from_le_bytes(count.try_into().ok()?);
    let (mut map, mut title) = (None, None);
    for _ in 0..count.min(64) {
        let Some((name, value, next)) = field(at) else { break };
        if name.eq_ignore_ascii_case(b"mapName") {
            map = text(value).filter(|m| is_valid_map(m));
        } else if name.eq_ignore_ascii_case(b"comment") {
            title = text(value);
        }
        at = next;
    }
    Some((map, title))
}

/// The screenshot the engine stored with a save (`valve/save/<name>.bmp`).
pub fn read_save_shot(dir: &Path, name: &str) -> Result<Vec<u8>, String> {
    const MAX_SHOT_BYTES: u64 = 8 * 1024 * 1024;
    if !is_valid_save_name(name) {
        return Err(format!("Nombre de partida inválido: {name}"));
    }
    read_game_file(dir, None, &format!("{SAVE_DIR}/{name}.bmp"), MAX_SHOT_BYTES)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn client_needs_its_resource_pack() {
        let dir = std::env::temp_dir().join(format!("cs16l-client-{}", std::process::id()));
        fs::create_dir_all(dir.join("cstrike/cl_dlls")).unwrap();
        fs::write(dir.join("cstrike/cl_dlls/client_arm64.dylib"), b"x").unwrap();
        assert!(!check(&dir, None).client, "binaries alone are not enough");
        fs::write(dir.join("cstrike/extras.pk3"), b"x").unwrap();
        assert!(check(&dir, None).client);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn game_data_needs_more_than_the_folders() {
        let dir = std::env::temp_dir().join(format!("cs16l-data-{}", std::process::id()));
        // What the engine + cs16-client install ships: folders with libraries only.
        fs::create_dir_all(dir.join("valve/cl_dlls")).unwrap();
        fs::create_dir_all(dir.join("cstrike/cl_dlls")).unwrap();
        let status = check(&dir, None);
        assert!(!status.valve && !status.cstrike);
        fs::write(dir.join("valve/liblist.gam"), b"game \"Half-Life\"").unwrap();
        fs::write(dir.join("cstrike/liblist.gam"), b"game \"Counter-Strike\"").unwrap();
        let status = check(&dir, None);
        assert!(status.valve && status.cstrike);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn writes_display_to_video_cfg() {
        let dir = std::env::temp_dir().join(format!("cs16l-display-{}", std::process::id()));
        fs::create_dir_all(dir.join("cstrike")).unwrap();
        write_display(&dir, Game::Cstrike, 1).unwrap();
        let video = dir.join("cstrike/video.cfg");
        assert_eq!(fs::read_to_string(&video).unwrap(), "vid_display \"1\"\n");
        // Each game keeps its own video.cfg.
        write_display(&dir, Game::Valve, 2).unwrap();
        assert_eq!(fs::read_to_string(dir.join("valve/video.cfg")).unwrap(), "vid_display \"2\"\n");

        fs::write(&video, "// engine header\nwidth \"1920\"\nvid_display \"0\"\n").unwrap();
        write_display(&dir, Game::Cstrike, 2).unwrap();
        assert_eq!(fs::read_to_string(&video).unwrap(), "// engine header\nwidth \"1920\"\nvid_display \"2\"\n");
        let backup = fs::read_to_string(dir.join("cstrike/video.cfg.deagle.bak")).unwrap();
        assert!(backup.contains("vid_display \"0\""));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn parses_cvar_lines() {
        assert_eq!(parse_cvar_line("name \"matiGOD\"", "name"), Some("matiGOD".into()));
        assert_eq!(parse_cvar_line("  name   \"a b\"", "name"), Some("a b".into()));
        assert_eq!(parse_cvar_line("name_tag \"x\"", "name"), None);
        assert_eq!(parse_cvar_line("hud_color \"255 0 0\"", "name"), None);
        assert_eq!(parse_cvar_line("xhair_gap \"-2\"", "xhair_gap"), Some("-2".into()));
        assert_eq!(parse_cvar_line("xhair_gap_useweaponvalue \"0\"", "xhair_gap"), None);
    }

    #[test]
    fn validates_cvar_values() {
        assert!(is_safe_cvar_value("0 255 0 255"));
        assert!(is_safe_cvar_value("-2"));
        assert!(is_safe_cvar_value("0.5"));
        assert!(is_safe_cvar_value("small"));
        assert!(!is_safe_cvar_value("1\"; quit"));
        assert!(!is_safe_cvar_value("Small"));
        assert!(!is_safe_cvar_value(""));
    }

    #[test]
    fn seeds_config_from_shared_data() {
        let root = std::env::temp_dir().join(format!("cs16l-seed-{}", std::process::id()));
        let (install, data) = (root.join("install"), root.join("steam"));
        fs::create_dir_all(data.join("cstrike")).unwrap();
        fs::create_dir_all(data.join("valve")).unwrap();
        fs::write(data.join("valve/liblist.gam"), b"").unwrap();
        fs::write(data.join("cstrike/liblist.gam"), b"").unwrap();
        let cs = Game::Cstrike;
        fs::write(config_path(&data, cs), "bind \"w\" \"+forward\"\nname \"Player\"\n").unwrap();

        assert_eq!(config_base(&install, Some(&data), cs), data.as_path());
        assert_eq!(read_name(config_base(&install, Some(&data), cs), cs), Some("Player".into()));
        seed_config(&install, Some(&data), cs).unwrap();
        write_name(&install, cs, "matiGOD").unwrap();
        let text = fs::read_to_string(config_path(&install, cs)).unwrap();
        assert_eq!(text, "bind \"w\" \"+forward\"\nname \"matiGOD\"\n");
        assert_eq!(fs::read_to_string(config_path(&data, cs)).unwrap(), "bind \"w\" \"+forward\"\nname \"Player\"\n");
        assert_eq!(config_base(&install, Some(&data), cs), install.as_path());

        // Half-Life has its own config: nothing to seed from, and its name is separate.
        assert_eq!(config_base(&install, Some(&data), Game::Valve), install.as_path());
        assert_eq!(read_name(&install, Game::Valve), None);
        write_name(&install, Game::Valve, "Gordon").unwrap();
        assert_eq!(read_name(&install, Game::Valve), Some("Gordon".into()));
        assert_eq!(read_name(&install, cs), Some("matiGOD".into()));

        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn writes_crosshair_cvars_safely() {
        let dir = std::env::temp_dir().join(format!("cs16l-xhair-{}", std::process::id()));
        fs::create_dir_all(dir.join("cstrike")).unwrap();
        fs::write(config_path(&dir, Game::Cstrike), "bind \"w\" \"+forward\"\nxhair_gap \"-2\"\nxhair_gap_useweaponvalue \"0\"\n").unwrap();

        let mut values = HashMap::new();
        values.insert("xhair_gap".to_string(), "3".to_string());
        values.insert("xhair_color".to_string(), "255 0 0 200".to_string());
        write_crosshair(&dir, &values).unwrap();
        let text = fs::read_to_string(config_path(&dir, Game::Cstrike)).unwrap();
        assert_eq!(
            text,
            "bind \"w\" \"+forward\"\nxhair_gap \"3\"\nxhair_gap_useweaponvalue \"0\"\nxhair_color \"255 0 0 200\"\n"
        );
        let backup = fs::read_to_string(dir.join("cstrike/config.cfg.deagle.bak")).unwrap();
        assert!(backup.contains("xhair_gap \"-2\""), "backup keeps the previous config");
        let read = read_cvars(&dir, Game::Cstrike, CROSSHAIR_CVARS);
        assert_eq!(read.get("xhair_gap").map(String::as_str), Some("3"));

        let mut bad = HashMap::new();
        bad.insert("rcon_password".to_string(), "1".to_string());
        assert!(write_crosshair(&dir, &bad).is_err());
        let mut injection = HashMap::new();
        injection.insert("xhair_gap".to_string(), "1\"; quit".to_string());
        assert!(write_crosshair(&dir, &injection).is_err());

        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn sanitizes_name() {
        assert_eq!(sanitize_name("  mati\"; quit  "), "mati quit");
        assert_eq!(sanitize_name(&"x".repeat(40)).len(), 31);
    }

    #[test]
    fn validates_addresses_and_maps() {
        assert!(is_valid_address("186.19.63.56:27015"));
        assert!(is_valid_address("cs.example.com:27015"));
        assert!(!is_valid_address("1.2.3.4;quit"));
        assert!(!is_valid_address("1.2.3.4 27015"));
        assert!(is_valid_map("de_dust2"));
        assert!(!is_valid_map("de_dust2;quit"));
    }

    #[test]
    fn parses_engine_header() {
        let cfg = "//====\n//\tGenerated by Xash3D FWGS (4045, 7d87d65, master, apple-arm64)\n";
        assert_eq!(
            parse_engine_header(cfg),
            Some(EngineVersion {
                build: 4045,
                commit: "7d87d65".into(),
                branch: "master".into(),
                platform: "apple-arm64".into(),
            })
        );
        assert_eq!(parse_engine_header("// This file is overwritten whenever you change your user settings"), None);
        assert_eq!(parse_engine_header("Generated by Xash3D FWGS (x, zzzzzzz, a, b)"), None);
    }

    #[test]
    fn only_known_sounds_are_readable() {
        assert!(sound_file(Game::Cstrike, "click").is_some());
        assert!(sound_file(Game::Cstrike, "../../etc/passwd").is_none());
        assert!(read_sound(Path::new("/tmp"), None, Game::Cstrike, "../secret").is_err());
        // Action sounds follow the game; Half-Life never needs Counter-Strike's files.
        assert_ne!(sound_file(Game::Cstrike, "connect"), sound_file(Game::Valve, "connect"));
        for name in ["click", "open", "close", "select", "deny", "connect", "launch", "newgame", "continue", "training"] {
            assert!(sound_file(Game::Valve, name).unwrap().starts_with("valve/sound/"), "{name}");
        }

        // Falls back to the shared data folder (Steam's) when the install has no sounds.
        let root = std::env::temp_dir().join(format!("cs16l-sound-{}", std::process::id()));
        let (install, data) = (root.join("install"), root.join("steam"));
        fs::create_dir_all(data.join("valve/sound/common")).unwrap();
        fs::create_dir_all(data.join("cstrike")).unwrap();
        fs::create_dir_all(&install).unwrap();
        fs::write(data.join("valve/sound/common/launch_select2.wav"), b"RIFF").unwrap();
        fs::write(data.join("valve/liblist.gam"), b"").unwrap();
        fs::write(data.join("cstrike/liblist.gam"), b"").unwrap();
        assert!(read_sound(&install, None, Game::Valve, "click").is_err());
        assert_eq!(read_sound(&install, Some(&data), Game::Valve, "click").unwrap(), b"RIFF");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn writes_name_preserving_config() {
        let dir = std::env::temp_dir().join(format!("cs16l-test-{}", std::process::id()));
        fs::create_dir_all(dir.join("cstrike")).unwrap();
        let cs = Game::Cstrike;
        fs::write(config_path(&dir, cs), "bind \"w\" \"+forward\"\nname \"old\"\nsensitivity \"3\"\n").unwrap();

        write_name(&dir, cs, "nuevo").unwrap();
        let text = fs::read_to_string(config_path(&dir, cs)).unwrap();
        assert_eq!(text, "bind \"w\" \"+forward\"\nname \"nuevo\"\nsensitivity \"3\"\n");
        assert_eq!(read_name(&dir, cs), Some("nuevo".into()));

        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn each_game_is_ready_on_its_own() {
        let root = std::env::temp_dir().join(format!("cs16l-ready-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let (dir, data) = (root.join("install"), root.join("steam"));
        fs::create_dir_all(dir.join("valve/dlls")).unwrap();
        fs::create_dir_all(dir.join("valve/cl_dlls")).unwrap();
        fs::create_dir_all(data.join("valve/maps")).unwrap();
        fs::write(dir.join(ENGINE_BIN), b"x").unwrap();
        fs::set_permissions(dir.join(ENGINE_BIN), fs::Permissions::from_mode(0o755)).unwrap();
        fs::write(data.join("valve/liblist.gam"), b"").unwrap();

        // Engine + Half-Life data, but no libraries for this Mac yet.
        let status = check(&dir, Some(&data));
        assert!(status.valve && !status.cstrike && !status.hl_libs);
        assert!(!status.hl_ready && !status.cs_ready && !status.ok);

        fs::write(dir.join("valve/dlls/hl_arm64.dylib"), b"x").unwrap();
        fs::write(dir.join("valve/cl_dlls/client_arm64.dylib"), b"x").unwrap();
        let status = check(&dir, Some(&data));
        assert!(status.hl_ready && status.ok, "Half-Life alone is enough to use the launcher");
        assert!(!status.cs_ready && !status.ready(Game::Cstrike) && status.ready(Game::Valve));
        assert!(!status.campaign);
        fs::write(data.join("valve/maps/c0a0.bsp"), b"x").unwrap();
        assert!(check(&dir, Some(&data)).campaign);

        // Counter-Strike needs its own data and cs16-client on top.
        fs::create_dir_all(data.join("cstrike")).unwrap();
        fs::write(data.join("cstrike/liblist.gam"), b"").unwrap();
        fs::create_dir_all(dir.join("cstrike/cl_dlls")).unwrap();
        fs::write(dir.join("cstrike/cl_dlls/client_arm64.dylib"), b"x").unwrap();
        assert!(!check(&dir, Some(&data)).cs_ready);
        fs::write(dir.join("cstrike/extras.pk3"), b"x").unwrap();
        let status = check(&dir, Some(&data));
        assert!(status.cs_ready && status.hl_ready);
        fs::remove_dir_all(&root).unwrap();
    }

    /// A save file header the way the engine writes it.
    fn save_bytes(fields: &[(&str, &[u8])]) -> Vec<u8> {
        let mut names: Vec<&str> = vec!["", "GameHeader"];
        names.extend(fields.iter().map(|(name, _)| *name));
        let tokens: Vec<u8> = names.iter().flat_map(|n| n.bytes().chain([0])).collect();
        let field = |token: u16, value: &[u8]| {
            let mut out = (value.len() as u16).to_le_bytes().to_vec();
            out.extend(token.to_le_bytes());
            out.extend(value);
            out
        };
        let mut data = field(1, &(fields.len() as u32).to_le_bytes());
        for (i, (_, value)) in fields.iter().enumerate() {
            data.extend(field(i as u16 + 2, value));
        }
        let mut out = b"JSAV".to_vec();
        out.extend(SAVE_VERSION.to_le_bytes());
        out.extend((data.len() as u32).to_le_bytes());
        out.extend((names.len() as u32).to_le_bytes());
        out.extend((tokens.len() as u32).to_le_bytes());
        out.extend(tokens);
        out.extend(data);
        out
    }

    #[test]
    fn parses_save_headers() {
        let save = save_bytes(&[
            ("mapCount", &1u32.to_le_bytes()),
            ("mapName", b"c1a0\0\0\0\0"),
            ("comment", b"ANOMALOUS MATERIALS\0garbage"),
        ]);
        assert_eq!(parse_save_header(&save), Some((Some("c1a0".into()), Some("ANOMALOUS MATERIALS".into()))));

        // No title stored: still a valid save.
        let untitled = save_bytes(&[("mapName", b"c2a1\0")]);
        assert_eq!(parse_save_header(&untitled), Some((Some("c2a1".into()), None)));
        // A map name that could not be a file name is dropped, not passed along.
        let odd = save_bytes(&[("mapName", b"c1a0;quit\0")]);
        assert_eq!(parse_save_header(&odd), Some((None, None)));

        // Not saves, or cut short: rejected without panicking.
        assert_eq!(parse_save_header(b""), None);
        assert_eq!(parse_save_header(b"JSAV"), None);
        assert_eq!(parse_save_header(b"RIFF\x71\0\0\0aaaaaaaaaaaaaaaa"), None);
        let mut old = save.clone();
        old[4] = 0x65;
        assert_eq!(parse_save_header(&old), None);
        for cut in 0..save.len() {
            let _ = parse_save_header(&save[..cut]);
        }
        let mut huge = save.clone();
        huge[16..20].copy_from_slice(&u32::MAX.to_le_bytes());
        assert_eq!(parse_save_header(&huge), None);
    }

    /// Reads real saves from an install: `DEAGLE_GAME_DIR=... cargo test real_saves -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn real_saves() {
        let dir = std::env::var("DEAGLE_GAME_DIR").expect("DEAGLE_GAME_DIR");
        let saves = list_saves(Path::new(&dir));
        println!("{saves:#?}");
        assert!(!saves.is_empty());
        assert!(saves.iter().all(|s| s.map.is_some() && s.elapsed.is_some()));
    }

    #[test]
    fn splits_save_comments() {
        let some = |s: &str| Some(s.to_string());
        // What Half-Life really writes: a titles.txt key and the play time.
        assert_eq!(split_save_comment("#C0A0TITLE                              00:09"), (None, some("00:09")));
        assert_eq!(split_save_comment("Mi partida   123:45"), (some("Mi partida"), some("123:45")));
        assert_eq!(split_save_comment("  Black Mesa "), (some("Black Mesa"), None));
        assert_eq!(split_save_comment("12:34"), (None, some("12:34")));
        assert_eq!(split_save_comment("a las 9:5"), (some("a las 9:5"), None));
        assert_eq!(split_save_comment(""), (None, None));
    }

    #[test]
    fn lists_saves_newest_first() {
        let dir = std::env::temp_dir().join(format!("cs16l-saves-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        assert!(list_saves(&dir).is_empty());
        let folder = dir.join(SAVE_DIR);
        fs::create_dir_all(&folder).unwrap();
        let at = |secs: u64| std::time::UNIX_EPOCH + std::time::Duration::from_secs(secs);
        for (name, map, secs) in [("quick", "c1a0", 2_000), ("autosave", "c2a1", 3_000), ("old-save_1", "c0a0", 1_000)] {
            let path = folder.join(format!("{name}.sav"));
            fs::write(&path, save_bytes(&[("mapName", map.as_bytes())])).unwrap();
            fs::File::options().write(true).open(&path).unwrap().set_modified(at(secs)).unwrap();
        }
        fs::write(folder.join("quick.bmp"), b"BM").unwrap();
        fs::write(folder.join("notes.txt"), b"x").unwrap();
        fs::write(folder.join("broken.sav"), b"not a save").unwrap();
        fs::write(folder.join("bad name.sav"), save_bytes(&[("mapName", b"c1a0")])).unwrap();

        let saves = list_saves(&dir);
        let names: Vec<&str> = saves.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names, ["autosave", "quick", "old-save_1"]);
        assert_eq!(saves[0].map.as_deref(), Some("c2a1"));
        assert_eq!((saves[0].title.as_deref(), saves[0].elapsed.as_deref()), (None, None));
        assert_eq!(saves[0].modified, 3_000);
        assert!(saves[1].has_shot && !saves[0].has_shot);

        assert_eq!(read_save_shot(&dir, "quick").unwrap(), b"BM");
        assert!(read_save_shot(&dir, "autosave").is_err());
        assert!(read_save_shot(&dir, "../../config").is_err());
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn reads_the_games_own_icon() {
        let root = std::env::temp_dir().join(format!("cs16l-icon-{}", std::process::id()));
        let (install, data) = (root.join("install"), root.join("steam"));
        fs::create_dir_all(data.join("valve")).unwrap();
        fs::create_dir_all(&install).unwrap();
        fs::write(data.join("valve/liblist.gam"), b"").unwrap();
        fs::write(data.join("valve/game.ico"), b"ICO").unwrap();
        assert_eq!(read_icon(&install, Some(&data), Game::Valve).unwrap(), b"ICO");
        assert!(read_icon(&install, Some(&data), Game::Cstrike).is_err());
        assert!(read_icon(&install, None, Game::Valve).is_err());
        fs::remove_dir_all(&root).unwrap();
    }
}
