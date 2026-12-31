//! Starting the engine and reporting back when it exits.

use crate::game::{self, Game};
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

/// Number of log lines sent to the UI when the game exits.
const LOG_TAIL_LINES: usize = 80;
/// Lines of the last session's log shown when the console opens.
pub const CONSOLE_HISTORY_LINES: usize = 5000;
/// How often the console follows the log file while the game runs.
const FOLLOW_INTERVAL: Duration = Duration::from_millis(150);
/// A single "line" longer than this is flushed as is (the engine never prints that much at once).
const MAX_LINE_BYTES: usize = 64 * 1024;
const MAX_PLAYERS: u32 = 32;

#[derive(Debug, Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum WindowMode {
    Windowed,
    Fullscreen,
    Borderless,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum LaunchAction {
    /// Open the game on its main menu.
    Menu,
    /// Join a server.
    Connect { address: String },
    /// Local listen server with YaPB bots (Counter-Strike).
    Bots { map: String, count: u32 },
    /// Start Half-Life's campaign from the beginning. `skill`: 1 easy, 2 medium, 3 hard.
    NewGame { skill: u32 },
    /// Half-Life's Hazard Course.
    Training,
    /// Continue a saved game (a file name from `game::list_saves`).
    Load { save: String },
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchOptions {
    /// Which game to start; older callers mean Counter-Strike.
    #[serde(default)]
    pub game: Game,
    pub game_dir: String,
    pub window_mode: WindowMode,
    pub width: Option<u32>,
    pub height: Option<u32>,
    /// SDL display index; written as `vid_display` if the engine supports it.
    pub display: Option<u32>,
    pub action: LaunchAction,
    pub extra_args: Option<String>,
    pub player_name: Option<String>,
    /// Read-only folder with the game data (Steam's copy), via `-rodir`.
    #[serde(default)]
    pub data_dir: Option<String>,
    /// HUD scale written as `hud_scale` before launching (2 on Retina screens,
    /// where the engine renders at physical resolution and the HUD looks tiny).
    #[serde(default)]
    pub hud_scale: Option<f32>,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GameExited {
    pub code: Option<i32>,
    pub success: bool,
    pub log: Vec<String>,
    pub log_path: String,
}

/// New lines of the engine's output, sent to the console while the game runs.
#[derive(Debug, Serialize, Clone)]
pub struct GameLog {
    pub lines: Vec<String>,
}

/// The current (or last) session's log, for a console opened later.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameLogSnapshot {
    pub lines: Vec<String>,
    pub path: Option<String>,
}

#[derive(Default)]
pub struct GameState {
    running: Mutex<bool>,
}

impl GameState {
    pub fn is_running(&self) -> bool {
        *self.running.lock().unwrap()
    }
}

/// Builds the engine command line. Kept separate from spawning so it can be
/// unit-tested and so every user-provided value is validated in one place.
pub fn build_args(opts: &LaunchOptions) -> Result<Vec<String>, String> {
    let mut args: Vec<String> = vec!["-game".into(), opts.game.dir().into()];

    if let Some(data) = &opts.data_dir {
        if !crate::steam::is_data_dir(Path::new(data)) {
            return Err("La carpeta de datos del juego no tiene los archivos de Half-Life (valve/)".into());
        }
        args.extend(["-rodir".into(), data.clone()]);
    }

    args.push(
        match opts.window_mode {
            WindowMode::Windowed => "-windowed",
            WindowMode::Fullscreen => "-fullscreen",
            WindowMode::Borderless => "-borderless",
        }
        .into(),
    );

    if let (Some(w), Some(h)) = (opts.width, opts.height) {
        args.extend(["-width".into(), w.to_string(), "-height".into(), h.to_string()]);
    }

    if let Some(extra) = &opts.extra_args {
        args.extend(extra.split_whitespace().map(String::from));
    }

    // `+cmd` arguments go last: the engine runs them as console commands
    // after it has finished parsing its own flags and exec'ing config.cfg.
    match &opts.action {
        LaunchAction::Menu => {}
        LaunchAction::Connect { address } => {
            if !game::is_valid_address(address) {
                return Err(format!("Dirección de servidor inválida: {address}"));
            }
            args.extend(["+connect".into(), address.clone()]);
        }
        LaunchAction::Bots { map, count } => {
            if opts.game != Game::Cstrike {
                return Err("La práctica con bots es de Counter-Strike".into());
            }
            if !game::is_valid_map(map) {
                return Err(format!("Mapa inválido: {map}"));
            }
            let count = (*count).clamp(1, MAX_PLAYERS - 1);
            // Same loader the official cs16-client Android launcher uses.
            args.extend(["-dll".into(), "@yapb".into()]);
            args.extend(["+maxplayers".into(), (count + 1).to_string()]);
            args.extend(["+map".into(), map.clone()]);
            args.extend(["+yb_quota".into(), count.to_string()]);
        }
        LaunchAction::NewGame { skill } => {
            single_player_only(opts.game)?;
            if !(1..=3).contains(skill) {
                return Err(format!("Dificultad inválida: {skill}"));
            }
            args.extend(["+skill".into(), skill.to_string()]);
            args.extend(SINGLE_PLAYER_CVARS.iter().map(|s| s.to_string()));
            args.push("+newgame".into());
        }
        LaunchAction::Training => {
            single_player_only(opts.game)?;
            args.extend(SINGLE_PLAYER_CVARS.iter().map(|s| s.to_string()));
            args.push("+hazardcourse".into());
        }
        LaunchAction::Load { save } => {
            single_player_only(opts.game)?;
            if !game::is_valid_save_name(save) {
                return Err(format!("Partida guardada inválida: {save}"));
            }
            args.extend(["+load".into(), save.clone()]);
        }
    }

    Ok(args)
}

/// What the game's own menu sets before starting a single-player game.
const SINGLE_PLAYER_CVARS: &[&str] =
    &["+deathmatch", "0", "+teamplay", "0", "+coop", "0", "+pausable", "1", "+maxplayers", "1"];

fn single_player_only(game: Game) -> Result<(), String> {
    match game {
        Game::Valve => Ok(()),
        Game::Cstrike => Err("Counter-Strike no tiene campaña".into()),
    }
}

pub fn launch(app: &AppHandle, opts: LaunchOptions) -> Result<(), String> {
    let state = app.state::<GameState>();
    {
        let mut running = state.running.lock().unwrap();
        if *running {
            return Err("El juego ya está abierto".into());
        }
        *running = true;
    }

    match spawn(app, opts) {
        Ok(()) => Ok(()),
        Err(e) => {
            *state.running.lock().unwrap() = false;
            Err(e)
        }
    }
}

fn spawn(app: &AppHandle, opts: LaunchOptions) -> Result<(), String> {
    let dir = PathBuf::from(&opts.game_dir);
    let data_dir = opts.data_dir.as_deref().map(Path::new);
    let game = opts.game;
    let status = game::check(&dir, data_dir);
    if !status.ready(game) {
        return Err("La carpeta del juego no está lista. Revisala en Ajustes.".into());
    }
    if matches!(opts.action, LaunchAction::NewGame { .. } | LaunchAction::Training) && !status.campaign {
        return Err("No se encontraron los mapas de la campaña de Half-Life (valve/maps).".into());
    }

    if let Some(name) = &opts.player_name {
        game::seed_config(&dir, data_dir, game)?;
        game::write_name(&dir, game, name)?;
    }

    if let Some(scale) = opts.hud_scale {
        if !(0.0..=4.0).contains(&scale) {
            return Err(format!("Escala de HUD inválida: {scale}"));
        }
        game::seed_config(&dir, data_dir, game)?;
        game::write_cvars(&dir, game, &[("hud_scale", format!("{scale}"))])?;
    }

    if let (Some(display), true) = (opts.display, status.supports_display) {
        game::write_display(&dir, game, display)?;
    }

    let args = build_args(&opts)?;

    // Output goes to a file, not a pipe: if the launcher is closed while the
    // game runs, a pipe would break and the engine would die on its next print.
    let log_path = log_file_path(app)?;
    let log = File::create(&log_path).map_err(|e| e.to_string())?;
    let log_err = log.try_clone().map_err(|e| e.to_string())?;

    let mut child = Command::new(game::engine_path(&dir))
        .args(&args)
        .current_dir(&dir)
        .stdin(Stdio::null())
        .stdout(Stdio::from(log))
        .stderr(Stdio::from(log_err))
        .spawn()
        .map_err(|e| format!("No se pudo iniciar xash3d: {e}"))?;

    let app = app.clone();
    let done = Arc::new(AtomicBool::new(false));
    let follower = {
        let (app, path, done) = (app.clone(), log_path.clone(), done.clone());
        thread::spawn(move || follow_log(&app, &path, &done))
    };
    thread::spawn(move || {
        let exit = child.wait();
        // Let the console receive the last lines before it hears the game exited.
        done.store(true, Ordering::Release);
        let _ = follower.join();
        let (code, success) = match &exit {
            Ok(s) => (s.code(), s.success()),
            Err(_) => (None, false),
        };
        *app.state::<GameState>().running.lock().unwrap() = false;
        let _ = app.emit(
            "game-exited",
            GameExited {
                code,
                success,
                log: tail(&log_path, LOG_TAIL_LINES),
                log_path: log_path.display().to_string(),
            },
        );
    });

    Ok(())
}

/// Sends the engine's output to the console as it is written to the log file.
/// The game writes to a file (see `spawn`), so this just reads what is new.
fn follow_log(app: &AppHandle, path: &Path, done: &AtomicBool) {
    let Ok(mut file) = File::open(path) else { return };
    let mut offset = 0u64;
    let mut pending = Vec::new();
    let mut chunk = Vec::new();
    loop {
        // Checked before reading so the read after the game exits is the last one.
        let finished = done.load(Ordering::Acquire);
        chunk.clear();
        if file.seek(SeekFrom::Start(offset)).is_ok() {
            if let Ok(n) = (&mut file).take(1024 * 1024).read_to_end(&mut chunk) {
                offset += n as u64;
            }
        }
        let mut lines = split_lines(&mut pending, &chunk);
        if finished && !pending.is_empty() {
            lines.push(String::from_utf8_lossy(&std::mem::take(&mut pending)).into_owned());
        }
        if !lines.is_empty() {
            let _ = app.emit("game-log", GameLog { lines });
        }
        if finished {
            return;
        }
        if chunk.is_empty() {
            thread::sleep(FOLLOW_INTERVAL);
        }
    }
}

/// Appends `chunk` to `pending` and takes out every complete line (without
/// `\n` or `\r`). Bytes after the last newline stay in `pending`.
fn split_lines(pending: &mut Vec<u8>, chunk: &[u8]) -> Vec<String> {
    pending.extend_from_slice(chunk);
    let mut lines = Vec::new();
    let mut start = 0;
    for (i, &b) in pending.iter().enumerate() {
        if b == b'\n' {
            let line = &pending[start..i];
            let line = line.strip_suffix(b"\r").unwrap_or(line);
            lines.push(String::from_utf8_lossy(line).into_owned());
            start = i + 1;
        }
    }
    pending.drain(..start);
    if pending.len() > MAX_LINE_BYTES {
        lines.push(String::from_utf8_lossy(&std::mem::take(pending)).into_owned());
    }
    lines
}

/// The last lines of the current or previous session's log.
pub fn snapshot(app: &AppHandle) -> GameLogSnapshot {
    match log_file_path(app) {
        Ok(path) if path.exists() => GameLogSnapshot {
            lines: tail(&path, CONSOLE_HISTORY_LINES),
            path: Some(path.display().to_string()),
        },
        _ => GameLogSnapshot { lines: Vec::new(), path: None },
    }
}

fn log_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_log_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("game.log"))
}

fn tail(path: &Path, lines: usize) -> Vec<String> {
    let bytes = fs::read(path).unwrap_or_default();
    let text = String::from_utf8_lossy(&bytes);
    let all: Vec<&str> = text.lines().collect();
    all[all.len().saturating_sub(lines)..].iter().map(|s| s.to_string()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn split_lines_keeps_partial_line_for_later() {
        let mut pending = Vec::new();
        assert_eq!(split_lines(&mut pending, b"uno\r\ndos\ntr"), ["uno", "dos"]);
        assert_eq!(pending, b"tr");
        assert!(split_lines(&mut pending, b"es").is_empty());
        assert_eq!(split_lines(&mut pending, b"\n"), ["tres"]);
        assert!(pending.is_empty());
    }

    #[test]
    fn split_lines_flushes_runaway_line() {
        let mut pending = Vec::new();
        let long = vec![b'a'; MAX_LINE_BYTES + 1];
        assert_eq!(split_lines(&mut pending, &long).len(), 1);
        assert!(pending.is_empty());
    }

    fn opts(action: LaunchAction) -> LaunchOptions {
        LaunchOptions {
            game: Game::Cstrike,
            game_dir: "/tmp".into(),
            window_mode: WindowMode::Borderless,
            width: None,
            height: None,
            display: Some(1),
            action,
            extra_args: None,
            player_name: None,
            data_dir: None,
            hud_scale: None,
        }
    }

    #[test]
    fn menu_args() {
        let args = build_args(&opts(LaunchAction::Menu)).unwrap();
        assert_eq!(args, ["-game", "cstrike", "-borderless"]);
    }

    #[test]
    fn display_is_not_a_command_line_flag() {
        // The monitor goes to video.cfg (vid_display), see game::write_display.
        let args = build_args(&opts(LaunchAction::Menu)).unwrap();
        assert_eq!(args, ["-game", "cstrike", "-borderless"]);
    }

    #[test]
    fn connect_args_and_validation() {
        let ok = build_args(&opts(LaunchAction::Connect { address: "1.2.3.4:27015".into() })).unwrap();
        assert_eq!(&ok[3..], ["+connect", "1.2.3.4:27015"]);
        assert!(build_args(&opts(LaunchAction::Connect { address: "1.2.3.4;quit".into() })).is_err());
    }

    #[test]
    fn rodir_requires_real_data_folder() {
        let mut o = opts(LaunchAction::Menu);
        o.data_dir = Some("/definitely/not/here".into());
        assert!(build_args(&o).is_err());

        let data = std::env::temp_dir().join(format!("cs16l-rodir-{}", std::process::id()));
        std::fs::create_dir_all(data.join("valve")).unwrap();
        std::fs::create_dir_all(data.join("cstrike")).unwrap();
        o.data_dir = Some(data.display().to_string());
        assert!(build_args(&o).is_err(), "empty folders are not game data");
        std::fs::write(data.join("valve/liblist.gam"), b"").unwrap();
        let args = build_args(&o).unwrap();
        assert_eq!(&args[..4], ["-game", "cstrike", "-rodir", data.to_str().unwrap()]);
        std::fs::remove_dir_all(&data).unwrap();
    }

    fn hl(action: LaunchAction) -> LaunchOptions {
        LaunchOptions { game: Game::Valve, ..opts(action) }
    }

    #[test]
    fn half_life_uses_its_own_game_folder() {
        assert_eq!(build_args(&hl(LaunchAction::Menu)).unwrap(), ["-game", "valve", "-borderless"]);
        let connect = build_args(&hl(LaunchAction::Connect { address: "1.2.3.4:27015".into() })).unwrap();
        assert_eq!(connect, ["-game", "valve", "-borderless", "+connect", "1.2.3.4:27015"]);
    }

    #[test]
    fn campaign_args() {
        let args = build_args(&hl(LaunchAction::NewGame { skill: 3 })).unwrap();
        assert_eq!(&args[3..5], ["+skill", "3"]);
        assert_eq!(args.last().unwrap(), "+newgame");
        assert!(args.windows(2).any(|w| w == ["+maxplayers", "1"]));
        assert!(args.windows(2).any(|w| w == ["+deathmatch", "0"]));
        assert!(build_args(&hl(LaunchAction::NewGame { skill: 0 })).is_err());
        assert!(build_args(&hl(LaunchAction::NewGame { skill: 4 })).is_err());

        let training = build_args(&hl(LaunchAction::Training)).unwrap();
        assert_eq!(training.last().unwrap(), "+hazardcourse");
        assert!(!training.contains(&"+skill".to_string()));

        let load = build_args(&hl(LaunchAction::Load { save: "quick".into() })).unwrap();
        assert_eq!(&load[3..], ["+load", "quick"]);
        assert!(build_args(&hl(LaunchAction::Load { save: "quick;quit".into() })).is_err());
        assert!(build_args(&hl(LaunchAction::Load { save: "../config".into() })).is_err());
    }

    #[test]
    fn actions_stay_with_their_game() {
        assert!(build_args(&opts(LaunchAction::NewGame { skill: 2 })).is_err());
        assert!(build_args(&opts(LaunchAction::Training)).is_err());
        assert!(build_args(&opts(LaunchAction::Load { save: "quick".into() })).is_err());
        assert!(build_args(&hl(LaunchAction::Bots { map: "crossfire".into(), count: 3 })).is_err());
    }

    #[test]
    fn options_from_the_ui_parse() {
        let json = r#"{"game":"valve","gameDir":"/tmp","windowMode":"borderless","action":{"kind":"newGame","skill":2}}"#;
        let o: LaunchOptions = serde_json::from_str(json).unwrap();
        assert_eq!(o.game, Game::Valve);
        assert!(matches!(o.action, LaunchAction::NewGame { skill: 2 }));
        let load: LaunchAction = serde_json::from_str(r#"{"kind":"load","save":"quick"}"#).unwrap();
        assert!(matches!(load, LaunchAction::Load { .. }));
        // Without "game" it is Counter-Strike, as before.
        let old: LaunchOptions =
            serde_json::from_str(r#"{"gameDir":"/tmp","windowMode":"windowed","action":{"kind":"menu"}}"#).unwrap();
        assert_eq!(old.game, Game::Cstrike);
    }

    #[test]
    fn bots_args() {
        let args = build_args(&opts(LaunchAction::Bots { map: "de_dust2".into(), count: 9 })).unwrap();
        assert_eq!(
            &args[3..],
            ["-dll", "@yapb", "+maxplayers", "10", "+map", "de_dust2", "+yb_quota", "9"]
        );
    }
}
